import { clearCart, loadCart } from '@/server/commerce/cart';
import { requireCaller, route } from '@/server/core/http';

export const GET = route(async ({ request }) => ({
  cart: await loadCart((await requireCaller(request)).id),
}));
export const DELETE = route(async ({ request }) => ({
  cart: await clearCart((await requireCaller(request)).id),
}));
