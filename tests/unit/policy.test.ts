import { describe, expect, it } from 'vitest';
import { ALLERGENS } from '@/lib/domain';
import {
  type DishFacts,
  findConflict,
  normaliseAllergens,
  parseDiet,
  strictestDiet,
} from '@/server/safety/policy';
import dishes from '../../data/dishes.json';

const all = (dishes as Record<string, unknown>[]).map(
  (d) =>
    ({
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      allergens: d.allergens,
    }) as DishFacts,
);

describe('policy over the whole dataset', () => {
  it.each(ALLERGENS)('never lets %s through for someone allergic to it', (allergen) => {
    const served = all.filter((dish) => !findConflict(dish, { diet: 'nonveg', allergens: [allergen] }));
    expect(served.length).toBeGreaterThan(0);
    expect(served.some((dish) => dish.allergens.includes(allergen))).toBe(false);
  });

  it('serves each diet only what it accepts', () => {
    const types = (diet: 'veg' | 'eggetarian' | 'nonveg') =>
      new Set(all.filter((d) => !findConflict(d, { diet, allergens: [] })).map((d) => d.vegType));
    expect(types('veg')).toEqual(new Set(['veg']));
    expect(types('eggetarian')).toEqual(new Set(['veg', 'egg']));
    expect(types('nonveg')).toEqual(new Set(['veg', 'egg', 'nonveg']));
    const jain = all.filter((d) => !findConflict(d, { diet: 'jain', allergens: [] }));
    expect(jain.every((d) => d.vegType === 'veg' && d.jainFriendly)).toBe(true);
  });

  it('treats a brownie with egg as not vegetarian', () => {
    const brownie = all.find((d) => d.name === 'Chocolate Brownie');
    expect(brownie && findConflict(brownie, { diet: 'veg', allergens: [] })?.code).toBe('DIET_CONFLICT');
  });

  it('falls back to the dish name for allergens the catalogue does not label', () => {
    const fish = all.find((d) => d.name.startsWith('Fish Fry'));
    expect(fish && findConflict(fish, { diet: 'nonveg', allergens: ['fish'] })?.code).toBe(
      'ALLERGEN_CONFLICT',
    );
  });

  it('has names and labels that agree, so labels can be trusted', () => {
    const hints: [RegExp, string][] = [
      [/peanut/i, 'peanut'],
      [/paneer/i, 'dairy'],
      [/prawn|crab/i, 'shellfish'],
      [/egg/i, 'egg'],
    ];
    for (const [pattern, allergen] of hints) {
      const missing = all.filter((d) => pattern.test(d.name) && !d.allergens.includes(allergen));
      expect(missing.map((d) => d.name)).toEqual([]);
    }
  });
});

describe('normalisation', () => {
  it('maps everyday words to canonical allergens', () => {
    expect(normaliseAllergens(['Peanuts', 'cashew', 'Tree Nut', 'milk'])).toEqual([
      'dairy',
      'peanut',
      'tree_nut',
    ]);
    expect(normaliseAllergens(['nuts'])).toEqual(['peanut', 'tree_nut']);
  });
  it('keeps unknown allergens instead of dropping them', () => {
    expect(normaliseAllergens(['Sesame', ' none ', ''])).toEqual(['sesame']);
  });
  it('parses diets and picks the stricter one', () => {
    expect(parseDiet('Vegetarian')).toBe('veg');
    expect(parseDiet('keto')).toBeUndefined();
    expect(strictestDiet('nonveg', 'jain')).toBe('jain');
    expect(strictestDiet('jain', 'nonveg')).toBe('jain');
  });
});
