import { cancelOrder } from '@/server/commerce/orders';
import { requireCaller, route } from '@/server/core/http';

export const POST = route<{ id: string }>(async ({ request, params }) => ({
  order: await cancelOrder((await requireCaller(request)).id, params.id, null),
}));
