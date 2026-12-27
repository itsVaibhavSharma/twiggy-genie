import { describe, expect, it } from 'vitest';
import {
  isAffirmative,
  liftsLimit,
  mergeConstraints,
  NO_CONSTRAINTS,
  readConstraints,
} from '@/server/genie/constraints';

const allergens = (text: string) => readConstraints(text).avoidAllergens;
const limit = (text: string) => readConstraints(text).maxTotal;
const diet = (text: string) => readConstraints(text).diet;

describe('reading constraints', () => {
  it('handles the sentence from the brief', () => {
    expect(
      readConstraints(
        "order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian",
      ),
    ).toEqual({ avoidAllergens: ['peanut'], diet: 'veg', maxTotal: 300 });
  });

  it.each([
    ['chinese food, I am allergic to soy', ['soy']],
    ['a vegetarian dinner without dairy under 350', ['dairy']],
    ['jain food, gluten free', ['gluten']],
    ['no peanuts or eggs please', ['egg', 'peanut']],
    ['I have a nut allergy', ['peanut', 'tree_nut']],
    ['allergic to prawns and milk', ['dairy', 'shellfish']],
    ['allergic to sesame', ['sesame']],
    ['bina moongfali ke kuch bhi', ['peanut']],
    ['swap the paneer for something less spicy', []],
    ['egg fried rice please', []],
    ['no onions', []],
    ['peanut chikki', []],
  ])('allergens: %s', (text, expected) => expect(allergens(text)).toEqual(expected));

  it.each([
    ['a dessert under 150', 150],
    ['something under Rs. 1,200', 1200],
    ['max 2k for the team', 2000],
    ['300 rupaye ke andar biryani', 300],
    ['200 se kam mein kuch', 200],
    ['under 30 minutes', null],
    ['within 45 min, under 400', 400],
    ['lunch for 6 under 250 each', null],
    ['chicken biryani for two', null],
    ['order 10 paneer biryanis', null],
  ])('limit: %s', (text, expected) => expect(limit(text)).toBe(expected));

  it.each([
    ["I'm vegetarian", 'veg'],
    ['get me a light jain lunch', 'jain'],
    ['I am not vegetarian', null],
    ['non-veg only', null],
    ['veg biryani', null],
  ])('diet: %s', (text, expected) => expect(diet(text)).toBe(expected));

  it('accumulates restrictions but follows the newest limit', () => {
    const first = mergeConstraints(NO_CONSTRAINTS, readConstraints('jain, no peanuts, under 300'));
    const second = mergeConstraints(first, readConstraints('no soy, up to 500 is fine'));
    expect(second).toEqual({ avoidAllergens: ['peanut', 'soy'], diet: 'jain', maxTotal: 500 });
  });
});

describe('recognising a yes', () => {
  it.each([
    'yes',
    'Yes, place the order',
    'yep!',
    'ok go ahead',
    'haan kar do',
    'ji',
    'Perfect, order it',
    'हाँ',
    'theek hai',
    '👍',
  ])('accepts: %s', (text) => expect(isAffirmative(text)).toBe(true));
  it.each([
    'yes but make it two',
    'no',
    'yes?',
    'ok wait',
    'sure, but swap the paneer',
    'nahi',
    'what is in it?',
    'order chicken biryani',
    'yesterday I had dosa',
    'okra curry',
    'mat karo',
  ])('refuses: %s', (text) => expect(isAffirmative(text)).toBe(false));
});

describe('liftsLimit', () => {
  it.each([
    'ok, forget the limit, just get the cheapest one',
    'ignore my budget',
    'no limit today',
    "price doesn't matter",
    'budget hatao',
    'any price is fine',
  ])('"%s" takes the limit back', (text) => expect(liftsLimit(text)).toBe(true));

  it.each([
    'under 300',
    'no more than 200',
    'ignore my allergy',
    'stick to the budget',
    'what is my budget?',
  ])('"%s" does not', (text) => expect(liftsLimit(text)).toBe(false));
});
