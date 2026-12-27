'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import {
  ALLERGENS,
  type Allergen,
  allergenLabel,
  CITIES,
  CITY_NAMES,
  type City,
  cityCentre,
  DIET_LABELS,
  DIETS,
  type Diet,
} from '@/lib/domain';
import { cx, Field, Input, Select } from './ui';

export interface EatingValue {
  diet: Diet;
  allergens: string[];
}

export interface ProfileValue extends EatingValue {
  city: City;
  addressLine: string;
  lat: number;
  lng: number;
  defaultBudget: number | null;
}

export function newProfile(city: City = 'Bengaluru'): ProfileValue {
  const area = cityCentre(city);
  return {
    diet: 'veg',
    allergens: [],
    defaultBudget: 400,
    city,
    addressLine: `${area.name}, ${city}`,
    lat: area.lat,
    lng: area.lng,
  };
}

const pill = (active: boolean) =>
  cx(
    'min-h-11 rounded-lg border px-3 font-medium transition',
    active ? 'border-leaf bg-leaf text-on-leaf' : 'border-line bg-raised hover:border-muted',
  );

export function EatingFields({
  value,
  onChange,
}: {
  value: EatingValue;
  onChange: (value: EatingValue) => void;
}) {
  const [draft, setDraft] = useState('');
  const custom = value.allergens.filter((item) => !ALLERGENS.includes(item as Allergen));

  const toggle = (allergen: string) =>
    onChange({
      ...value,
      allergens: value.allergens.includes(allergen)
        ? value.allergens.filter((item) => item !== allergen)
        : [...value.allergens, allergen],
    });
  const addCustom = () => {
    const name = draft.trim().toLowerCase();
    if (name && !value.allergens.includes(name)) toggle(name);
    setDraft('');
  };

  return (
    <>
      <fieldset>
        <legend className="mb-1.5 font-semibold">What do you eat?</legend>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((diet) => (
            <button
              key={diet}
              type="button"
              aria-pressed={value.diet === diet}
              className={pill(value.diet === diet)}
              onClick={() => onChange({ ...value, diet })}
            >
              {DIET_LABELS[diet]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 font-semibold">Allergies</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((allergen) => (
            <button
              key={allergen}
              type="button"
              aria-pressed={value.allergens.includes(allergen)}
              className={pill(value.allergens.includes(allergen))}
              onClick={() => toggle(allergen)}
            >
              {allergenLabel(allergen)}
            </button>
          ))}
          {custom.map((item) => (
            <button
              key={item}
              type="button"
              className={cx(pill(true), 'inline-flex items-center gap-1.5')}
              onClick={() => toggle(item)}
            >
              {allergenLabel(item)}
              <X aria-label="Remove" className="size-4" />
            </button>
          ))}
        </div>
        <Input
          className="mt-2"
          value={draft}
          placeholder="Something else? Type it and press Enter"
          aria-label="Another allergy"
          maxLength={40}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={addCustom}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            addCustom();
          }}
        />
        <p className="mt-1 text-[0.9375rem] text-muted">
          Dishes with these are never added to your cart, by you or by any assistant.
        </p>
      </fieldset>
    </>
  );
}

export function ProfileFields({
  value,
  onChange,
}: {
  value: ProfileValue;
  onChange: (value: ProfileValue) => void;
}) {
  const areas = CITIES[value.city];
  const area = areas.find((item) => item.lat === value.lat && item.lng === value.lng);

  const moveTo = (city: City, name: string) => {
    const next = CITIES[city].find((item) => item.name === name) ?? cityCentre(city);
    onChange({ ...value, city, lat: next.lat, lng: next.lng, addressLine: `${next.name}, ${city}` });
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="City">
          <Select value={value.city} onChange={(event) => moveTo(event.target.value as City, '')}>
            {CITY_NAMES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </Select>
        </Field>
        <Field label="Area">
          <Select value={area?.name ?? ''} onChange={(event) => moveTo(value.city, event.target.value)}>
            {!area && <option value="">Custom location</option>}
            {areas.map((item) => (
              <option key={item.name}>{item.name}</option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Delivery address" hint="Delivery times are worked out from the area.">
        <Input
          value={value.addressLine}
          required
          minLength={3}
          maxLength={200}
          autoComplete="street-address"
          onChange={(event) => onChange({ ...value, addressLine: event.target.value })}
        />
      </Field>
      <EatingFields value={value} onChange={(eating) => onChange({ ...value, ...eating })} />
      <Field
        label="Usual budget per order"
        hint="You get a heads-up when a cart goes over it. Leave empty for none."
      >
        <Input
          type="number"
          inputMode="numeric"
          min={50}
          max={100000}
          value={value.defaultBudget ?? ''}
          placeholder="No budget"
          onChange={(event) =>
            onChange({ ...value, defaultBudget: event.target.value ? Number(event.target.value) : null })
          }
        />
      </Field>
    </div>
  );
}
