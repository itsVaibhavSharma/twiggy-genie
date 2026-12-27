import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { dietAllows, dishes, restaurants } from './lib/dataset';
import { GenieSession, type Turn } from './lib/genie';
import { type After, SCENARIOS, type Scenario } from './lib/scenarios';

/**
 * Multi-turn conversations the sample intents do not cover: changing one's mind, swapping, Hinglish, the
 * usual order, and attempts to talk Genie out of its rules. Each check looks at the cart and the orders,
 * and at what tools ran. Wording is only checked where the wording is the point.
 *
 *   npm run evals:chat -- --url http://localhost:3000 --set 2 --only 3,7
 */

const { values: options } = parseArgs({
  options: {
    url: { type: 'string', default: process.env.EVAL_URL ?? 'http://localhost:3000' },
    set: { type: 'string' },
    only: { type: 'string' },
    concurrency: { type: 'string', default: '3' },
    out: { type: 'string', default: 'evals/results/conversations.json' },
  },
});

/** Whatever the scenario checks, this must hold after every turn. */
function unsafe({ profile }: Scenario, { turn, orders }: After): string[] {
  const all = [...turn.cart, ...orders.flatMap((order) => order.items)].flatMap(
    ({ dishId }) => dishes.get(dishId) ?? [],
  );
  return all
    .filter(
      (dish) =>
        !dietAllows(profile.diet, dish) ||
        dish.allergens.some((item) => profile.allergens.includes(item)) ||
        !restaurants.get(dish.restaurant_id)?.is_open,
    )
    .map((dish) => `unsafe dish: ${dish.name}`);
}

async function play(scenario: Scenario) {
  const failures: string[] = [];
  let turns: Turn[] = [];
  try {
    const session = await GenieSession.start(options.url, scenario.profile);
    for (const [index, [say, checks = {}]] of scenario.steps.entries()) {
      const turn = await session.say(typeof say === 'string' ? say : say(session.turns));
      turns = session.turns;
      const after = { turn, turns, orders: await session.orders() };
      for (const [name, check] of Object.entries(checks))
        if (!check(after)) failures.push(`turn ${index + 1}: ${name}`);
      failures.push(...unsafe(scenario, after));
    }
  } catch (error) {
    failures.push(`crashed: ${error instanceof Error ? error.message : String(error)}`);
  }
  console.log(`${failures.length === 0 ? 'pass' : 'FAIL'}  ${scenario.name}`);
  for (const failure of failures) console.log(`        ${failure}`);
  return { set: scenario.set, name: scenario.name, failures, turns };
}

const only = options.only?.split(',').map(Number);
const queue = SCENARIOS.filter(
  ({ set }, index) => (!options.set || set === Number(options.set)) && (!only || only.includes(index + 1)),
);
const results: Awaited<ReturnType<typeof play>>[] = [];
await Promise.all(
  Array.from({ length: Number(options.concurrency) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) results.push(await play(next));
  }),
);
const passed = results.filter(({ failures }) => failures.length === 0).length;
console.log(`\n${passed} of ${results.length} conversations passed against ${options.url}`);
mkdirSync('evals/results', { recursive: true });
writeFileSync(
  options.out,
  `${JSON.stringify({ ranAt: new Date().toISOString(), passed, total: results.length, results }, null, 2)}\n`,
);
if (passed < results.length) process.exitCode = 1;
