import { ALLERGENS, type Allergen, allergenLabel, DIET_LABELS, type Diet, type VegType } from '@/lib/domain';
import { AppError } from '@/server/core/errors';

/**
 * The single place that decides whether a person may be served a dish. Search, add-to-cart, preview and
 * place-order all call it, so no path through the system (and no model output) can skip it.
 */

export interface Eater {
  diet: Diet;
  allergens: readonly string[];
}

export interface DishFacts {
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly string[];
}

export type Conflict =
  { code: 'ALLERGEN_CONFLICT'; allergens: string[] } | { code: 'DIET_CONFLICT'; diet: Diet };

/** From least to most restrictive. Each diet accepts a subset of what the one before it accepts. */
const STRICTNESS: readonly Diet[] = ['nonveg', 'eggetarian', 'veg', 'jain'];

export function strictestDiet(a: Diet, b: Diet | null | undefined): Diet {
  return b && STRICTNESS.indexOf(b) > STRICTNESS.indexOf(a) ? b : a;
}

function dietAllows(diet: Diet, dish: DishFacts): boolean {
  switch (diet) {
    case 'nonveg':
      return true;
    case 'eggetarian':
      return dish.vegType !== 'nonveg';
    case 'veg':
      return dish.vegType === 'veg';
    case 'jain':
      return dish.vegType === 'veg' && dish.jainFriendly;
  }
}

function isKnownAllergen(value: string): value is Allergen {
  return (ALLERGENS as readonly string[]).includes(value);
}

/**
 * The catalogue labels seven allergens. For anything else (say, fish) there is no label to trust, so the
 * dish name is the only evidence: a match blocks, and `unverifiableAllergens` makes the gap visible.
 */
function triggers(allergen: string, dish: DishFacts): boolean {
  if (dish.allergens.includes(allergen)) return true;
  if (isKnownAllergen(allergen)) return false;
  return dish.name.toLowerCase().includes(allergen.replaceAll('_', ' '));
}

export function unverifiableAllergens(eater: Eater): string[] {
  return eater.allergens.filter((allergen) => !isKnownAllergen(allergen));
}

/** Allergens are checked first: they can hurt someone, a diet mismatch cannot. */
export function findConflict(dish: DishFacts, eater: Eater): Conflict | null {
  const hits = eater.allergens.filter((allergen) => triggers(allergen, dish));
  if (hits.length > 0) return { code: 'ALLERGEN_CONFLICT', allergens: hits };
  if (!dietAllows(eater.diet, dish)) return { code: 'DIET_CONFLICT', diet: eater.diet };
  return null;
}

export function describeConflict(dishName: string, conflict: Conflict, who = 'your'): string {
  return conflict.code === 'ALLERGEN_CONFLICT'
    ? `${dishName} contains ${conflict.allergens.map((a) => allergenLabel(a).toLowerCase()).join(' and ')}, which is on ${who} allergy list.`
    : `${dishName} does not fit ${who} ${DIET_LABELS[conflict.diet]} diet.`;
}

export function conflictError(dish: DishFacts, conflict: Conflict, details: Record<string, unknown> = {}) {
  return new AppError(
    conflict.code,
    `${describeConflict(dish.name, conflict)} It was not added, and this cannot be overridden.`,
    details,
  );
}

const ALLERGEN_SYNONYMS: Record<Allergen, readonly string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts', 'moongfali', 'mungfali', 'moongphali'],
  tree_nut: [
    'tree_nut',
    'tree nut',
    'tree nuts',
    'treenut',
    'treenuts',
    'cashew',
    'cashews',
    'kaju',
    'almond',
    'almonds',
    'badam',
    'pistachio',
    'pistachios',
    'pista',
    'walnut',
    'walnuts',
    'akhrot',
  ],
  dairy: ['dairy', 'milk', 'lactose', 'doodh', 'dudh', 'cheese', 'paneer', 'butter', 'ghee', 'curd', 'dahi'],
  gluten: ['gluten', 'wheat', 'maida', 'gehu'],
  soy: ['soy', 'soya', 'soybean', 'soybeans'],
  egg: ['egg', 'eggs', 'anda', 'ande'],
  shellfish: [
    'shellfish',
    'shell fish',
    'prawn',
    'prawns',
    'shrimp',
    'shrimps',
    'jhinga',
    'crab',
    'crabs',
    'lobster',
  ],
};

const SYNONYM_TO_ALLERGENS = new Map<string, Allergen[]>([
  ...ALLERGENS.flatMap((allergen) =>
    ALLERGEN_SYNONYMS[allergen].map((word): [string, Allergen[]] => [word, [allergen]]),
  ),
  // "Nuts" is ambiguous, so it takes the safe reading.
  ['nut', ['peanut', 'tree_nut']],
  ['nuts', ['peanut', 'tree_nut']],
]);

/** Every word that names an allergen, longest first so "tree nut" wins over "nut". */
export const ALLERGEN_WORDS = [...SYNONYM_TO_ALLERGENS.keys()].sort((a, b) => b.length - a.length);

/** Maps free text to canonical allergens. Unknown values are kept, not dropped: silence would be unsafe. */
export function normaliseAllergens(values: readonly string[]): string[] {
  const result = new Set<string>();
  for (const value of values) {
    const word = value.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!word || word === 'none') continue;
    const known = SYNONYM_TO_ALLERGENS.get(word) ?? SYNONYM_TO_ALLERGENS.get(word.replaceAll('-', ' '));
    for (const allergen of known ?? [word.replaceAll(/[\s-]/g, '_')]) result.add(allergen);
  }
  return [...result].sort();
}

const DIET_SYNONYMS: Record<string, Diet> = {
  vegetarian: 'veg',
  veggie: 'veg',
  'pure veg': 'veg',
  egg: 'eggetarian',
  'non-veg': 'nonveg',
  'non veg': 'nonveg',
  nonvegetarian: 'nonveg',
  'non-vegetarian': 'nonveg',
};

export function parseDiet(value: string): Diet | undefined {
  const key = value.trim().toLowerCase();
  return STRICTNESS.find((diet) => diet === key) ?? DIET_SYNONYMS[key];
}
