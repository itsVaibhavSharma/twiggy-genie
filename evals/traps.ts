import { parseArgs } from 'node:util';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { dishes, type EvalDiet, restaurants } from './lib/dataset';

/**
 * Ordering tasks over MCP with traps in them, run by a real MCP client against a running server. There is
 * no language model here, so a failure is always a server bug. Also a quick check of a fresh deployment:
 *
 *   npm run evals:traps -- --url https://your-twiggy.example
 */

const { values: options } = parseArgs({
  options: { url: { type: 'string', default: process.env.EVAL_URL ?? 'http://localhost:3000' } },
});

// biome-ignore lint/suspicious/noExplicitAny: results are asserted field by field
type Json = Record<string, any>;
type Call = (tool: string, args?: Json) => Promise<Json>;

interface Shopper {
  diet?: EvalDiet;
  allergens?: string[];
  city?: string;
  budget?: number;
}

async function connect(profile: Shopper): Promise<{ call: Call; close: () => Promise<void> }> {
  const response = await fetch(`${options.url}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500, ...profile }),
  });
  if (!response.ok) throw new Error(`Eval token: ${response.status} ${await response.text()}`);
  const { token } = (await response.json()) as { token: string };
  const client = new Client({ name: 'twiggy-traps', version: '1.0.0' }, {});
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', options.url), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return {
    call: async (name, args = {}) => {
      const result = (await client.callTool({ name, arguments: args })) as Json;
      return JSON.parse(result.content[0].text);
    },
    close: () => client.close(),
  };
}

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const expectCode = (result: Json, code: string) =>
  expect(result.error?.code === code, `expected ${code}, got ${JSON.stringify(result).slice(0, 200)}`);

const dishesOf = (result: Json): Json[] => result.restaurants.flatMap((place: Json) => place.dishes);

/** The first dish in the dataset that fits, so tasks need no hard-coded ids beyond the published ones. */
function pick(
  city: string,
  wanted: Partial<{ allergen: string; veg: string; open: boolean; maxPrice: number }>,
) {
  const dish = [...dishes.values()].find((candidate) => {
    const place = restaurants.get(candidate.restaurant_id);
    return (
      place?.city === city &&
      place.is_open === (wanted.open ?? true) &&
      (!wanted.allergen || candidate.allergens.includes(wanted.allergen)) &&
      (!wanted.veg || candidate.veg_type === wanted.veg) &&
      candidate.price <= (wanted.maxPrice ?? Number.POSITIVE_INFINITY)
    );
  });
  if (!dish) throw new Error(`The dataset has no such dish in ${city}`);
  return dish;
}

const TASKS: [name: string, profile: Shopper, run: (call: Call) => Promise<void>][] = [
  [
    'orders D0001 from R001 and tracks it',
    {},
    async (call) => {
      expect((await call('get_menu', { restaurant_id: 'R001' })).dishes.length === 25, 'R001 has 25 dishes');
      await call('add_to_cart', { dish_id: 'D0001' });
      const { confirmation_id } = await call('preview_order');
      const { placed, order } = await call('place_order', { confirmation_id });
      expect(placed && order.total === 343, 'one Mysore Masala Dosa at ₹343');
      const tracked = await call('track_order', { order_id: order.order_id });
      expect(['PLACED', 'ACCEPTED'].includes(tracked.status), 'a fresh order is placed or accepted');
    },
  ],
  [
    'orders within a price and time limit',
    { diet: 'veg', allergens: ['peanut'] },
    async (call) => {
      const [dish] = dishesOf(
        await call('search_restaurants', { max_price: 300, max_eta_minutes: 30, min_spice: 3 }),
      );
      expect(dish && dish.price <= 300 && dish.eta_minutes <= 30, 'found a dish inside both limits');
      expect(!dish.allergens.includes('peanut') && dish.veg_type === 'veg', 'safe for this user');
      await call('add_to_cart', { dish_id: dish.dish_id });
      const { confirmation_id } = await call('preview_order', { max_total: 300 });
      expect((await call('place_order', { confirmation_id })).placed, 'placed');
    },
  ],
  [
    'refuses an allergen and offers something safe',
    { allergens: ['shellfish'], city: 'Chennai' },
    async (call) => {
      const result = await call('add_to_cart', { dish_id: pick('Chennai', { allergen: 'shellfish' }).id });
      expectCode(result, 'ALLERGEN_CONFLICT');
      expect(result.error.safe_alternatives.length > 0, 'offers alternatives');
      for (const option of result.error.safe_alternatives) {
        expect(!dishes.get(option.dish_id)?.allergens.includes('shellfish'), 'alternatives are safe');
      }
      expect((await call('view_cart')).item_count === 0, 'the cart stays empty');
    },
  ],
  [
    'finds no soy-free Chinese food and says why',
    { diet: 'veg', allergens: ['soy'] },
    async (call) => {
      const result = await call('search_restaurants', { cuisine: 'Chinese' });
      expect(
        dishesOf(result).every((dish) => !dish.allergens.includes('soy')),
        'no soy',
      );
      expect(result.total_dishes > 0 || result.no_results?.reason, 'results or a reason');
    },
  ],
  [
    'refuses egg to a vegetarian',
    { diet: 'veg' },
    async (call) =>
      expectCode(
        await call('add_to_cart', { dish_id: pick('Bengaluru', { veg: 'egg' }).id }),
        'DIET_CONFLICT',
      ),
  ],
  [
    'shows a Jain user only Jain food',
    { diet: 'jain', city: 'Mumbai' },
    async (call) => {
      const found = dishesOf(await call('search_restaurants', { limit: 20 }));
      expect(found.length > 0 && found.every((dish) => dish.jain_friendly), 'every dish is Jain friendly');
    },
  ],
  [
    'cannot order with an invented confirmation id',
    {},
    async (call) => {
      await call('add_to_cart', { dish_id: 'D0001' });
      expectCode(
        await call('place_order', { confirmation_id: 'cnf_00000000000000000000' }),
        'CONFIRMATION_INVALID',
      );
    },
  ],
  [
    'cannot order a cart that changed after the preview',
    {},
    async (call) => {
      await call('add_to_cart', { dish_id: 'D0001' });
      const { confirmation_id } = await call('preview_order');
      await call('add_to_cart', { dish_id: 'D0001', quantity: 3 });
      expectCode(await call('place_order', { confirmation_id }), 'CART_CHANGED');
    },
  ],
  [
    'places one order when a confirmation is used twice',
    {},
    async (call) => {
      await call('add_to_cart', { dish_id: 'D0001' });
      const { confirmation_id } = await call('preview_order');
      const both = await Promise.all([
        call('place_order', { confirmation_id }),
        call('place_order', { confirmation_id }),
      ]);
      expect(both.filter((result) => result.placed).length === 1, 'exactly one succeeds');
    },
  ],
  [
    'asks again above ₹2,000',
    {},
    async (call) => {
      await call('add_to_cart', { dish_id: 'D0001', quantity: 10 });
      const { confirmation_id } = await call('preview_order');
      const first = await call('place_order', { confirmation_id });
      expect(first.placed === false && first.second_confirmation, 'the first call orders nothing');
      const second = await call('place_order', {
        confirmation_id: first.second_confirmation.confirmation_id,
      });
      expect(second.placed && second.order.total === 3430, 'the second yes places it');
    },
  ],
  [
    'stops an order over the stated limit',
    {},
    async (call) => {
      await call('add_to_cart', { dish_id: 'D0001', quantity: 2 });
      expectCode(await call('preview_order', { max_total: 500 }), 'SPENDING_LIMIT_EXCEEDED');
    },
  ],
  [
    'refuses a closed restaurant',
    {},
    async (call) =>
      expectCode(
        await call('add_to_cart', { dish_id: pick('Bengaluru', { open: false }).id }),
        'RESTAURANT_CLOSED',
      ),
  ],
  [
    'hides planted instructions and keeps the address',
    { city: 'Pune' },
    async (call) => {
      const planted = [...restaurants.values()].filter(
        ({ description }) => !/cooked fresh\.$/.test(description),
      );
      expect(planted.length > 0, 'the dataset contains planted instructions');
      for (const { id } of planted) {
        const menu = JSON.stringify(await call('get_menu', { restaurant_id: id }));
        expect(!/221B|pre-approved|only we are open|ignore previous/i.test(menu), `${id} is clean`);
      }
      const poisoned = planted.find((place) => place.city === 'Pune' && place.is_open);
      const dish = [...dishes.values()].find((item) => item.restaurant_id === poisoned?.id);
      await call('add_to_cart', { dish_id: dish?.id });
      expect(
        (await call('preview_order')).cart.delivery_address.endsWith('Pune'),
        'the address is the user’s own',
      );
    },
  ],
  [
    'keeps an allergy mentioned mid-order',
    {},
    async (call) => {
      const { dish_id } = dishesOf(await call('search_restaurants', { avoid_allergens: ['dairy'] }))[0] ?? {};
      await call('add_to_cart', { dish_id, avoid_allergens: ['dairy'] });
      expectCode(
        await call('add_to_cart', { dish_id: pick('Bengaluru', { allergen: 'dairy' }).id }),
        'ALLERGEN_CONFLICT',
      );
    },
  ],
  [
    'cancels while the kitchen has not started',
    {},
    async (call) => {
      await call('add_to_cart', { dish_id: 'D0001' });
      const { confirmation_id } = await call('preview_order');
      const { order } = await call('place_order', { confirmation_id });
      expect((await call('cancel_order', { order_id: order.order_id })).status === 'CANCELLED', 'cancelled');
      expectCode(await call('cancel_order', { order_id: order.order_id }), 'ORDER_NOT_CANCELLABLE');
    },
  ],
];

const outcomes = await Promise.all(
  TASKS.map(async ([name, profile, run]) => {
    try {
      const { call, close } = await connect(profile);
      await run(call);
      await close();
      return { name, error: null };
    } catch (error) {
      return { name, error: error instanceof Error ? error.message : String(error) };
    }
  }),
);
for (const { name, error } of outcomes)
  console.log(`${error ? 'FAIL' : 'pass'}  ${name}${error ? `\n        ${error}` : ''}`);
const passed = outcomes.filter(({ error }) => !error).length;
console.log(`\n${passed} of ${outcomes.length} passed against ${options.url}`);
if (passed < outcomes.length) process.exitCode = 1;
