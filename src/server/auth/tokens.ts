import { and, desc, eq, gt, inArray, lt } from 'drizzle-orm';
import { randomToken, sha256 } from '@/server/core/crypto';
import { db, type Executor } from '@/server/db/client';
import { accessTokens } from '@/server/db/schema';

type TokenKind = (typeof accessTokens.$inferSelect)['kind'];

const DAY_MS = 24 * 60 * 60_000;

export const TOKEN_LIFETIME_MS: Record<TokenKind, number> = {
  personal: 90 * DAY_MS,
  eval: 7 * DAY_MS,
  /** Minted for each chat turn, so it only has to outlive one. */
  genie: 15 * 60_000,
  oauth: 60 * 60_000,
};

export interface IssuedToken {
  id: string;
  token: string;
  expiresAt: Date;
}

/** The plain token is returned once and never stored. */
export async function issueToken(
  input: { userId: string; kind: TokenKind; label: string; clientId?: string },
  executor: Executor = db(),
): Promise<IssuedToken> {
  const token = randomToken('twg');
  const expiresAt = new Date(Date.now() + TOKEN_LIFETIME_MS[input.kind]);
  const [row] = await executor
    .insert(accessTokens)
    .values({ ...input, tokenHash: sha256(token), expiresAt })
    .returning({ id: accessTokens.id });
  if (!row) throw new Error('Token insert returned no row');
  return { id: row.id, token, expiresAt };
}

export async function verifyToken(token: string) {
  const [row] = await db()
    .select()
    .from(accessTokens)
    .where(and(eq(accessTokens.tokenHash, sha256(token)), gt(accessTokens.expiresAt, new Date())));
  if (!row) return null;
  // Good enough to show "last used today" without a write on every call.
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db().update(accessTokens).set({ lastUsedAt: new Date() }).where(eq(accessTokens.id, row.id));
  }
  return row;
}

/** The connections a user can see and revoke. Genie's own short-lived tokens are an internal detail. */
export async function listTokens(userId: string) {
  return db()
    .select({
      id: accessTokens.id,
      label: accessTokens.label,
      kind: accessTokens.kind,
      createdAt: accessTokens.createdAt,
      expiresAt: accessTokens.expiresAt,
      lastUsedAt: accessTokens.lastUsedAt,
    })
    .from(accessTokens)
    .where(
      and(
        eq(accessTokens.userId, userId),
        inArray(accessTokens.kind, ['personal', 'oauth']),
        gt(accessTokens.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(accessTokens.createdAt));
}

export async function revokeToken(userId: string, id: string): Promise<{ clientId: string | null } | null> {
  const [removed] = await db()
    .delete(accessTokens)
    .where(and(eq(accessTokens.id, id), eq(accessTokens.userId, userId)))
    .returning({ clientId: accessTokens.clientId });
  return removed ?? null;
}

export async function deleteExpiredTokens(): Promise<void> {
  await db().delete(accessTokens).where(lt(accessTokens.expiresAt, new Date()));
}
