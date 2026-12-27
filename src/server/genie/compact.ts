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
    return `${cart(result.cart as Json)}\nconfirmation_id: ${result.confirmation_id}\n${result.next_step}`;
  },
};

export function compactResult(tool: string, result: Json): string {
  return RENDERERS[tool]?.(result) ?? JSON.stringify(result);
}
