import { count } from 'drizzle-orm';
import { logger } from '@/server/core/logger';
import { db } from '@/server/db/client';
import { dishes } from '@/server/db/schema';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [row] = await db().select({ dishes: count() }).from(dishes);
    const ready = (row?.dishes ?? 0) > 0;
    return Response.json(
      { status: ready ? 'ok' : 'empty', dishes: row?.dishes ?? 0 },
      { status: ready ? 200 : 503 },
    );
  } catch (error) {
    logger.error({ err: error }, 'health check failed');
    return Response.json({ status: 'down' }, { status: 503 });
  }
}
