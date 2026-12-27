import { and, eq, gt, lt } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { randomToken, sha256 } from '@/server/core/crypto';
import { env } from '@/server/core/env';
import { AppError } from '@/server/core/errors';
import { db } from '@/server/db/client';
import { sessions, users } from '@/server/db/schema';
import type { User } from './users';

const COOKIE = 'twiggy_session';
const LIFETIME_MS = 30 * 24 * 60 * 60_000;

/** The browser holds a random token; the database holds only its hash. */
export async function startSession(userId: string): Promise<void> {
  const token = randomToken('tws');
  const expiresAt = new Date(Date.now() + LIFETIME_MS);
  await db()
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  await db()
    .insert(sessions)
    .values({ tokenHash: sha256(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: env().APP_URL.startsWith('https://'),
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token)
    await db()
      .delete(sessions)
      .where(eq(sessions.tokenHash, sha256(token)));
  jar.delete(COOKIE);
}

/** Memoised per request, so a layout and its page do one lookup between them. */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db()
    .select({ id: users.id, name: users.name, email: users.email, kind: users.kind })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())));
  return row ?? null;
});

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new AppError('UNAUTHENTICATED', 'Please sign in first.');
  return user;
}
