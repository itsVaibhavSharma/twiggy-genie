import { ArrowLeft, Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CartDock } from '@/components/cart-dock';
import { Rating } from '@/components/food';
import { MenuItem } from '@/components/menu-item';
import { Page } from '@/components/page';
import { Notice } from '@/components/ui';
import { requireUser } from '@/server/auth/session';
import { menuFor } from '@/server/commerce/menu';
import { AppError } from '@/server/core/errors';

export const metadata: Metadata = { title: 'Menu' };

export default async function MenuPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const menu = await menuFor(user.id, id).catch((error: unknown) => {
    if (error instanceof AppError && error.code === 'RESTAURANT_NOT_FOUND') notFound();
    throw error;
  });
  const { restaurant, dishes, deliversHere } = menu;
  const canOrder = restaurant.isOpen && deliversHere;
  const safe = dishes.filter((dish) => !dish.blockedReason);
  const blocked = dishes.filter((dish) => dish.blockedReason);

  return (
    <>
      <Page
        title={restaurant.name}
        intro={
          <>
            <p>{restaurant.description}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 text-base">
              <span>{restaurant.cuisine}</span>
              <Rating value={restaurant.rating} />
              {deliversHere && (
                <span className="inline-flex items-center gap-1">
                  <Clock aria-hidden className="size-3.5" />
                  {menu.travelMinutes} min away
                </span>
              )}
              <span>Usual hours {restaurant.openHours}</span>
            </p>
          </>
        }
      >
        <Link href="/restaurants" className="mb-5 inline-flex items-center gap-2 text-link hover:underline">
          <ArrowLeft aria-hidden className="size-4" />
          All restaurants
        </Link>
        {!restaurant.isOpen && <Notice>{restaurant.name} is closed and cannot take orders right now.</Notice>}
        {!deliversHere && (
          <Notice>
            {restaurant.name} is in {restaurant.city} and does not deliver to your address.
          </Notice>
        )}
        <ul className="divide-y divide-line">
          {safe.map((dish) => (
            <MenuItem key={dish.id} dish={dish} canOrder={canOrder} />
          ))}
        </ul>
        {safe.length === 0 && <p className="text-lg">Nothing on this menu fits your diet and allergies.</p>}
        {blocked.length > 0 && (
          <details className="mt-8 border-line border-t pt-4">
            <summary className="font-semibold">
              {blocked.length} {blocked.length === 1 ? 'dish' : 'dishes'} hidden because of your diet or
              allergies
            </summary>
            <ul className="mt-2 space-y-1 text-muted">
              {blocked.map((dish) => (
                <li key={dish.id}>{dish.blockedReason}</li>
              ))}
            </ul>
          </details>
        )}
      </Page>
      <CartDock />
    </>
  );
}
