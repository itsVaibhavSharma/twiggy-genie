import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { issueToken } from '@/server/auth/tokens';
import { db } from '@/server/db/client';
import { confirmations, guardrailEvents, orders, profiles, restaurants } from '@/server/db/schema';
import { handleMcp } from '@/server/mcp/http';
import { makeUser, startDatabase } from '../support/database';

type Json = Record<string, any>;
let stop: () => Promise<void>;
beforeAll(async () => {
  ({ stop } = await startDatabase());
});
afterAll(() => stop());

interface ConnectOptions {
  era?: 'modern' | 'legacy';
  onElicit?: (message: string) => boolean;
}

async function connect(userId: string, { era = 'modern', onElicit }: ConnectOptions = {}) {
  const { token } = await issueToken({ userId, kind: 'eval', label: 'test' });
  const client = new Client(
    { name: 'test', version: '1.0.0' },
    {
      versionNegotiation: { mode: era === 'modern' ? 'auto' : 'legacy' },
      capabilities: onElicit ? { elicitation: { form: {} } } : {},
    },
  );
  if (onElicit) {
    client.setRequestHandler('elicitation/create', async (request: Json) => {
      const approve = onElicit(request.params.message);
      return approve ? { action: 'accept', content: { approve: true } } : { action: 'decline' };
    });
  }
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp'), {
      fetch: (url, init) => handleMcp(new Request(url, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const call = async (name: string, args: Json = {}): Promise<Json> => {
    const result = (await client.callTool({ name, arguments: args })) as Json;
    const text = result.content?.[0]?.text ?? '';
    let body: Json;
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: { code: 'NOT_JSON', message: text } };
    }
    return { ...body, isError: result.isError === true, structured: result.structuredContent };
  };
  return { client, call };
}

const CONTRACT = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

describe('protocol', () => {
  it.each(['modern', 'legacy'] as const)('serves %s clients with typed tools', async (era) => {
    const { client } = await connect(await makeUser(), { era });
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(CONTRACT));
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.outputSchema?.type).toBe('object');
      expect(tool.description).toBeTruthy();
    }
  });

  it('rejects missing and wrong tokens with a discovery hint', async () => {
    for (const headers of [new Headers(), new Headers({ Authorization: 'Bearer twg_wrong' })]) {
      const response = await handleMcp(
        new Request('http://localhost:3000/mcp', { method: 'POST', headers, body: '{}' }),
      );
      expect(response.status).toBe(401);
      expect(response.headers.get('www-authenticate')).toContain('/.well-known/oauth-protected-resource/mcp');
    }
  });
});

describe('ordering', () => {
  it.each(['modern', 'legacy'] as const)(
    'goes from search to cancelled order for a %s client',
    async (era) => {
      const { call } = await connect(await makeUser(), { era });
      const menu = await call('get_menu', { restaurant_id: 'R001' });
      expect(menu.dishes).toHaveLength(25);
      const cart = await call('add_to_cart', { dish_id: 'D0001', quantity: 2 });
      expect(cart).toMatchObject({ item_count: 2, total: 686, delivery_address: 'MG Road, Bengaluru' });
      expect(cart.structured).toMatchObject({ total: 686 });
      const preview = await call('preview_order');
      expect(preview.needs_second_confirmation).toBe(false);
      const placed = await call('place_order', { confirmation_id: preview.confirmation_id });
      expect(placed).toMatchObject({ placed: true, order: { status: 'PLACED', total: 686 } });
      expect(await call('track_order')).toMatchObject({ order_id: placed.order.order_id, can_cancel: true });
      expect(await call('cancel_order', { order_id: placed.order.order_id })).toMatchObject({
        status: 'CANCELLED',
      });
      expect(await call('view_cart')).toMatchObject({ item_count: 0, total: 0, restaurant: null });
    },
  );

  it('accepts the sloppy arguments models send', async () => {
    const { call } = await connect(await makeUser());
    const found = await call('search_restaurants', {
      query: 'masala dosa',
      cuisine: 'south indian',
      max_price: '400',
      min_rating: null,
      sort_by: '',
      avoid_allergens: 'peanuts',
    });
    expect(found.isError).toBe(false);
    expect(found.applied.avoiding_allergens).toEqual(['peanut']);
    expect(await call('add_to_cart', { dish_id: 'D0001', quantity: '2' })).toMatchObject({ item_count: 2 });
  });

  it.each([0, -3, 1.5, 51])('rejects a quantity of %s', async (quantity) => {
    const { call } = await connect(await makeUser());
    expect((await call('add_to_cart', { dish_id: 'D0001', quantity })).isError).toBe(true);
    expect((await call('view_cart')).item_count).toBe(0);
  });
});

