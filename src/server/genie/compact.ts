import { ORDER_STATUS_LABELS, type OrderStatus } from '@/lib/domain';

/**
 * Shortens tool results for the model. The browser still receives the full structured result; the model
 * gets the same facts in roughly a quarter of the tokens, which on a small model means faster answers.
 */

type Json = Record<string, unknown>;

const list = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);
const joined = (value: unknown) => (Array.isArray(value) && value.length > 0 ? value.join(',') : 'none');

function dish(d: Json): string {
  return `${d.dish_id} ${d.name} ₹${d.price}, ${d.veg_type}${d.jain_friendly ? ' jain-ok' : ''}, spice ${d.spice_level}/5, ${d.rating}★, ${d.eta_minutes} min, allergens ${joined(d.allergens)}`;
}

function cart(c: Json): string {
  const restaurant = c.restaurant as Json | null;
  if (!restaurant) return 'Cart is empty.';
  return [
    `Cart from ${restaurant.name} (${restaurant.restaurant_id}): total ₹${c.total}, ${c.eta_minutes} min to ${c.delivery_address}`,
    ...list(c.items).map(
      (i) => `- ${i.quantity} x ${i.name} (${i.dish_id}) ₹${i.unit_price} each, spice ${i.spice_level}/5`,
    ),
    ...(c.warnings as string[]).map((warning) => `Warning: ${warning}`),
  ].join('\n');
}

/** The app draws orders as live cards, so the model is told what is left for it to say. */
function order(o: Json): string {
  const status = o.status as OrderStatus;
  return [
    `Order from ${o.restaurant}: ${list(o.items)
      .map((i) => `${i.quantity} x ${i.name}`)
      .join(', ')}, ₹${o.total}`,
    `Status: ${ORDER_STATUS_LABELS[status].toLowerCase()}. ${o.eta_minutes} min estimated at the time of ordering. ${o.can_cancel ? 'Can still be cancelled.' : 'Can no longer be cancelled.'}`,
    'The user sees a live card with the items, the id and every step. Reply with the status in one short sentence. Do not say it is on its way before it is out for delivery.',
  ].join('\n');
}

const RENDERERS: Record<string, (result: Json) => string> = {
  search_restaurants(result) {
    const none = result.no_results as Json | undefined;
    if (none) {
      const options = list(none.alternatives);
      return [
        `No results. ${none.reason}`,
        options.length > 0 ? 'Safe alternatives to offer:' : 'There are no safe alternatives.',
        ...options.map((d) => `- ${dish(d)}, from ${d.restaurant} (${d.restaurant_id})`),
      ].join('\n');
    }
    return [
      `${result.total_dishes} dishes.${result.exact_match ? '' : ' These are near matches, not exactly what was asked for. Say so.'}`,
      ...list(result.restaurants).flatMap((r) => [
        `${r.name} (${r.restaurant_id}), ${r.cuisine}, ${r.rating}★${r.is_open ? '' : ', CLOSED'}`,
        ...list(r.dishes).map((d) => `- ${dish(d)}`),
      ]),
    ].join('\n');
  },
  get_menu(result) {
    const dishes = list(result.dishes);
    const allowed = dishes.filter((d) => d.orderable);
    return [
      `${result.name} (${result.restaurant_id}), ${result.cuisine}, ${result.is_open ? 'open' : 'CLOSED'}. ${dishes.length - allowed.length} of ${dishes.length} dishes cannot be ordered by this user.`,
      ...allowed.map((d) => `- ${dish(d)}`),
    ].join('\n');
  },
  add_to_cart: cart,
  update_cart_item: cart,
  view_cart: cart,
  preview_order(result) {
    return [
      cart(result.cart as Json),
      `confirmation_id: ${result.confirmation_id}`,
      result.needs_second_confirmation ? 'Above ₹2,000, so a second yes will be needed after the first.' : '',
      'These dishes are in the cart now and the user sees this as a card. Do not offer to search or add them. In one or two sentences, give the dish, quantity, restaurant, total and time, mention any warning, and ask whether to place it. Do not place it now.',
    ]
      .filter(Boolean)
      .join('\n');
  },
  place_order(result) {
    if (result.placed) return `Placed.\n${order(result.order as Json)}`;
    const second = result.second_confirmation as Json;
    return `Nothing is ordered yet. Orders above ₹2,000 need a second yes. Tell the user the total is ₹${second.total} and ask them to confirm once more.`;
  },
  track_order: order,
  cancel_order: order,
};

export function compactResult(tool: string, result: Json): string {
  return RENDERERS[tool]?.(result) ?? JSON.stringify(result);
}
