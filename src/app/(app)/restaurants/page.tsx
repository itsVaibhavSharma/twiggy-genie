import { Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { CartDock } from '@/components/cart-dock';
import { Filters } from '@/components/filters';
import { Rating, VegMark } from '@/components/food';
import { Page } from '@/components/page';
import { allergenLabel, CUISINES, DIET_LABELS, rupees } from '@/lib/domain';
import { requireUser } from '@/server/auth/session';
import { search } from '@/server/commerce/catalog';
import { getShopper } from '@/server/commerce/profile';

export const metadata: Metadata = { title: 'Restaurants' };

/** A hand-edited address should show restaurants, not an error, so each bad filter is dropped. */
const filterSchema = z.object({
  query: z.string().max(200).optional().catch(undefined),
  cuisine: z.enum(CUISINES).optional().catch(undefined),
  maxPrice: z.coerce.number().positive().optional().catch(undefined),
  sortBy: z.enum(['rating', 'eta', 'price']).optional().catch(undefined),
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function RestaurantsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const filters = filterSchema.parse(await searchParams);
  const { shopper } = await getShopper(user.id);
  const result = await search(
    { sortBy: 'rating', ...filters, includeClosed: true, limit: 40, dishesPerRestaurant: 3 },
    shopper,
  );
  const rules = [
    DIET_LABELS[shopper.diet].toLowerCase(),
    ...shopper.allergens.map((allergen) => `no ${allergenLabel(allergen).toLowerCase()}`),
  ];

  return (
    <>
      <Page
        wide
        title={`Restaurants in ${shopper.city}`}
        intro={
          <p>
            Only dishes that fit you: {rules.join(', ')}.{' '}
            <Link href="/settings" className="text-link underline underline-offset-4">
              Change
            </Link>
          </p>
        }
      >
        <Filters values={filters} />
        {result.restaurants.length === 0 && (
          <p className="mt-10 text-lg">
            Nothing here matches all of that. Try a different word, a higher price or another cuisine.
          </p>
        )}
        {!result.exactMatch && result.restaurants.length > 0 && (
          <p className="mt-6 text-muted">No exact match for “{filters.query}”. These come close.</p>
        )}
        <ul className="mt-6 divide-y divide-line border-line border-y">
          {result.restaurants.map(({ restaurant, travelMinutes, dishes }) => (
            <li key={restaurant.id}>
              <Link
                href={`/restaurants/${restaurant.id}`}
                className="group grid gap-x-8 gap-y-3 py-5 sm:grid-cols-[1fr_1.1fr]"
              >
                <span>
                  <span className="display block text-xl group-hover:text-link">{restaurant.name}</span>
                  <span className="text-muted">{restaurant.cuisine}</span>
                  <span className="mt-1 flex items-center gap-4 text-muted">
                    <Rating value={restaurant.rating} />
                    <span className="inline-flex items-center gap-1">
                      <Clock aria-hidden className="size-3.5" />
                      {travelMinutes} min away
                    </span>
                  </span>
                  {!restaurant.isOpen && (
                    <span className="mt-1 block font-semibold text-mirchi">Closed right now</span>
                  )}
                </span>
                <span className="block space-y-1">
                  {dishes.map(({ dish }) => (
                    <span key={dish.id} className="flex items-center gap-2">
                      <VegMark type={dish.vegType} />
                      <span className="min-w-0 flex-1 truncate">{dish.name}</span>
                      <span className="font-ticket tabular-nums">{rupees(dish.price)}</span>
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Page>
      <CartDock />
    </>
  );
}
