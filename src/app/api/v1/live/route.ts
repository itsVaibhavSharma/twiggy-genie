import { loadCart } from '@/server/commerce/cart';
import { listActiveOrders, type Order, trackOrder } from '@/server/commerce/orders';
import { requireCaller, route } from '@/server/core/http';
import { eventStream, sleep } from '@/server/core/sse';

const TICK_MS = 1500;
/** Clients reconnect on their own, and each reconnect checks the session again. */
const MAX_STREAM_MS = 10 * 60_000;

/** One stream per open tab: the cart whenever it changes, and each order whenever its status moves. */
export const GET = route(async ({ request }) => {
  const { id: userId } = await requireCaller(request);

  return eventStream(request, async function* (signal) {
    const endsAt = Date.now() + MAX_STREAM_MS;
    const seen = new Map<string, Order['status']>();
    let cartVersion: string | undefined;

    while (!signal.aborted && Date.now() < endsAt) {
      const cart = await loadCart(userId);
      const version = `${cart.id}:${cart.version}`;
      if (version !== cartVersion) {
        cartVersion = version;
        yield { event: 'cart', data: cart };
      }

      const active = await listActiveOrders(userId);
      const current = new Set(active.map((order) => order.id));
      // An order that just left the active list was delivered or cancelled: report that once.
      const finished = [...seen.keys()].filter((id) => !current.has(id));
      for (const order of [...active, ...(await Promise.all(finished.map((id) => trackOrder(userId, id))))]) {
        if (seen.get(order.id) !== order.status) yield { event: 'order', data: order };
        if (current.has(order.id)) seen.set(order.id, order.status);
        else seen.delete(order.id);
      }
      await sleep(TICK_MS, signal);
    }
  });
});
