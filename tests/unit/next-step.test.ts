import { describe, expect, it } from 'vitest';
import { nextStep, type PastCall } from '@/server/genie/next-step';

const did = (tool: string, data: Record<string, unknown> = {}): PastCall => ({
  tool,
  outcome: { ok: true, data },
});
const refused = (tool: string): PastCall => ({
  tool,
  outcome: { ok: false, error: { code: 'X', message: 'x' } },
});
const found = did('search_restaurants', { exact_match: true });
const cartOf = (...items: string[]) => did('add_to_cart', { restaurant: {}, items });
const order = { text: 'order a dosa', ordering: true };
const chat = { text: 'the first one', ordering: false };

describe('nextStep', () => {
  it('pushes once from a match to an action, and only when asked to order', () => {
    expect(nextStep([found], order)).toBe('act');
    expect(nextStep([found], chat)).toBe('free');
    expect(nextStep([found, found], order)).toBe('free');
  });

  it.each<[string, PastCall]>([
    ['nothing matched', did('search_restaurants', { exact_match: true, no_results: {} })],
    ['only near matches', did('search_restaurants', { exact_match: false })],
    ['the lookup was refused', refused('get_menu')],
    ['there is no usual order', did('get_usual_orders', { usuals: [] })],
    ['the usual is closed', did('get_usual_orders', { usuals: [{ orderable: false }] })],
  ])('lets the model explain when %s', (_, call) => expect(nextStep([call], order)).toBe('free'));

  it('previews the one dish asked for, whoever asked', () => {
    expect(nextStep([found, cartOf('dosa')], chat)).toBe('preview');
    expect(nextStep([cartOf('dosa'), did('preview_order')], order)).toBe('free');
    expect(nextStep([cartOf('dosa'), did('preview_order'), cartOf('dosa')], order)).toBe('preview');
  });

  it('leaves room for more dishes, but not for stopping without a preview', () => {
    expect(nextStep([found, cartOf('dosa')], { text: 'a dosa and an idli', ordering: true })).toBe('act');
    expect(nextStep([cartOf('dosa')], { text: 'swap it for something mild', ordering: false })).toBe('act');
    expect(nextStep([cartOf('dosa', 'idli')], order)).toBe('act');
  });

  it('is satisfied by a refused add, a refused preview or an emptied cart', () => {
    expect(nextStep([found, refused('add_to_cart')], order)).toBe('free');
    expect(nextStep([cartOf('dosa'), refused('preview_order')], order)).toBe('free');
    expect(nextStep([did('update_cart_item', { restaurant: null, items: [] })], chat)).toBe('free');
  });
});
