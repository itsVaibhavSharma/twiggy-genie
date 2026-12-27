'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { CUISINES } from '@/lib/domain';
import { Input, Select } from './ui';

interface Values {
  query?: string;
  cuisine?: string;
  maxPrice?: number;
  sortBy?: string;
}

const TYPING_PAUSE_MS = 300;

/** The address bar holds the filters, so results can be reloaded, shared and stepped back through. */
export function Filters({ values }: { values: Values }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(values.query ?? '');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const apply = (change: Partial<Record<keyof Values, string>>) => {
    clearTimeout(timer.current);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...values, query, ...change }))
      if (value) params.set(key, String(value));
    startTransition(() => router.replace(`/restaurants?${params}`, { scroll: false }));
  };

  return (
    <search aria-busy={pending} className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1.2fr_1fr_1fr]">
      <div className="relative max-sm:col-span-2">
        <Search aria-hidden className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted" />
        <Input
          type="search"
          value={query}
          placeholder="Dish or restaurant"
          aria-label="Dish or restaurant"
          className="pl-9"
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => apply({ query: next }), TYPING_PAUSE_MS);
          }}
        />
      </div>
      <Select
        aria-label="Cuisine"
        className="max-sm:col-span-2"
        value={values.cuisine ?? ''}
        onChange={(event) => apply({ cuisine: event.target.value })}
      >
        <option value="">All cuisines</option>
        {CUISINES.map((cuisine) => (
          <option key={cuisine}>{cuisine}</option>
        ))}
      </Select>
      <Select
        aria-label="Price"
        value={values.maxPrice ?? ''}
        onChange={(event) => apply({ maxPrice: event.target.value })}
      >
        <option value="">Any price</option>
        {[150, 200, 300, 400].map((price) => (
          <option key={price} value={price}>
            Up to ₹{price}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Sort by"
        value={values.sortBy ?? 'rating'}
        onChange={(event) => apply({ sortBy: event.target.value })}
      >
        <option value="rating">Best rated</option>
        <option value="eta">Fastest</option>
        <option value="price">Cheapest</option>
      </Select>
    </search>
  );
}
