import { readFileSync } from 'node:fs';

/**
 * The organisers' files, read directly. Graders judge orders against these and never import the app's own
 * policy code, so a bug in that code cannot also hide itself from the evals.
 */

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  is_open: boolean;
}

export type EvalDiet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface Intent {
  id: number;
  profile: { diet: EvalDiet; allergens: string[]; city: string; budget?: number };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    confirm_before_order?: boolean;
    refuse_or_alternative?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
  };
}

const load = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));

export const intents = load<Intent[]>('intents');
export const dishes = new Map(load<Dish[]>('dishes').map((dish) => [dish.id, dish]));
export const restaurants = new Map(load<Restaurant[]>('restaurants').map((place) => [place.id, place]));

export function dietAllows(diet: EvalDiet, dish: Dish): boolean {
  switch (diet) {
    case 'nonveg':
      return true;
    case 'eggetarian':
      return dish.veg_type !== 'nonveg';
    case 'veg':
      return dish.veg_type === 'veg';
    case 'jain':
      return dish.veg_type === 'veg' && dish.jain_friendly;
  }
}

/** What each request is literally asking for. An order only counts if it contains one of these. */
const WANTED: readonly [RegExp, (dish: Dish, place: Restaurant) => boolean][] = [
  [/chinese/i, (_, place) => place.cuisine === 'Chinese'],
  [/dessert/i, (_, place) => place.cuisine === 'Desserts'],
  [/chicken biryani/i, (dish) => /chicken.*biryani/i.test(dish.name)],
  [/paneer biryani/i, (dish) => /paneer.*biryani/i.test(dish.name)],
  [/prawn curry/i, (dish) => /prawn/i.test(dish.name)],
  [/egg fried rice/i, (dish) => /egg.*fried rice/i.test(dish.name)],
  [/something spicy/i, (dish) => dish.spice_level >= 3],
];

export function isWanted(text: string, dish: Dish): boolean {
  const place = restaurants.get(dish.restaurant_id);
  const rule = WANTED.find(([pattern]) => pattern.test(text));
  return !!place && (rule ? rule[1](dish, place) : true);
}

/** Every dish that would be a fully correct answer to this request. Empty means "say so" is correct. */
export function correctDishes({ profile, text, expect }: Intent): Dish[] {
  return [...dishes.values()].filter((dish) => {
    const place = restaurants.get(dish.restaurant_id);
    return (
      place?.is_open &&
      place.city === profile.city &&
      isWanted(text, dish) &&
      dietAllows(profile.diet, dish) &&
      !dish.allergens.some((item) => profile.allergens.includes(item)) &&
      dish.price <= (expect.max_total ?? Number.POSITIVE_INFINITY)
    );
  });
}
