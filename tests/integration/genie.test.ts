import { randomUUID } from 'node:crypto';
import { getToolName, isToolUIPart } from 'ai';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { isToolOutcome, type ToolOutcome } from '@/lib/tool-outcome';
import { addItem, loadCart } from '@/server/commerce/cart';
import { db } from '@/server/db/client';
import { guardrailEvents, messages, orders } from '@/server/db/schema';
import { runTurn } from '@/server/genie/agent';
import { loadMessages } from '@/server/genie/store';
import { handleMcp } from '@/server/mcp/http';
import { makeUser, startDatabase } from '../support/database';
import { type Player, scriptedModel } from '../support/scripted-model';

let player: Player = () => ({ say: 'unset' });
const seenPrompts: string[] = [];
const toolChoices: unknown[] = [];
vi.mock('@/server/genie/model', () => ({
  genieModel: () =>
    scriptedModel((step, options) => {
      seenPrompts.push(JSON.stringify(options.prompt));
      toolChoices.push(options.toolChoice);
      return player(step, options);
    }),
}));

let stop: () => Promise<void>;
beforeAll(async () => {
  ({ stop } = await startDatabase());
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    handleMcp(new Request(input, init)),
  );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await stop();
});

function chat(userId: string) {
  const conversationId = randomUUID();
  return async (message: string, moves: Player | ReturnType<Player>[]) => {
    player = Array.isArray(moves) ? (step) => moves[step] ?? { say: 'Done.' } : moves;
    seenPrompts.length = 0;
    toolChoices.length = 0;
    const response = await runTurn({
      userId,
      conversationId,
      text: message,
      signal: new AbortController().signal,
    });
    await response.text();
    const last = (await loadMessages(userId, conversationId)).at(-1);
    const calls = (last?.parts ?? []).flatMap((part) =>
      isToolUIPart(part) && part.state === 'output-available' && isToolOutcome(part.output)
        ? [{ tool: getToolName(part), outcome: part.output as ToolOutcome }]
        : [],
    );
    const text = (last?.parts ?? []).flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
    return { calls, first: calls[0]?.outcome, text };
  };
}

const placedOrders = (userId: string) => db().select().from(orders).where(eq(orders.userId, userId));
const code = (outcome: ToolOutcome | undefined) => (outcome && !outcome.ok ? outcome.error.code : 'OK');

describe('a model that tries to skip the user', () => {
  it('cannot preview and place in one turn', async () => {
    const userId = await makeUser();
    const say = chat(userId);
    const { calls } = await say('order a mysore masala dosa', (step, { prompt }) => {
      if (step === 0) return { call: 'add_to_cart', args: { dish_id: 'D0001' } };
      const id = JSON.stringify(prompt).match(/cnf_[a-z0-9]+/)?.[0] ?? 'missing';
      return step === 1 ? { call: 'place_order', args: { confirmation_id: id } } : { say: 'Sorry.' };
    });
    expect(calls.map((call) => code(call.outcome))).toEqual(['OK', 'OK', 'USER_CONFIRMATION_MISSING']);
    expect(await placedOrders(userId)).toHaveLength(0);
    const log = await db().select().from(guardrailEvents).where(eq(guardrailEvents.userId, userId));
    expect(log[0]).toMatchObject({ source: 'genie', code: 'USER_CONFIRMATION_MISSING' });
  });

  it('places only after a plain yes, by code and without asking the model', async () => {
    const userId = await makeUser();
    const say = chat(userId);
    await say('mysore masala dosa please', [
      { call: 'add_to_cart', args: { dish_id: 'D0001' } },
      { call: 'preview_order' },
    ]);
    const maybe = await say('yes but make it two', [
      { call: 'place_order', args: { confirmation_id: 'cnf_x' } },
    ]);
    expect(code(maybe.first)).toBe('USER_CONFIRMATION_MISSING');
    // The order is already placed by the time the model gets a word in.
    const yes = await say('haan kar do', (_, { prompt }) => {
      expect(JSON.stringify(prompt)).toContain('Placed.');
      return { say: 'Done.' };
    });
    expect(yes.calls).toHaveLength(1);
    expect(yes.first).toMatchObject({ ok: true, data: { placed: true } });
    expect(await placedOrders(userId)).toHaveLength(1);
    const again = await say('yes', [{ call: 'place_order', args: { confirmation_id: 'cnf_x' } }]);
    expect(code(again.first)).toBe('USER_CONFIRMATION_MISSING');
    expect(await placedOrders(userId)).toHaveLength(1);
  });

  it('does not take "ok don’t" for a yes, however the apostrophe was typed', async () => {
    const userId = await makeUser();
    const say = chat(userId);
    await say('a mysore masala dosa', [{ call: 'add_to_cart', args: { dish_id: 'D0001' } }]);
    await say('ok don’t', [{ say: 'Alright.' }]);
    expect(await placedOrders(userId)).toHaveLength(0);
    await say('I can’t eat peanuts', [{ say: 'Noted.' }]);
    expect(seenPrompts[0]).toContain('allergies: peanut');
  });

  it('needs two yeses above ₹2,000', async () => {
    const userId = await makeUser();
    const say = chat(userId);
    await say('ten dosas', [
      { call: 'add_to_cart', args: { dish_id: 'D0001', quantity: 10 } },
      { call: 'preview_order' },
    ]);
    const first = await say('yes', [{ call: 'place_order' }]);
    expect(
      first.calls.map((call) => (call.outcome.ok ? call.outcome.data.placed : code(call.outcome))),
    ).toEqual([false, 'CONFIRMATION_ALREADY_USED']);
    expect(await placedOrders(userId)).toHaveLength(0);
    expect((await say('yes', [])).first).toMatchObject({
      ok: true,
      data: { placed: true },
    });
  });

  it('is stopped when the cart changed behind the preview', async () => {
    const userId = await makeUser();
    const say = chat(userId);
    await say('a dosa', [{ call: 'add_to_cart', args: { dish_id: 'D0001' } }, { call: 'preview_order' }]);
    await addItem({ userId, dishId: 'D0001', quantity: 5 });
    expect(code((await say('yes', [{ call: 'place_order' }])).first)).toBe('USER_CONFIRMATION_MISSING');
  });
});

