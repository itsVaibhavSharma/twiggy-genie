import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { randomToken, readableId, safeEqual, sha256, sha256Base64Url } from '@/server/core/crypto';
import { env } from '@/server/core/env';
import { db } from '@/server/db/client';
import { accessTokens, oauthClients, oauthCodes, oauthRefreshTokens } from '@/server/db/schema';
import { issueToken, TOKEN_LIFETIME_MS } from './tokens';

/**
 * A minimal OAuth 2.1 authorization server: authorization code with mandatory PKCE, public clients,
 * dynamic registration and rotating refresh tokens. This is what lets hosted assistants connect with a
 * consent screen instead of a pasted token.
 */

export const SCOPE = 'twiggy:order';
const CODE_TTL_MS = 60_000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;

/** Errors in the shape RFC 6749 clients expect. */
export class OAuthFailure extends Error {
  constructor(
    readonly error: string,
    description: string,
    readonly status = 400,
  ) {
    super(description);
  }
  toJSON() {
    return { error: this.error, error_description: this.message };
  }
}

export function authorizationServerMetadata() {
  const issuer = env().APP_URL.replace(/\/$/, '');
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    scopes_supported: [SCOPE],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  };
}

export function protectedResourceMetadata() {
  const issuer = env().APP_URL.replace(/\/$/, '');
  return {
    resource: `${issuer}/mcp`,
    authorization_servers: [issuer],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Twiggy',
  };
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const UNSAFE_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'blob:', 'vbscript:', 'about:']);

function isAcceptableRedirect(uri: string): boolean {
  if (!URL.canParse(uri)) return false;
  const url = new URL(uri);
  if (url.hash) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') return LOOPBACK.has(url.hostname);
  // Desktop apps register private schemes, for example cursor://.
  return !UNSAFE_SCHEMES.has(url.protocol);
}

const registrationSchema = z.object({
  client_name: z.string().trim().min(1).max(100).default('MCP client'),
  redirect_uris: z
    .array(z.string().max(2000).refine(isAcceptableRedirect, 'Unsupported redirect URI'))
    .min(1)
    .max(10),
});

export async function registerClient(body: unknown) {
  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) throw new OAuthFailure('invalid_client_metadata', z.prettifyError(parsed.error));
  const { client_name: name, redirect_uris: redirectUris } = parsed.data;
  const id = readableId('client', 20);
  await db().insert(oauthClients).values({ id, name, redirectUris });
  return {
    client_id: id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: SCOPE,
  };
}

/** Exact match, except that native apps may pick a new loopback port each time (RFC 8252). */
function redirectMatches(registered: string, requested: string): boolean {
  if (registered === requested) return true;
  if (!URL.canParse(requested)) return false;
  const [a, b] = [new URL(registered), new URL(requested)];
  if (a.protocol !== 'http:' || !LOOPBACK.has(a.hostname)) return false;
  a.port = '';
  b.port = '';
  return a.href === b.href;
}

const authorizeSchema = z.object({
  client_id: z.string(),
  redirect_uri: z.string(),
  response_type: z.string().optional(),
  code_challenge: z.string().optional(),
  code_challenge_method: z.string().optional(),
  state: z.string().max(2000).optional(),
});

export interface AuthorizationRequest {
  client: { id: string; name: string };
  redirectUri: string;
  codeChallenge: string;
  state?: string;
}

/**
 * Problems with the client or redirect URI are thrown, because sending the browser to an unverified
 * address is how tokens get stolen. Everything else is reported back to the client.
 */
export async function parseAuthorizationRequest(
  params: Record<string, string | string[] | undefined>,
): Promise<AuthorizationRequest | { redirectTo: string }> {
  const parsed = authorizeSchema.safeParse(params);
  if (!parsed.success) throw new OAuthFailure('invalid_request', 'The connection request is incomplete.');
  const request = parsed.data;
  const [client] = await db().select().from(oauthClients).where(eq(oauthClients.id, request.client_id));
  if (!client) throw new OAuthFailure('invalid_client', 'This app is not registered with Twiggy.');
  if (!client.redirectUris.some((uri) => redirectMatches(uri, request.redirect_uri))) {
    throw new OAuthFailure('invalid_request', 'This app asked to return to an address it did not register.');
  }
  const reject = (error: string, description: string) => ({
    redirectTo: authorizationResponse(request.redirect_uri, {
      error,
      error_description: description,
      state: request.state,
    }),
  });
  if (request.response_type !== 'code')
    return reject('unsupported_response_type', 'Only "code" is supported');
  if (!request.code_challenge || request.code_challenge_method !== 'S256') {
    return reject('invalid_request', 'PKCE with S256 is required');
  }
  return {
    client: { id: client.id, name: client.name },
    redirectUri: request.redirect_uri,
    codeChallenge: request.code_challenge,
    state: request.state,
  };
}

