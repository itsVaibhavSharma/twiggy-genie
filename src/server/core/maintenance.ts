import { lt } from 'drizzle-orm';
import { deleteExpiredTokens } from '@/server/auth/tokens';
import { deleteStaleEvalUsers } from '@/server/auth/users';
import { db } from '@/server/db/client';
import { groupOrders, oauthCodes, oauthRefreshTokens, sessions } from '@/server/db/schema';
import { logger } from './logger';
import { deleteExpiredRateLimits } from './rate-limit';

const HOUR_MS = 60 * 60_000;
const EVAL_USER_LIFETIME_MS = 7 * 24 * HOUR_MS;

/** Expiry is always enforced when something is read. This only keeps the tables small. */
export async function cleanUp(now = new Date()): Promise<void> {
  await Promise.all([
    deleteExpiredTokens(),
    deleteExpiredRateLimits(),
    deleteStaleEvalUsers(new Date(now.getTime() - EVAL_USER_LIFETIME_MS)),
    db().delete(sessions).where(lt(sessions.expiresAt, now)),
    db().delete(oauthCodes).where(lt(oauthCodes.expiresAt, now)),
    db().delete(oauthRefreshTokens).where(lt(oauthRefreshTokens.expiresAt, now)),
    db().delete(groupOrders).where(lt(groupOrders.expiresAt, now)),
  ]);
}

export function scheduleCleanUp(): void {
  const run = () => cleanUp().catch((error) => logger.error({ err: error }, 'clean-up failed'));
  void run();
  setInterval(run, HOUR_MS).unref();
}