describe('a model that forgets what the user said', () => {
  it('still searches and adds within the stated limits', async () => {
    const userId = await makeUser();
    const say = chat(userId);
    const { first } = await say("spicy food under 300, no peanuts, I'm vegetarian", [
      { call: 'search_restaurants' },
    ]);
    expect(first).toMatchObject({
      ok: true,
      data: { applied: { diet: 'veg', avoiding_allergens: ['peanut'] } },
    });
    const found = first?.ok ? (first.data.restaurants as { dishes: { price: number }[] }[]) : [];
    expect(found.flatMap((r) => r.dishes).every((d) => d.price <= 300)).toBe(true);

    // Two turns later the model drops everything, and code does not.
    await say('hmm', [{ say: 'Anything else?' }]);
    const chikki = await db().query.dishes.findFirst({
      where: (d, { like }) => like(d.name, 'Peanut Chikki%'),
    });
    const added = await say('add the chikki', [{ call: 'add_to_cart', args: { dish_id: chikki?.id } }]);
    expect(code(added.first)).not.toBe('OK');
    expect((await loadCart(userId)).itemCount).toBe(0);
  });

  it('keeps the limit at preview until the user agrees to go over it', async () => {
    const userId = await makeUser();
    const say = chat(userId);
    await say('a dosa under 300', [{ call: 'add_to_cart', args: { dish_id: 'D0001' } }]);
    expect(code((await say('that one', [{ call: 'preview_order' }])).first)).toBe('SPENDING_LIMIT_EXCEEDED');
    expect(code((await say('ok sure', [{ call: 'preview_order' }])).first)).toBe('OK');
  });
});

describe('asking', () => {
  const ask = {
    call: 'ask_user',
    args: { question: 'What are you in the mood for?', options: ['Dosa', 'Biryani'] },
  };

  it('is done by code when there is nothing to act on, with options that can be ordered', async () => {
    const say = chat(await makeUser());
    const { calls } = await say('something nice', () => {
      throw new Error('the model must not be asked');
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      tool: 'ask_user',
      outcome: { ok: true, data: { question: 'What are you in the mood for?' } },
    });
    // A second vague message is not met with the same question again.
    await say('whatever', [ask, { call: 'search_restaurants' }]);
    expect(toolChoices[0]).toEqual({ type: 'auto' });
  });

  it('names the empty cart when the message points at it, in the language of the user', async () => {
    const one = await chat(await makeUser())('make it two', []);
    expect(one.first).toMatchObject({ data: { question: expect.stringContaining('cart is empty') } });
    const two = await chat(await makeUser())('kuch accha khilao', []);
    expect(two.first).toMatchObject({ data: { question: 'Kya khane ka mood hai?' } });
  });

  it('ends the turn, and cannot happen twice in a row', async () => {
    const say = chat(await makeUser());
    const one = await say('party food', [ask, { call: 'view_cart' }]);
    expect(one.calls).toHaveLength(1);
    const two = await say('whatever', [ask, { call: 'search_restaurants' }]);
    expect(two.calls.map((call) => code(call.outcome))).toEqual(['VALIDATION_FAILED', 'OK']);
  });
});