export function authorizationResponse(
  redirectUri: string,
  params: Record<string, string | undefined>,
): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(params))
    if (value !== undefined) url.searchParams.set(name, value);
  url.searchParams.set('iss', authorizationServerMetadata().issuer);
  return url.href;
}

export async function issueCode(userId: string, request: AuthorizationRequest): Promise<string> {
  const code = randomToken('twc');
  await db()
    .insert(oauthCodes)
    .values({
      codeHash: sha256(code),
      clientId: request.client.id,
      userId,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    });
  return code;
}

const tokenSchema = z.discriminatedUnion('grant_type', [
  z.object({
    grant_type: z.literal('authorization_code'),
    client_id: z.string(),
    code: z.string(),
    redirect_uri: z.string(),
    code_verifier: z.string().min(43).max(128),
  }),
  z.object({
    grant_type: z.literal('refresh_token'),
    client_id: z.string(),
    refresh_token: z.string(),
  }),
]);

export async function exchangeToken(body: Record<string, unknown>) {
  const parsed = tokenSchema.safeParse(body);
  if (!parsed.success) throw new OAuthFailure('invalid_request', z.prettifyError(parsed.error));
  return parsed.data.grant_type === 'authorization_code' ? redeemCode(parsed.data) : rotate(parsed.data);
}

async function redeemCode(input: {
  client_id: string;
  code: string;
  redirect_uri: string;
  code_verifier: string;
}) {
  // Deleting is the redemption, so a code can only ever be read once.
  const [code] = await db()
    .delete(oauthCodes)
    .where(eq(oauthCodes.codeHash, sha256(input.code)))
    .returning();
  const valid =
    code &&
    code.expiresAt > new Date() &&
    code.clientId === input.client_id &&
    code.redirectUri === input.redirect_uri &&
    safeEqual(sha256Base64Url(input.code_verifier), code.codeChallenge);
  if (!valid) throw new OAuthFailure('invalid_grant', 'The authorization code is invalid or has expired');
  return issuePair({ userId: code.userId, clientId: code.clientId, familyId: randomUUID() });
}

async function rotate(input: { client_id: string; refresh_token: string }) {
  const tokenHash = sha256(input.refresh_token);
  const [rotated] = await db()
    .update(oauthRefreshTokens)
    .set({ rotatedAt: new Date() })
    .where(
      and(
        eq(oauthRefreshTokens.tokenHash, tokenHash),
        eq(oauthRefreshTokens.clientId, input.client_id),
        isNull(oauthRefreshTokens.rotatedAt),
      ),
    )
    .returning();
  if (!rotated) {
    // An already-rotated token means two parties hold it. Neither can be trusted, so end the family.
    const [replayed] = await db()
      .select({ familyId: oauthRefreshTokens.familyId })
      .from(oauthRefreshTokens)
      .where(eq(oauthRefreshTokens.tokenHash, tokenHash));
    if (replayed)
      await db().delete(oauthRefreshTokens).where(eq(oauthRefreshTokens.familyId, replayed.familyId));
    throw new OAuthFailure('invalid_grant', 'The refresh token is invalid or was already used');
  }
  if (rotated.expiresAt <= new Date())
    throw new OAuthFailure('invalid_grant', 'The refresh token has expired');
  return issuePair(rotated);
}

async function issuePair(input: { userId: string; clientId: string; familyId: string }) {
  const { userId, clientId, familyId } = input;
  const [client] = await db()
    .select({ name: oauthClients.name })
    .from(oauthClients)
    .where(eq(oauthClients.id, clientId));
  if (!client) throw new OAuthFailure('invalid_client', 'Unknown client', 401);
  const refreshToken = randomToken('twr');
  const access = await db().transaction(async (tx) => {
    await tx.insert(oauthRefreshTokens).values({
      tokenHash: sha256(refreshToken),
      familyId,
      clientId,
      userId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });
    return issueToken({ userId, kind: 'oauth', label: client.name, clientId }, tx);
  });
  return {
    access_token: access.token,
    token_type: 'Bearer',
    expires_in: TOKEN_LIFETIME_MS.oauth / 1000,
    refresh_token: refreshToken,
    scope: SCOPE,
  };
}

/** Revoking a connected app must also stop it from refreshing its way back in. */
export async function disconnectClient(userId: string, clientId: string): Promise<void> {
  await db().transaction(async (tx) => {
    await tx
      .delete(oauthRefreshTokens)
      .where(and(eq(oauthRefreshTokens.userId, userId), eq(oauthRefreshTokens.clientId, clientId)));
    await tx
      .delete(accessTokens)
      .where(and(eq(accessTokens.userId, userId), eq(accessTokens.clientId, clientId)));
  });
}
