import type { z } from 'zod';
import { DIET_LABELS, rupees } from '@/lib/domain';
import type { Cart } from '@/server/commerce/cart';
import type {
  Candidate,
  DishRow,
  Exclusions,
  RestaurantRow,
  SearchResult,
  Shopper,
} from '@/server/commerce/catalog';
import type { Preview } from '@/server/commerce/checkout';
import { travelMinutes } from '@/server/commerce/geo';
import type { Order, Usual } from '@/server/commerce/orders';
import { describeConflict, findConflict } from '@/server/safety/policy';
import type {
  cartOutput,
  menuOutput,
  orderOutput,
  previewOutput,
  searchInput,
  searchOutput,
  usualsOutput,
} from './schemas';

/** Domain objects to wire format. */

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

function dishView(dish: DishRow, etaMinutes: number) {
  return {
    dish_id: dish.id,
    name: dish.name,
    price: dish.price,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    rating: oneDecimal(dish.rating),
    prep_minutes: dish.prepMinutes,
    eta_minutes: etaMinutes,
  };
}

function restaurantView(restaurant: RestaurantRow, minutes: number) {
  return {
    restaurant_id: restaurant.id,
    name: restaurant.name,
    cuisine: restaurant.cuisine,
    city: restaurant.city,
    description: restaurant.description,
    rating: oneDecimal(restaurant.rating),
    is_open: restaurant.isOpen,
    open_hours: restaurant.openHours,
    price_band: restaurant.priceBand,
    travel_minutes: minutes,
  };
}

const EXCLUSION_TEXT: Record<keyof Exclusions, string> = {
  allergens: "contain something on the user's allergy list",
  diet: "do not fit the user's diet",
  closed: 'are from closed restaurants',
  price: 'cost more than the limit',
  eta: 'would take too long to arrive',
  spice: 'are outside the spice range',
  rating: 'are from restaurants rated too low',
};

