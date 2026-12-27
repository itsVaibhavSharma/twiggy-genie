import { asc, eq } from 'drizzle-orm';
import type { Cuisine } from '@/lib/domain';
import { AppError } from '@/server/core/errors';
import { db, type Executor } from '@/server/db/client';
import { dishes, restaurants } from '@/server/db/schema';
import { type Eater, findConflict } from '@/server/safety/policy';
import { type Point, travelMinutes } from './geo';
import { matchScore, queryTerms, words } from './text-match';

export type RestaurantRow = Omit<typeof restaurants.$inferSelect, 'descriptionRaw'>;
export type DishRow = typeof dishes.$inferSelect;

/** Everything about a person that shapes what they can see. Built from the profile plus the cart. */
export interface Shopper extends Eater {
  city: string;
  location: Point;
}

const restaurantColumns = {
  id: restaurants.id,
  name: restaurants.name,
  city: restaurants.city,
  cuisine: restaurants.cuisine,
  description: restaurants.description,
  descriptionFlagged: restaurants.descriptionFlagged,
  lat: restaurants.lat,
  lng: restaurants.lng,
  rating: restaurants.rating,
  openHours: restaurants.openHours,
  isOpen: restaurants.isOpen,
  priceBand: restaurants.priceBand,
};

export async function getRestaurant(id: string, executor: Executor = db()): Promise<RestaurantRow> {
  const [row] = await executor.select(restaurantColumns).from(restaurants).where(eq(restaurants.id, id));
  if (!row) throw new AppError('RESTAURANT_NOT_FOUND', `There is no restaurant with id ${id}.`);
  return row;
}

export async function getDish(id: string, executor: Executor = db()) {
  const [row] = await executor
    .select({ dish: dishes, restaurant: restaurantColumns })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(dishes.id, id));
  if (!row) throw new AppError('DISH_NOT_FOUND', `There is no dish with id ${id}.`);
  return row;
}

export async function getMenu(restaurantId: string) {
  const restaurant = await getRestaurant(restaurantId);
  const menu = await db()
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId))
    .orderBy(asc(dishes.id));
  return { restaurant, dishes: menu };
}

export interface SearchFilters {
  query?: string;
  cuisine?: Cuisine;
  vegOnly?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  includeClosed?: boolean;
  sortBy?: 'relevance' | 'price' | 'rating' | 'eta';
  limit?: number;
  dishesPerRestaurant?: number;
}

export interface Candidate {
  dish: DishRow;
  restaurant: RestaurantRow;
  etaMinutes: number;
  score: number;
}

export interface RestaurantHit {
  restaurant: RestaurantRow;
  travelMinutes: number;
  dishes: Candidate[];
}

/** Why otherwise-matching dishes were left out. One dish can be counted under several reasons. */
export type Exclusions = Partial<
  Record<'allergens' | 'diet' | 'closed' | 'price' | 'eta' | 'spice' | 'rating', number>
>;

export interface SearchResult {
  restaurants: RestaurantHit[];
  totalDishes: number;
  /** False when nothing carried every word of the query and near matches are shown instead. */
  exactMatch: boolean;
  /** How many dishes matched the words and cuisine before any other filter. */
  textMatches: number;
  exclusions: Exclusions;
  /** What was asked for, safe and open, and only too expensive or only too slow. The nearest of its kind. */
  nearestMiss: { by: 'price' | 'eta'; dish: Candidate } | null;
  /** Safe dishes that miss some of the request. Only filled when there were no results. */
  alternatives: Candidate[];
}

/** Below this share of matched words, a "near match" is noise. */
const MIN_COVERAGE = 0.5;

async function cityCandidates(shopper: Shopper, executor: Executor = db()): Promise<Candidate[]> {
  const rows = await executor
    .select({ dish: dishes, restaurant: restaurantColumns })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(restaurants.city, shopper.city));
  const travel = new Map<string, number>();
  return rows.map(({ dish, restaurant }) => {
    let minutes = travel.get(restaurant.id);
    if (minutes === undefined) {
      minutes = travelMinutes(restaurant, shopper.location);
      travel.set(restaurant.id, minutes);
    }
    return { dish, restaurant, etaMinutes: dish.prepMinutes + minutes, score: 0 };
  });
}

