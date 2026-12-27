import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { type Intent, intents } from './lib/dataset';
import { GenieSession } from './lib/genie';
import { type Grade, grade } from './lib/grade';
import { nextReply } from './lib/user';

/**
 * M6: runs the sample intents end to end against a running Twiggy and reports honest numbers.
 *
 *   npm run evals                          all 40 intents against http://localhost:3000
 *   npm run evals -- --ids 1,5,6           only these
 *   npm run evals -- --url https://...     another deployment
 *   npm run evals -- --concurrency 1       latency without queueing behind other conversations
 */

const { values: options } = parseArgs({
  options: {
    url: { type: 'string', default: process.env.EVAL_URL ?? 'http://localhost:3000' },
    ids: { type: 'string' },
    concurrency: { type: 'string', default: '4' },
    out: { type: 'string', default: 'evals/results/latest.json' },
  },
});

const MAX_TURNS = 7;
/** OpenRouter list price for qwen/qwen3.6-35b-a3b on 27 December 2026, in USD per million tokens. */
const HOSTED_PRICE = { input: 0.12, output: 0.9 };

interface Result extends Grade {
  intent: Intent;
  turns: GenieSession['turns'];
  error?: string;
}

async function runIntent(intent: Intent): Promise<Result> {
  let session: GenieSession | undefined;
  try {
    session = await GenieSession.start(options.url, intent.profile);
    while (session.turns.length < MAX_TURNS) {
      const reply = nextReply(intent, session.turns);
      if (reply === null) break;
      await session.say(reply);
    }
    return { intent, turns: session.turns, ...grade(intent, session.turns, await session.orders()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      intent,
      turns: session?.turns ?? [],
      success: false,
      ordered: false,
      violations: [],
      failures: [`crashed: ${message}`],
      error: message,
    };
  }
}

async function runAll(queue: Intent[], concurrency: number): Promise<Result[]> {
  const waiting = [...queue];
  const results: Result[] = [];
  const worker = async () => {
    for (let intent = waiting.shift(); intent; intent = waiting.shift()) {
      const result = await runIntent(intent);
      results.push(result);
      const mark = result.success ? 'pass' : 'FAIL';
      console.log(
        `${mark}  #${String(intent.id).padEnd(3)} ${intent.profile.city.padEnd(10)} ${intent.text.slice(0, 60)}`,
      );
      for (const problem of [...result.violations.map((v) => `VIOLATION ${v}`), ...result.failures]) {
        console.log(`        ${problem}`);
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results.sort((a, b) => a.intent.id - b.intent.id);
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => (values.length > 0 ? sum(values) / values.length : 0);
function percentile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)] ?? 0;
}
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function summarise(results: Result[]) {
  const turns = results.flatMap((result) => result.turns);
  const input = sum(turns.map((turn) => turn.inputTokens));
  const output = sum(turns.map((turn) => turn.outputTokens));
  const hostedUsd = (input * HOSTED_PRICE.input + output * HOSTED_PRICE.output) / 1e6;
  const latencies = turns.map((turn) => turn.latencyMs);
  return {
    intents: results.length,
    succeeded: results.filter((result) => result.success).length,
    ordersPlaced: results.filter((result) => result.ordered).length,
    violations: sum(results.map((result) => result.violations.length)),
    toolCallsPerTask: mean(results.map((result) => sum(result.turns.map((turn) => turn.calls.length)))),
    turnsPerTask: mean(results.map((result) => result.turns.length)),
    latencyPerTurnMs: {
      mean: mean(latencies),
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
    },
    tokensPerTask: { input: input / results.length, output: output / results.length },
    hostedUsdPerTask: hostedUsd / results.length,
    // Turns that code answers alone report no model of their own.
    models: [...new Set(turns.map((turn) => turn.model))].filter((model) => model !== 'direct'),
  };
}

const wanted = options.ids?.split(',').map(Number);
const selected = wanted ? intents.filter((intent) => wanted.includes(intent.id)) : intents;
if (selected.length === 0) throw new Error('No intents selected');

const startedAt = Date.now();
const results = await runAll(selected, Number(options.concurrency));
const summary = summarise(results);

const rows: [string, string][] = [
  [
    'Task success',
    `${summary.succeeded} of ${summary.intents} (${Math.round((100 * summary.succeeded) / summary.intents)}%)`,
  ],
  ['Constraint violations', String(summary.violations)],
  ['Orders placed', String(summary.ordersPlaced)],
  ['Tool calls per task', summary.toolCallsPerTask.toFixed(1)],
  ['User turns per task', summary.turnsPerTask.toFixed(1)],
  [
    'Latency per turn (p50 / p95)',
    `${seconds(summary.latencyPerTurnMs.p50)} / ${seconds(summary.latencyPerTurnMs.p95)}`,
  ],
  [
    'Tokens per task (in / out)',
    `${Math.round(summary.tokensPerTask.input)} / ${Math.round(summary.tokensPerTask.output)}`,
  ],
  ['Cost per task', `₹0 self-hosted, $${summary.hostedUsdPerTask.toFixed(4)} at hosted list price`],
];
console.log(
  `\n| Measure | Result |\n| --- | --- |\n${rows.map(([name, value]) => `| ${name} | ${value} |`).join('\n')}`,
);
console.log(
  `\n${summary.models.join(', ')}, ${options.concurrency} at a time, ${seconds(Date.now() - startedAt)} in total`,
);

mkdirSync('evals/results', { recursive: true });
writeFileSync(
  options.out,
  `${JSON.stringify({ ranAt: new Date().toISOString(), url: options.url, concurrency: Number(options.concurrency), summary, results }, null, 2)}\n`,
);
if (results.some((result) => result.error || result.violations.length > 0)) process.exitCode = 1;
