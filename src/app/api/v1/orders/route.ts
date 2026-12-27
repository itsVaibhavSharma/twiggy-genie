import { z } from 'zod';
import { placeOrder } from '@/server/commerce/checkout';
import { listOrders } from '@/server/commerce/orders';
import { readBody, requireCaller, route, withSafetyLog } from '@/server/core/http';

export const GET = route(async ({ request }) => ({
  orders: await listOrders((await requireCaller(request)).id),
}));

const schema = z.object({ confirmationId: z.string().min(1).max(80) });

export const POST = route(async ({ request }) => {
  const caller = await requireCaller(request);
  const { confirmationId } = await readBody(request, schema);
  return withSafetyLog(caller.id, () => placeOrder({ userId: caller.id, confirmationId }));
});