function noResultsReason(
  result: SearchResult,
  input: z.output<typeof searchInput>,
  shopper: Shopper,
): string {
  const subject = input.query ? `"${input.query}"` : input.cuisine ? `${input.cuisine} food` : 'this request';
  const limit = input.max_price;
  const overLimit =
    limit !== undefined && result.alternatives.some(({ dish }) => dish.price > limit)
      ? ` Nothing safe costs ${rupees(limit)} or less right now, so every alternative is over the limit. Say so when offering them.`
      : '';
  if (result.textMatches === 0) {
    return `Nothing on Twiggy in ${shopper.city} matches ${subject}.${overLimit}`;
  }
  const reasons = (Object.entries(result.exclusions) as [keyof Exclusions, number][])
    .sort(([, a], [, b]) => b - a)
    .map(([reason, count]) => `${count} ${EXCLUSION_TEXT[reason]}`);
  const { nearestMiss } = result;
  const nearest = nearestMiss
    ? ` The ${nearestMiss.by === 'price' ? 'cheapest' : 'fastest'} is ${nearestMiss.dish.dish.name} (${nearestMiss.dish.dish.id}) from ${nearestMiss.dish.restaurant.name}: ${rupees(nearestMiss.dish.dish.price)}, ${nearestMiss.dish.etaMinutes} min, which is over the limit. Offer it only as that.`
    : '';
  return `${result.textMatches} dishes in ${shopper.city} match ${subject}, but none can be offered: ${reasons.join('; ')}.${nearest}${overLimit}${
    result.exclusions.diet && shopper.diet !== 'nonveg'
      ? ` The user is on a ${DIET_LABELS[shopper.diet].toLowerCase()} diet. Only they can change that, in Twiggy's Settings, not in this chat.`
      : ''
  }`;
}

const withRestaurant = ({ dish, restaurant, etaMinutes }: Candidate) => ({
  ...dishView(dish, etaMinutes),
  restaurant_id: restaurant.id,
  restaurant: restaurant.name,
});

export function searchView(
  result: SearchResult,
  input: z.output<typeof searchInput>,
  shopper: Shopper,
): z.input<typeof searchOutput> {
  return {
    applied: { city: shopper.city, diet: shopper.diet, avoiding_allergens: [...shopper.allergens] },
    total_dishes: result.totalDishes,
    exact_match: result.exactMatch,
    restaurants: result.restaurants.map((hit) => ({
      ...restaurantView(hit.restaurant, hit.travelMinutes),
      dishes: hit.dishes.map(({ dish, etaMinutes }) => dishView(dish, etaMinutes)),
    })),
    ...(result.totalDishes === 0 && {
      no_results: {
        reason: noResultsReason(result, input, shopper),
        alternatives: result.alternatives.map(withRestaurant),
      },
    }),
  };
}

export function menuView(
  restaurant: RestaurantRow,
  dishes: DishRow[],
  shopper: Shopper,
): z.input<typeof menuOutput> {
  const minutes = travelMinutes(restaurant, shopper.location);
  const unavailable = !restaurant.isOpen
    ? 'The restaurant is closed.'
    : restaurant.city !== shopper.city
      ? `The restaurant does not deliver to ${shopper.city}.`
      : null;
  return {
    ...restaurantView(restaurant, minutes),
    dishes: dishes.map((dish) => {
      const conflict = findConflict(dish, shopper);
      const reason = conflict ? describeConflict(dish.name, conflict, "the user's") : unavailable;
      return {
        ...dishView(dish, dish.prepMinutes + minutes),
        orderable: reason === null,
        ...(reason && { blocked_reason: reason }),
      };
    }),
  };
}

export function cartView(cart: Cart): z.input<typeof cartOutput> {
  const overBudget =
    cart.defaultBudget !== null && cart.total > cart.defaultBudget ? cart.total - cart.defaultBudget : 0;
  const warnings = cart.lines.flatMap((line) => (line.problem ? [line.problem] : []));
  if (cart.restaurant && !cart.restaurant.isOpen)
    warnings.push(`${cart.restaurant.name} is closed right now.`);
  if (overBudget > 0) {
    warnings.push(
      `The total is ${rupees(overBudget)} over the user's usual budget of ${rupees(cart.defaultBudget ?? 0)}. Tell them.`,
    );
  }
  if (cart.unverifiableAllergens.length > 0 && cart.lines.length > 0) {
    warnings.push(
      `Twiggy has no allergen data for ${cart.unverifiableAllergens.join(', ')}. Tell the user to check with the restaurant.`,
    );
  }
  return {
    restaurant: cart.restaurant && {
      restaurant_id: cart.restaurant.id,
      name: cart.restaurant.name,
      is_open: cart.restaurant.isOpen,
    },
    items: cart.lines.map((line) => ({
      dish_id: line.dishId,
      name: line.name,
      quantity: line.quantity,
      unit_price: line.unitPrice,
      line_total: line.lineTotal,
      veg_type: line.vegType,
      spice_level: line.spiceLevel,
      allergens: line.allergens,
      ...(line.addedBy && { added_by: line.addedBy }),
    })),
    item_count: cart.itemCount,
    total: cart.total,
    eta_minutes: cart.etaMinutes,
    delivery_address: cart.address.line,
    default_budget: cart.defaultBudget,
    ...(overBudget > 0 && { over_budget_by: overBudget }),
    warnings,
  };
}

export function previewView({
  cart,
  confirmation,
  needsSecondConfirmation,
}: Preview): z.input<typeof previewOutput> {
  return {
    confirmation_id: confirmation.id,
    expires_at: confirmation.expiresAt,
    cart: cartView(cart),
    needs_second_confirmation: needsSecondConfirmation,
    next_step:
      'Nothing is ordered yet. Show the user the dishes, total, delivery time and address, and ask for a clear yes. ' +
      'Call place_order only after they reply.',
  };
}

export function orderView(order: Order): z.input<typeof orderOutput> {
  return {
    order_id: order.id,
    status: order.status,
    restaurant: order.restaurant.name,
    items: order.items.map(({ dishId, name, quantity }) => ({ dish_id: dishId, name, quantity })),
    total: order.total,
    eta_minutes: order.etaMinutes,
    delivery_address: order.address,
    placed_at: order.placedAt,
    can_cancel: order.canCancel,
    timeline: order.timeline,
  };
}

export function usualsView(usuals: Usual[]): z.input<typeof usualsOutput> {
  return {
    usuals: usuals.map((usual) => ({
      dish_id: usual.dishId,
      name: usual.name,
      restaurant_id: usual.restaurantId,
      restaurant: usual.restaurantName,
      price: usual.price,
      times_ordered: usual.timesOrdered,
      last_ordered_at: usual.lastOrderedAt,
      orderable: usual.orderable,
    })),
  };
}
