import { z } from 'zod';
import { previewOrder } from '@/server/commerce/checkout';
import { readBody, requireCaller, route, withSafetyLog } from '@/server/core/http';

const schema = z.object({ maxTotal: z.number().positive().optional() });

export const POST = route(async ({ request }) => {
  const caller = await requireCaller(request);
  const { maxTotal } = await readBody(request, schema);
  return withSafetyLog(caller.id, () => previewOrder(caller.id, { maxTotal }));
});