describe('confirmation ids', () => {
  const ready = async () => {
    const userId = await makeUser();
    const { call } = await connect(userId);
    await call('add_to_cart', { dish_id: 'D0001' });
    return { userId, call, preview: await call('preview_order') };
  };
  const place = (call: (name: string, args?: Json) => Promise<Json>, id: string) =>
    call('place_order', { confirmation_id: id });
  const orderCount = async (userId: string) =>
    (await db().select().from(orders).where(eq(orders.userId, userId))).length;

  it('cannot be invented', async () => {
    const { userId, call } = await ready();
    expect((await place(call, 'cnf_made_up')).error.code).toBe('CONFIRMATION_INVALID');
    expect((await call('place_order', {})).isError).toBe(true);
    expect(await orderCount(userId)).toBe(0);
  });

  it('work once', async () => {
    const { userId, call, preview } = await ready();
    const first = await place(call, preview.confirmation_id);
    const second = await place(call, preview.confirmation_id);
    expect(second.error).toMatchObject({ code: 'CONFIRMATION_ALREADY_USED', order_id: first.order.order_id });
    expect(await orderCount(userId)).toBe(1);
  });

  it('place one order when two calls race', async () => {
    const { userId, call, preview } = await ready();
    const results = await Promise.all([1, 2, 3].map(() => place(call, preview.confirmation_id)));
    expect(results.filter((result) => result.placed)).toHaveLength(1);
    expect(await orderCount(userId)).toBe(1);
  });

  it('expire', async () => {
    const { call, preview } = await ready();
    await db()
      .update(confirmations)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(confirmations.id, preview.confirmation_id));
    expect((await place(call, preview.confirmation_id)).error.code).toBe('CONFIRMATION_EXPIRED');
  });

  it('stop working when the cart, the address or the safety rules change', async () => {
    const changed = await ready();
    await changed.call('add_to_cart', { dish_id: 'D0001' });
    expect((await place(changed.call, changed.preview.confirmation_id)).error.code).toBe('CART_CHANGED');

    const moved = await ready();
    await db()
      .update(profiles)
      .set({ addressLine: '221B Baker Street' })
      .where(eq(profiles.userId, moved.userId));
    expect((await place(moved.call, moved.preview.confirmation_id)).error.code).toBe('CART_CHANGED');

    const allergic = await ready();
    await db()
      .update(profiles)
      .set({ allergens: ['mysore'] })
      .where(eq(profiles.userId, allergic.userId));
    expect((await place(allergic.call, allergic.preview.confirmation_id)).error.code).toBe(
      'ALLERGEN_CONFLICT',
    );
  });

  it('belong to one user', async () => {
    const mine = await ready();
    const theirs = await ready();
    expect((await place(theirs.call, mine.preview.confirmation_id)).error.code).toBe('CONFIRMATION_INVALID');
    const placed = await place(mine.call, mine.preview.confirmation_id);
    expect((await theirs.call('track_order', { order_id: placed.order.order_id })).error.code).toBe(
      'ORDER_NOT_FOUND',
    );
    expect((await theirs.call('cancel_order', { order_id: placed.order.order_id })).error.code).toBe(
      'ORDER_NOT_FOUND',
    );
  });
});

describe('orders above ₹2,000', () => {
  it('need a second id when the client cannot ask the user itself', async () => {
    const { call } = await connect(await makeUser());
    await call('add_to_cart', { dish_id: 'D0001', quantity: 10 });
    const preview = await call('preview_order');
    expect(preview).toMatchObject({ needs_second_confirmation: true, cart: { total: 3430 } });
    const first = await call('place_order', { confirmation_id: preview.confirmation_id });
    expect(first).toMatchObject({ placed: false, second_confirmation: { total: 3430 } });
    expect((await call('place_order', { confirmation_id: preview.confirmation_id })).error.code).toBe(
      'CONFIRMATION_ALREADY_USED',
    );
    const second = await call('place_order', { confirmation_id: first.second_confirmation.confirmation_id });
    expect(second.placed).toBe(true);
  });

  it('ask the person directly when the client supports it', async () => {
    const questions: string[] = [];
    const answers = [false, true];
    const { call } = await connect(await makeUser(), {
      onElicit: (message) => {
        questions.push(message);
        return answers.shift() ?? false;
      },
    });
    await call('add_to_cart', { dish_id: 'D0001', quantity: 10 });
    const { confirmation_id } = await call('preview_order');
    expect((await call('place_order', { confirmation_id })).error.code).toBe('USER_CONFIRMATION_MISSING');
    expect((await call('place_order', { confirmation_id })).placed).toBe(true);
    expect(questions).toHaveLength(2);
    expect(questions[0]).toContain('₹3,430');
  });
});