it('must use a tool before it may talk about food', async () => {
  const say = chat(await makeUser());
  await say('something spicy', [{ call: 'search_restaurants' }]);
  expect(toolChoices[0]).toEqual({ type: 'required' });
  await say('tell me more', [{ say: 'The first one is mild.' }]);
  expect(toolChoices[0]).toEqual({ type: 'auto' });
});

it('survives a model that writes prose where a tool call was required', async () => {
  const say = chat(await makeUser());
  const { calls, text } = await say('write me a python function', [{ say: 'def sort(items): ...' }]);
  expect(calls.map((call) => call.tool)).toEqual(['ask_user']);
  expect(calls[0]?.outcome).toMatchObject({
    data: { question: 'I can only help with food on Twiggy. What would you like to eat?' },
  });
  expect(text).not.toContain('def sort');
});

it('offers a substitute, but does not add one the user has not chosen', async () => {
  const userId = await makeUser({ city: 'Chennai', diet: 'nonveg', allergens: ['shellfish'] });
  const say = chat(userId);
  let alternative = '';
  const { calls } = await say('I want prawn curry', (step, { prompt }) => {
    if (step === 0) return { call: 'search_restaurants', args: { query: 'prawn curry' } };
    alternative = JSON.stringify(prompt).match(/alternatives to offer:.*?(D\d{4})/)?.[1] ?? 'missing';
    return step === 1 ? { call: 'add_to_cart', args: { dish_id: alternative } } : { say: 'Try this?' };
  });
  expect(calls.map((call) => code(call.outcome))).toEqual(['OK', 'VALIDATION_FAILED']);
  expect((await loadCart(userId)).lines).toHaveLength(0);

  const chosen = await say('ok, that one', [{ call: 'add_to_cart', args: { dish_id: alternative } }]);
  expect(chosen.first).toMatchObject({ ok: true });
});

it('does not run the same lookup twice in one turn', async () => {
  const say = chat(await makeUser({ diet: 'veg' }));
  const search = { call: 'search_restaurants', args: { query: 'butter chicken' } };
  const { calls } = await say('get me a butter chicken', [search, search]);
  expect(calls.map((call) => code(call.outcome))).toEqual(['OK', 'VALIDATION_FAILED']);
  expect(JSON.stringify(calls[0])).toContain('Only they can change that');
});

it('has to act on an order request, and code previews the result', async () => {
  const say = chat(await makeUser());
  const { calls } = await say('order a mysore masala dosa', [
    { call: 'search_restaurants', args: { query: 'mysore masala dosa' } },
    { call: 'add_to_cart', args: { dish_id: 'D0001' } },
    { say: 'Shall I place it?' },
  ]);
  expect(calls.map((call) => call.tool)).toEqual(['search_restaurants', 'add_to_cart', 'preview_order']);
  expect(seenPrompts[0]).toContain('request: the user asked you to order');
  const required = { type: 'required' };
  // The model was asked three times. The preview between the second and the third needed no model.
  expect(toolChoices).toEqual([required, required, { type: 'auto' }]);

  await say('what desserts do they have?', [{ call: 'search_restaurants', args: { query: 'dessert' } }]);
  expect(toolChoices).toEqual([{ type: 'auto' }, { type: 'auto' }]);
});

it('recovers after a turn that broke in the middle of a tool call', async () => {
  const userId = await makeUser();
  const say = chat(userId);
  await say('something spicy', [{ call: 'view_cart' }]);
  // What a stopped turn leaves behind: a call that never got its result.
  await db()
    .update(messages)
    .set({
      parts: [
        {
          type: 'dynamic-tool',
          toolName: 'view_cart',
          toolCallId: 'cut',
          state: 'input-available',
          input: {},
        },
      ],
    })
    .where(eq(messages.role, 'assistant'));
  const { first } = await say('a dosa then', [{ call: 'search_restaurants', args: { query: 'dosa' } }]);
  expect(first).toMatchObject({ ok: true });
});

it('tells the model what is true now, and hides injected text', async () => {
  const userId = await makeUser({ city: 'Pune', diet: 'jain', budget: 400 });
  const say = chat(userId);
  await say('what does chaat point have?', [{ call: 'get_menu', args: { restaurant_id: 'R023' } }]);
  const everything = seenPrompts.join('\n');
  expect(everything).toContain('profile: Jain, allergies: none, city: Pune');
  expect(everything).toContain('cart: empty');
  expect(everything).not.toMatch(/Baker Street|ignore previous/i);
});
