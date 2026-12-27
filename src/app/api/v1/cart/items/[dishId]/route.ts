import { z } from 'zod';
import { MAX_QUANTITY_PER_DISH, setItemQuantity } from '@/server/commerce/cart';
import { readBody, requireCaller, route } from '@/server/core/http';

const schema = z.object({
  quantity: z.number().int().min(0).max(MAX_QUANTITY_PER_DISH),
  /** The host of a group order may adjust what a friend added. */
  memberId: z.uuid().nullable().default(null),
});

export const PATCH = route<{ dishId: string }>(async ({ request, params }) => {
  const caller = await requireCaller(request);
  const { quantity, memberId } = await readBody(request, schema);
  return { cart: await setItemQuantity({ userId: caller.id, dishId: params.dishId, quantity, memberId }) };
});
