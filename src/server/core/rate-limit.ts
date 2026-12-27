import { lt, sql } from 'drizzle-orm';
import { db } from '@/server/db/client';
import { rateLimits } from '@/server/db/schema';
import { AppError } from './errors';

/** Fixed window, counted in Postgres so the limit holds across restarts and replicas. */
export async function enforceRateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const resetAt = new Date(Date.now() + windowSeconds * 1000);
  const expired = sql`${rateLimits.resetAt} <= now()`;
  const [row] = await db()
    .insert(rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${expired} then excluded.reset_at else ${rateLimits.resetAt} end`,
      },
    })
    .returning();
  if (row && row.count > limit) {
    const retryAfter = Math.max(1, Math.ceil((row.resetAt.getTime() - Date.now()) / 1000));
    throw new AppError('RATE_LIMITED', `Too many requests. Try again in ${retryAfter} seconds.`, {
      retry_after_seconds: retryAfter,
    });
  }
}

export async function deleteExpiredRateLimits(): Promise<void> {
  await db().delete(rateLimits).where(lt(rateLimits.resetAt, new Date()));
}
