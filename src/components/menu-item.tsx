import { allergenLabel, rupees } from '@/lib/domain';
import type { PersonalDish } from '@/server/commerce/menu';
import { AddButton } from './add-button';
import { Rating, Spice, VegMark } from './food';

export function MenuItem({ dish, canOrder }: { dish: PersonalDish; canOrder: boolean }) {
  return (
    <li className="flex items-center gap-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="flex items-start gap-2 font-semibold text-lg leading-snug">
          <VegMark type={dish.vegType} className="mt-1" />
          {dish.name}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
          <span className="font-ticket font-semibold text-ink tabular-nums">{rupees(dish.price)}</span>
          <Rating value={dish.rating} />
          <span>{dish.etaMinutes} min</span>
          <Spice level={dish.spiceLevel} />
          {dish.jainFriendly && <span>Jain friendly</span>}
        </p>
        {dish.allergens.length > 0 && (
          <p className="text-[0.9375rem] text-muted">
            Contains {dish.allergens.map(allergenLabel).join(', ').toLowerCase()}
          </p>
        )}
      </div>
      <AddButton dishId={dish.id} name={dish.name} disabled={!canOrder} />
    </li>
  );
}