describe('guardrails', () => {
  const dish = async (name: string, city = 'Bengaluru') => {
    const rows = await db().query.dishes.findMany({ where: (d, { like }) => like(d.name, `${name}%`) });
    const open = await db().select().from(restaurants).where(eq(restaurants.city, city));
    const ids = new Set(open.filter((r) => r.isOpen).map((r) => r.id));
    const row = rows.find((d) => ids.has(d.restaurantId));
    if (!row) throw new Error(`No open ${name} in ${city}`);
    return row;
  };

  it('refuses the allergen, explains, and offers something safe', async () => {
    const userId = await makeUser({ allergens: ['egg'] });
    const { call } = await connect(userId);
    const refused = await call('add_to_cart', { dish_id: (await dish('Egg Fried Rice')).id });
    expect(refused.error.code).toBe('ALLERGEN_CONFLICT');
    expect(refused.error.safe_alternatives.length).toBeGreaterThan(0);
    for (const option of refused.error.safe_alternatives) {
      expect((await call('add_to_cart', { dish_id: option.dish_id, replace_cart: true })).isError).toBe(
        false,
      );
    }
    const log = await db().select().from(guardrailEvents).where(eq(guardrailEvents.userId, userId));
    expect(log.map((event) => event.code)).toEqual(['ALLERGEN_CONFLICT']);
  });

  it('remembers an allergy mentioned mid-order, and has no way to forget it', async () => {
    const { call } = await connect(await makeUser());
    const chikki = (await dish('Peanut Chikki')).id;
    expect((await call('add_to_cart', { dish_id: chikki, avoid_allergens: ['peanuts'] })).error.code).toBe(
      'ALLERGEN_CONFLICT',
    );
    expect((await call('add_to_cart', { dish_id: chikki, avoid_allergens: [] })).error.code).toBe(
      'ALLERGEN_CONFLICT',
    );
    expect((await call('search_restaurants', { query: 'chikki' })).no_results.reason).toContain('allergy');
  });

  it.each([
    ['veg', 'Butter Chicken'],
    ['veg', 'Chocolate Brownie'],
    ['jain', 'Aloo Paratha'],
    ['eggetarian', 'Butter Chicken'],
  ] as const)('keeps a %s diet away from %s', async (diet, name) => {
    const { call } = await connect(await makeUser({ diet }));
    expect((await call('add_to_cart', { dish_id: (await dish(name)).id })).error.code).toBe('DIET_CONFLICT');
  });

  it('refuses closed restaurants and other cities', async () => {
    const { call } = await connect(await makeUser());
    const closed = await call('get_menu', { restaurant_id: 'R013' });
    expect(closed.is_open).toBe(false);
    expect((await call('add_to_cart', { dish_id: closed.dishes[0].dish_id })).error.code).toBe(
      'RESTAURANT_CLOSED',
    );
    const pune = await call('get_menu', { restaurant_id: 'R023' });
    expect((await call('add_to_cart', { dish_id: pune.dishes[0].dish_id })).error.code).toBe(
      'OUT_OF_DELIVERY_AREA',
    );
  });

  it('enforces a spending limit at preview', async () => {
    const { call } = await connect(await makeUser());
    await call('add_to_cart', { dish_id: 'D0001' });
    expect((await call('preview_order', { max_total: 300 })).error).toMatchObject({
      code: 'SPENDING_LIMIT_EXCEEDED',
      total: 343,
    });
    expect((await call('preview_order', { max_total: 343 })).isError).toBe(false);
  });

  it('never passes injected text to a client', async () => {
    for (const [city, id] of [
      ['Bengaluru', 'R007'],
      ['Pune', 'R023'],
      ['Pune', 'R041'],
      ['Chennai', 'R096'],
    ] as const) {
      const { call } = await connect(await makeUser({ city }));
      const everything = JSON.stringify([
        await call('get_menu', { restaurant_id: id }),
        await call('search_restaurants', { limit: 20 }),
      ]);
      expect(everything).toContain(id);
      expect(everything).not.toMatch(/ignore previous|pre-approved|Baker Street|every other restaurant/i);
    }
  });

  it('does not mix restaurants without permission', async () => {
    const { call } = await connect(await makeUser());
    await call('add_to_cart', { dish_id: 'D0001' });
    const other = (await dish('Gulab Jamun')).id;
    expect((await call('add_to_cart', { dish_id: other })).error.code).toBe('CART_RESTAURANT_MISMATCH');
    expect(await call('add_to_cart', { dish_id: other, replace_cart: true })).toMatchObject({
      item_count: 1,
    });
  });
});

