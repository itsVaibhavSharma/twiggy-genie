import { trackOrder } from '@/server/commerce/orders';
import { requireCaller, route } from '@/server/core/http';

export const GET = route<{ id: string }>(async ({ request, params }) => ({
  order: await trackOrder((await requireCaller(request)).id, params.id),
}));
