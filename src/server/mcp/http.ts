import {
  createMcpHandler,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
} from '@modelcontextprotocol/server';
import { verifyToken } from '@/server/auth/tokens';
import { env } from '@/server/core/env';
import { AppError } from '@/server/core/errors';
import { logger } from '@/server/core/logger';
import { enforceRateLimit } from '@/server/core/rate-limit';
import { createTwiggyServer } from './server';

const REQUESTS_PER_MINUTE = 300;

/**
 * Any origin may call: requests are authorised by bearer token alone and cookies are never read here, so
 * there is no ambient authority for another site to abuse.
 */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const handler = createMcpHandler(
  ({ authInfo }) => {
    if (!authInfo) throw new Error('The MCP handler was reached without authentication');
    return createTwiggyServer(authInfo.clientId);
  },
  { onerror: (error) => logger.warn({ err: error }, 'mcp request rejected'), maxRequestBodySize: 256 * 1024 },
);

export function mcpUrl(): URL {
  return new URL('/mcp', env().APP_URL);
}

export async function handleMcp(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const authenticate = requireBearerAuth({
    resourceMetadataUrl: new URL('/.well-known/oauth-protected-resource/mcp', env().APP_URL).href,
    verifier: {
      async verifyAccessToken(token) {
        const row = await verifyToken(token);
        if (!row) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Unknown, expired or revoked token');
        return {
          token,
          // The SDK's name for "who is calling". Every token belongs to exactly one user.
          clientId: row.userId,
          scopes: ['twiggy:order'],
          expiresAt: Math.floor(row.expiresAt.getTime() / 1000),
        };
      },
    },
  });
  const auth = await authenticate(request);
  if (auth instanceof Response) return withCors(auth);

  try {
    await enforceRateLimit(`mcp:${auth.clientId}`, REQUESTS_PER_MINUTE, 60);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return withCors(Response.json(error, { status: error.status, headers: { 'Retry-After': '60' } }));
  }
  return withCors(await handler.fetch(request, { authInfo: auth }));
}
