'use client';

import { Clock } from 'lucide-react';
import type { z } from 'zod';
import { rupees } from '@/lib/domain';
import type { Order } from '@/server/commerce/orders';
import type { orderOutput, placeOrderOutput, previewOutput, searchOutput } from '@/server/mcp/schemas';
import { AddButton } from '../add-button';
import { Rating, Spice, VegMark } from '../food';
import { Button, cx } from '../ui';

type SearchResult = z.output<typeof searchOutput>;
type PreviewResult = z.output<typeof previewOutput>;
type OrderResult = z.output<typeof orderOutput>;
type PlaceResult = z.output<typeof placeOrderOutput>;

const MAX_CARDS = 6;

export function DishResults({ result }: { result: SearchResult }) {
  const found = result.restaurants.flatMap((restaurant) =>
    restaurant.dishes.map((dish) => ({ ...dish, restaurant: restaurant.name })),
  );
  const dishes = (found.length > 0 ? found : (result.no_results?.alternatives ?? [])).slice(0, MAX_CARDS);
  if (dishes.length === 0) return null;
  return (
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2" aria-label="Dishes found">
      {dishes.map((dish) => (
        <DishCard key={dish.dish_id} dish={dish} />
      ))}
    </ul>
  );
}

function DishCard({
  dish,
}: {
  dish: SearchResult['restaurants'][number]['dishes'][number] & { restaurant: string };
}) {
  return (
    <li className="flex w-60 shrink-0 snap-start flex-col rounded-xl border border-line bg-raised p-3">
      <p className="flex items-start gap-2 font-semibold leading-snug">
        <VegMark type={dish.veg_type} className="mt-0.5" />
        {dish.name}
      </p>
      <p className="mt-0.5 text-muted">{dish.restaurant}</p>
      <p className="mt-1.5 flex items-center gap-3 text-[0.9375rem] text-muted">
        <Rating value={dish.rating} />
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Clock aria-hidden className="size-3.5" />
          {dish.eta_minutes} min
        </span>
        <Spice level={dish.spice_level} />
      </p>
      <div className="mt-auto flex items-center justify-between pt-3">
        <span className="font-ticket text-lg font-semibold tabular-nums">{rupees(dish.price)}</span>
        <AddButton dishId={dish.dish_id} name={dish.name} />
      </div>
    </li>
  );
}

export function PreviewCard({
  result,
  active,
  onConfirm,
}: {
  result: PreviewResult;
  /** Only the newest preview can be confirmed, and only while the cart still matches it. */
  active: boolean;
  onConfirm: () => void;
}) {
  const { cart } = result;
  return (
    <section
      aria-label="Order preview"
      className={cx('rounded-xl border-2 bg-raised p-4', active ? 'border-haldi' : 'border-line opacity-75')}
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="display text-lg">{cart.restaurant?.name}</span>
        <span className="font-ticket text-lg font-semibold tabular-nums">{rupees(cart.total)}</span>
      </p>
      <ul className="mt-1">
        {cart.items.map((item) => (
          <li key={`${item.dish_id}:${item.added_by}`} className="flex items-center gap-2">
            <VegMark type={item.veg_type} />
            {item.quantity} × {item.name}
            {item.added_by && <span className="text-muted">for {item.added_by}</span>}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-muted">
        About {cart.eta_minutes} minutes to {cart.delivery_address}
      </p>
      {cart.over_budget_by && (
        <p className="mt-1 font-medium">
          {rupees(cart.over_budget_by)} over your usual {rupees(cart.default_budget ?? 0)}
        </p>
      )}
      {active ? (
        <Button className="mt-3 w-full sm:w-auto" onClick={onConfirm}>
          Yes, place this order
        </Button>
      ) : (
        <p className="mt-2 text-[0.9375rem] text-muted">This preview is no longer current.</p>
      )}
    </section>
  );
}

export function SecondYesCard({
  result,
  active,
  onConfirm,
}: {
  result: PlaceResult;
  active: boolean;
  onConfirm: () => void;
}) {
  if (!result.second_confirmation) return null;
  const total = rupees(result.second_confirmation.total);
  return (
    <section aria-label="Second confirmation" className="rounded-xl border-2 border-haldi bg-haldi-soft p-4">
      <p className="font-semibold">Orders above ₹2,000 need a second yes. This one is {total}.</p>
      {active && (
        <Button className="mt-3" onClick={onConfirm}>
          Yes, spend {total}
        </Button>
      )}
    </section>
  );
}

/** The wire format carries what a card needs; live updates then replace it by id. */
export function toOrder(order: OrderResult): Order {
  return {
    id: order.order_id,
    status: order.status,
    restaurant: { id: '', name: order.restaurant },
    items: order.items.map((item) => ({
      dishId: item.dish_id,
      name: item.name,
      quantity: item.quantity,
      unitPrice: 0,
      addedBy: null,
    })),
    total: order.total,
    etaMinutes: order.eta_minutes,
    address: order.delivery_address,
    placedAt: order.placed_at,
    arrivesAt: null,
    canCancel: order.can_cancel,
    cancelReason: null,
    timeline: order.timeline,
  };
}
