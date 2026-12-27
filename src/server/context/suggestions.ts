import { type City, type Cuisine, rupees } from '@/lib/domain';
import { type SearchFilters, search } from '@/server/commerce/catalog';
import { getUsuals } from '@/server/commerce/orders';
import { getShopper } from '@/server/commerce/profile';
import { currentWeather, type Weather } from './weather';

export interface Suggestion {
  /** Sent to Genie as is when tapped. */
  prompt: string;
  detail: string;
}

interface Idea {
  prompt: string;
  filters: SearchFilters;
}

const idea = (prompt: string, filters: SearchFilters): Idea => ({ prompt, filters });
const from = (cuisine: Cuisine, extra: SearchFilters = {}): SearchFilters => ({ cuisine, ...extra });

function ideasForWeather(weather: Weather | null): Idea[] {
  if (weather?.raining) {
    return [
      idea('Something hot and spicy for this rain', { minSpice: 3 }),
      idea('Pav bhaji, it is raining', { query: 'pav bhaji' }),
    ];
  }
  if (weather && weather.temperature >= 32)
    return [idea('Something light, it is hot outside', from('Healthy'))];
  if (weather && weather.temperature <= 16) return [idea('Something warm and rich', from('North Indian'))];
  return [];
}

function ideasForHour(hour: number): Idea[] {
  if (hour >= 5 && hour < 11) {
    return [
      idea('Idli or dosa for breakfast', from('South Indian')),
      idea('A quick breakfast under ₹200', { maxPrice: 200, maxEtaMinutes: 35 }),
    ];
  }
  if (hour >= 11 && hour < 16) {
    return [
      idea('A light lunch', from('Healthy')),
      idea('Biryani for lunch', { query: 'biryani' }),
      idea('Lunch in 30 minutes', { maxEtaMinutes: 30 }),
    ];
  }
  if (hour >= 16 && hour < 19) {
    return [
      idea('Evening chaat', from('Street Food')),
      idea('Something sweet with my chai', from('Desserts')),
    ];
  }
  if (hour >= 19 && hour < 23) {
    return [
      idea('Paneer for dinner', { query: 'paneer' }),
      idea('A spicy dinner under ₹350', { minSpice: 3, maxPrice: 350 }),
    ];
  }
  return [
    idea('A late-night dessert', from('Desserts')),
    idea('Fastest thing you can get me', { maxEtaMinutes: 30, sortBy: 'eta' }),
  ];
}

const FALLBACKS: Idea[] = [
  idea('Something spicy under ₹300', { minSpice: 3, maxPrice: 300 }),
  idea('The best rated dish near me', { sortBy: 'rating' }),
  idea('A filling meal under ₹250', { maxPrice: 250 }),
];

const istHour = (now: Date) =>
  Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(
      now,
    ),
  ) % 24;

const LIMIT = 4;

/** Starters for an empty chat. Each one is searched first, so nobody is offered something they cannot have. */
export async function suggestionsFor(userId: string, now = new Date()) {
  const { shopper, profile } = await getShopper(userId);
  const [weather, [usual]] = await Promise.all([
    currentWeather(shopper.city as City),
    getUsuals(userId, undefined, 1),
  ]);
  const suggestions: Suggestion[] = [];
  const offered = new Set<string>();
  if (usual?.orderable) {
    suggestions.push({
      prompt: `My usual from ${usual.restaurantName}`,
      detail: `${usual.name}, ${rupees(usual.price)}`,
    });
  }
  for (const { prompt, filters } of [
    ...ideasForWeather(weather),
    ...ideasForHour(istHour(now)),
    ...FALLBACKS,
  ]) {
    if (suggestions.length >= LIMIT) break;
    const maxPrice = filters.maxPrice ?? profile.defaultBudget ?? undefined;
    const { restaurants, exactMatch } = await search({ ...filters, maxPrice, limit: 1 }, shopper);
    const best = restaurants[0]?.dishes[0];
    if (!best || !exactMatch || offered.has(best.dish.id)) continue;
    offered.add(best.dish.id);
    suggestions.push({
      prompt,
      detail: `${best.dish.name}, ${rupees(best.dish.price)}, ${best.etaMinutes} min`,
    });
  }
  return { weather, suggestions };
}