function failingFilters(
  candidate: Candidate,
  filters: SearchFilters,
  shopper: Shopper,
): (keyof Exclusions)[] {
  const { dish, restaurant, etaMinutes } = candidate;
  const failed: (keyof Exclusions)[] = [];
  const conflict = findConflict(dish, shopper);
  if (conflict?.code === 'ALLERGEN_CONFLICT') failed.push('allergens');
  if (conflict?.code === 'DIET_CONFLICT' || (filters.vegOnly && dish.vegType !== 'veg')) failed.push('diet');
  if (!restaurant.isOpen && !filters.includeClosed) failed.push('closed');
  if (filters.maxPrice !== undefined && dish.price > filters.maxPrice) failed.push('price');
  if (filters.maxEtaMinutes !== undefined && etaMinutes > filters.maxEtaMinutes) failed.push('eta');
  if (filters.minSpice !== undefined && dish.spiceLevel < filters.minSpice) failed.push('spice');
  else if (filters.maxSpice !== undefined && dish.spiceLevel > filters.maxSpice) failed.push('spice');
  if (filters.minRating !== undefined && restaurant.rating < filters.minRating) failed.push('rating');
  return failed;
}

/** Quality of a dish when the words match equally well: mostly how good it is, partly how soon it comes. */
function appeal({ dish, restaurant, etaMinutes }: Candidate): number {
  return dish.rating * 0.6 + restaurant.rating * 0.4 - etaMinutes / 60;
}

const COMPARATORS: Record<NonNullable<SearchFilters['sortBy']>, (a: Candidate, b: Candidate) => number> = {
  relevance: (a, b) => b.score - a.score || appeal(b) - appeal(a),
  price: (a, b) => a.dish.price - b.dish.price || appeal(b) - appeal(a),
  rating: (a, b) => b.dish.rating - a.dish.rating || appeal(b) - appeal(a),
  eta: (a, b) => a.etaMinutes - b.etaMinutes || appeal(b) - appeal(a),
};

function matchText(pool: Candidate[], query: string | undefined): { matched: Candidate[]; exact: boolean } {
  const terms = query ? queryTerms(query) : [];
  if (terms.length === 0) return { matched: pool, exact: true };
  const scored = pool.map((candidate) => {
    const { coverage, score } = matchScore(terms, {
      dish: words(candidate.dish.name),
      cuisine: words(candidate.restaurant.cuisine),
      restaurant: words(candidate.restaurant.name),
    });
    return { candidate: { ...candidate, score }, coverage };
  });
  const best = Math.max(...scored.map(({ coverage }) => coverage), 0);
  if (best < MIN_COVERAGE) return { matched: [], exact: false };
  return {
    matched: scored.filter(({ coverage }) => coverage === best).map(({ candidate }) => candidate),
    exact: best === 1,
  };
}

/** Closest safe dishes to `wanted`: same cuisine first, then similar heat, then quality. */
function closestTo(wanted: Candidate[], pool: Candidate[], limit: number): Candidate[] {
  const cuisines = new Set(wanted.map(({ restaurant }) => restaurant.cuisine));
  const heat = wanted.reduce((sum, { dish }) => sum + dish.spiceLevel, 0) / (wanted.length || 1);
  const distance = (candidate: Candidate) =>
    (cuisines.size > 0 && !cuisines.has(candidate.restaurant.cuisine) ? 3 : 0) +
    (wanted.length > 0 ? Math.abs(candidate.dish.spiceLevel - heat) * 0.5 : 0) -
    appeal(candidate) * 0.5;
  return differentDishes(pool.toSorted((a, b) => distance(a) - distance(b))).slice(0, limit);
}

/** Keeps the first of every dish, so a short list is not four sizes of the same thing. */
function differentDishes(candidates: Candidate[]): Candidate[] {
  const seen = new Set<string>();
  return candidates.filter(({ dish }) => {
    const base = baseName(dish.name);
    if (seen.has(base)) return false;
    seen.add(base);
    return true;
  });
}

