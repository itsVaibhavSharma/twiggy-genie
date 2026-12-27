import { getMenu } from '@/server/commerce/catalog';
import { travelMinutes } from '@/server/commerce/geo';
import { getShopper } from '@/server/commerce/profile';
import { requireCaller, route } from '@/server/core/http';
import { describeConflict, findConflict } from '@/server/safety/policy';

export const GET = route<{ id: string }>(async ({ request, params }) => {
  const caller = await requireCaller(request);
  const [{ restaurant, dishes }, { shopper }] = await Promise.all([
    getMenu(params.id),
    getShopper(caller.id),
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
});
