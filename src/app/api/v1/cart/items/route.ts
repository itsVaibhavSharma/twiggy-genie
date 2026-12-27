import { z } from 'zod';
import { addItem, MAX_QUANTITY_PER_DISH } from '@/server/commerce/cart';
import { readBody, requireCaller, route, withSafetyLog } from '@/server/core/http';

const schema = z.object({
  dishId: z.string().max(20),
  quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_DISH).default(1),
  replaceCart: z.boolean().default(false),
});

export const POST = route(async ({ request }) => {
  const caller = await requireCaller(request);
  const input = await readBody(request, schema);
  return { cart: await withSafetyLog(caller.id, () => addItem({ userId: caller.id, ...input })) };
});