/** "Masala Dosa (Large)" and "Masala Dosa" are the same idea for the purpose of variety. */
export function baseName(name: string): string {
  return name.replace(/\s*\((Combo|Large|Regular|Special)\)$/, '');
}

export async function search(filters: SearchFilters, shopper: Shopper): Promise<SearchResult> {
  const all = await cityCandidates(shopper);
  const inCuisine = filters.cuisine ? all.filter((c) => c.restaurant.cuisine === filters.cuisine) : all;
  const { matched, exact } = matchText(inCuisine, filters.query);

  const exclusions: Exclusions = {};
  const eligible: Candidate[] = [];
  const misses: Record<'price' | 'eta', Candidate[]> = { price: [], eta: [] };
  for (const candidate of matched) {
    const failed = failingFilters(candidate, filters, shopper);
    if (failed.length === 0) eligible.push(candidate);
    const [only] = failed;
    if (failed.length === 1 && (only === 'price' || only === 'eta')) misses[only].push(candidate);
    for (const reason of failed) exclusions[reason] = (exclusions[reason] ?? 0) + 1;
  }
  eligible.sort(COMPARATORS[filters.sortBy ?? 'relevance']);

  const grouped = new Map<string, Candidate[]>();
  for (const candidate of eligible) {
    const group = grouped.get(candidate.restaurant.id);
    if (group) group.push(candidate);
    else grouped.set(candidate.restaurant.id, [candidate]);
  }
  const hits = [...grouped.values()].slice(0, filters.limit ?? 5).map(
    (group): RestaurantHit => ({
      // biome-ignore lint/style/noNonNullAssertion: a group is created with its first member
      restaurant: group[0]!.restaurant,
      // biome-ignore lint/style/noNonNullAssertion: same
      travelMinutes: group[0]!.etaMinutes - group[0]!.dish.prepMinutes,
      dishes: group.slice(0, filters.dishesPerRestaurant ?? 3),
    }),
  );

  return {
    restaurants: hits,
    totalDishes: eligible.length,
    exactMatch: exact,
    textMatches: matched.length,
    exclusions,
    nearestMiss: eligible.length > 0 ? null : nearestMiss(misses),
    alternatives: eligible.length > 0 ? [] : alternativesFor(matched, all, filters, shopper),
  };
}

function nearestMiss(misses: Record<'price' | 'eta', Candidate[]>): SearchResult['nearestMiss'] {
  for (const by of ['price', 'eta'] as const) {
    const dish = misses[by].toSorted(COMPARATORS[by])[0];
    if (dish) return { by, dish };
  }
  return null;
}

const ALTERNATIVES = 4;

/** Gives up on words, then speed, then price. Never on allergens, diet or opening hours. */
function alternativesFor(
  wanted: Candidate[],
  all: Candidate[],
  filters: SearchFilters,
  shopper: Shopper,
): Candidate[] {
  const { vegOnly, maxPrice, maxEtaMinutes } = filters;
  const passing = (relaxed: SearchFilters) =>
    all.filter((candidate) => failingFilters(candidate, relaxed, shopper).length === 0);
  for (const relaxed of [
    { vegOnly, maxPrice, maxEtaMinutes },
    { vegOnly, maxPrice },
  ]) {
    const pool = passing(relaxed);
    if (pool.length > 0) return closestTo(wanted, pool, ALTERNATIVES);
  }
  // Nothing safe fits the money, so the least over it matters more than the most alike.
  return differentDishes(passing({ vegOnly }).toSorted(COMPARATORS.price)).slice(0, ALTERNATIVES);
}

/** What to offer when a specific dish was refused. */
export async function safeAlternatives(
  refused: { dish: DishRow; restaurant: RestaurantRow },
  shopper: Shopper,
  executor: Executor = db(),
): Promise<Candidate[]> {
  const pool = (await cityCandidates(shopper, executor)).filter(
    (candidate) => failingFilters(candidate, {}, shopper).length === 0,
  );
  return closestTo([{ ...refused, etaMinutes: 0, score: 0 }], pool, 3);
}
