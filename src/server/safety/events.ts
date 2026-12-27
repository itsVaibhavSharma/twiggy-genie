import { desc, eq } from 'drizzle-orm';
import type { AppError, ErrorCode } from '@/server/core/errors';
import { logger } from '@/server/core/logger';
import { db } from '@/server/db/client';
import { guardrailEvents } from '@/server/db/schema';

type Source = (typeof guardrailEvents.$inferSelect)['source'];

/** Refusals that mean "the system protected the user", as opposed to ordinary errors such as a bad id. */
const GUARDRAILS: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'ALLERGEN_CONFLICT',
  'DIET_CONFLICT',
  'SPENDING_LIMIT_EXCEEDED',
  'CONFIRMATION_INVALID',
  'CONFIRMATION_EXPIRED',
  'CONFIRMATION_ALREADY_USED',
  'CART_CHANGED',
  'USER_CONFIRMATION_MISSING',
]);

export async function recordGuardrail(
  userId: string,
  source: Source,
  event: { code: string; message: string },
): Promise<void> {
  try {
    await db()
      .insert(guardrailEvents)
      .values({ userId, source, code: event.code, message: event.message.slice(0, 500) });
  } catch (error) {
    // The guardrail already did its job. Failing to log it must not turn a refusal into a crash.
    logger.error({ err: error, code: event.code }, 'could not record guardrail event');
  }
}

export async function recordIfGuardrail(userId: string, source: Source, error: AppError): Promise<void> {
  if (GUARDRAILS.has(error.code)) await recordGuardrail(userId, source, error);
}

export async function listGuardrailEvents(userId: string, limit = 30) {
  return db()
    .select({
      id: guardrailEvents.id,
      source: guardrailEvents.source,
      code: guardrailEvents.code,
      message: guardrailEvents.message,
      createdAt: guardrailEvents.createdAt,
    })
    .from(guardrailEvents)
    .where(eq(guardrailEvents.userId, userId))
    .orderBy(desc(guardrailEvents.createdAt))
    .limit(limit);
}
