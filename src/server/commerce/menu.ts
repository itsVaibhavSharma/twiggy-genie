import { describeConflict, findConflict } from '@/server/safety/policy';
import { getMenu } from './catalog';
import { travelMinutes } from './geo';
import { getShopper } from './profile';

/** A restaurant's menu as one user sees it: with their delivery times, and why a dish is off limits. */
export async function menuFor(userId: string, restaurantId: string) {
  const [{ restaurant, dishes }, { shopper }] = await Promise.all([
    getMenu(restaurantId),
    getShopper(userId),
  ]);
  const travel = travelMinutes(restaurant, shopper.location);
  return {
    restaurant,
    travelMinutes: travel,
    deliversHere: restaurant.city === shopper.city,
    dishes: dishes.map((dish) => {
      const conflict = findConflict(dish, shopper);
      return {
        ...dish,
        etaMinutes: dish.prepMinutes + travel,
        blockedReason: conflict && describeConflict(dish.name, conflict),
      };
    }),
  };
}

export type PersonalMenu = Awaited<ReturnType<typeof menuFor>>;
export type PersonalDish = PersonalMenu['dishes'][number];