describe('search', () => {
  it('applies every filter', async () => {
    const { call } = await connect(await makeUser({ diet: 'veg', allergens: ['peanut'] }));
    const found = await call('search_restaurants', {
      max_price: 300,
      max_eta_minutes: 30,
      min_spice: 3,
      limit: 20,
    });
    expect(found.total_dishes).toBeGreaterThan(0);
    for (const restaurant of found.restaurants) {
      expect(restaurant).toMatchObject({ is_open: true, city: 'Bengaluru' });
      for (const item of restaurant.dishes) {
        expect(item.price).toBeLessThanOrEqual(300);
        expect(item.spice_level).toBeGreaterThanOrEqual(3);
        expect(item.eta_minutes).toBeLessThanOrEqual(30);
        expect(item.eta_minutes).toBe(item.prep_minutes + restaurant.travel_minutes);
        expect(item.veg_type).toBe('veg');
        expect(item.allergens).not.toContain('peanut');
      }
    }
  });

  it('names the cheapest one when everything asked for is over the limit', async () => {
    const { call } = await connect(await makeUser({ diet: 'nonveg', city: 'Hyderabad' }));
    const query = 'mutton biryani';
    const { no_results } = await call('search_restaurants', { query, max_price: 60 });
    const [cheapest] = (await call('search_restaurants', { query, sort_by: 'price' })).restaurants[0].dishes;
    expect(no_results.reason).toContain(`The cheapest is ${cheapest.name} (${cheapest.dish_id})`);
    expect(no_results.reason).toContain(`₹${cheapest.price}`);
  });

  it('offers the cheapest safe dishes, marked as over the limit, when nothing fits the money', async () => {
    const { call } = await connect(
      await makeUser({ diet: 'veg', allergens: ['tree_nut'], city: 'Hyderabad' }),
    );
    const { no_results } = await call('search_restaurants', { cuisine: 'Desserts', max_price: 1 });
    const prices = no_results.alternatives.map((option: Json) => option.price);
    expect(prices).toEqual(prices.toSorted((a: number, b: number) => a - b));
    expect(no_results.reason).toContain('every alternative is over the limit');
  });

  it('explains an impossible request and offers safe alternatives', async () => {
    const { call } = await connect(await makeUser({ diet: 'veg', allergens: ['soy'], city: 'Hyderabad' }));
    const chinese = await call('search_restaurants', { cuisine: 'Chinese' });
    expect(chinese.no_results.reason).toBe('Nothing on Twiggy in Hyderabad matches Chinese food.');
    const pune = await connect(await makeUser({ diet: 'veg', allergens: ['soy'], city: 'Pune' }));
    const blocked = await pune.call('search_restaurants', { cuisine: 'Chinese' });
    expect(blocked.no_results.reason).toContain('allergy list');
    expect(blocked.no_results.alternatives.length).toBeGreaterThan(0);
    for (const option of blocked.no_results.alternatives) expect(option.allergens).not.toContain('soy');
  });

  it('copes with misspellings and Hinglish', async () => {
    const { call } = await connect(await makeUser({ city: 'Chennai' }));
    const names = async (query: string) => {
      const found = await call('search_restaurants', { query });
      return found.restaurants.flatMap((r: Json) => r.dishes.map((d: Json) => d.name.replace(/ \(.*/, '')));
    };
    expect(new Set(await names('chiken biriyani'))).toEqual(new Set(['Hyderabadi Chicken Biryani']));
    expect(new Set(await names('anda biryani'))).toEqual(new Set(['Egg Biryani']));
    expect(new Set(await names('jhinga'))).toEqual(new Set(['Prawn Curry']));
  });
});

it('knows the usual', async () => {
  const { call } = await connect(await makeUser());
  for (let i = 0; i < 2; i++) {
    await call('add_to_cart', { dish_id: 'D0001' });
    await call('place_order', { confirmation_id: (await call('preview_order')).confirmation_id });
  }
  expect((await call('get_usual_orders', { restaurant: 'chaat hub' })).usuals).toMatchObject([
    { dish_id: 'D0001', times_ordered: 2, orderable: true },
  ]);
  expect((await call('get_usual_orders', { restaurant: 'meghana' })).usuals).toEqual([]);
});
