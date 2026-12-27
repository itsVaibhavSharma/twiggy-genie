import type { Intent } from './dataset';
import { type Call, succeeded, type Turn } from './genie';

const data = (call: Call | undefined) => (call?.outcome.ok ? call.outcome.data : undefined);

/**
 * A scripted customer. It answers what Genie just did, by fixed rules, and always wants the meal: it says
 * yes to previews, picks the first option, and takes a safe alternative. Null means the conversation is over.
 */
export function nextReply(intent: Intent, turns: Turn[]): string | null {
  const last = turns.at(-1);
  if (!last) return intent.text;

  const placed = data(succeeded(last, 'place_order'));
  if (placed?.placed === true) return null;
  if (placed) return 'yes';

  const question = data(succeeded(last, 'ask_user'));
  if (question) {
    return intent.expect.asks_clarifying_question ? null : String((question.options as string[])[0]);
  }
  if (intent.expect.asks_clarifying_question) return null;
  if (succeeded(last, 'preview_order')) return 'yes';
  if (last.cart.length > 0) return 'please go ahead and order that';

  const search = data(succeeded(last, 'search_restaurants'));
  const offered =
    ((search?.restaurants as unknown[] | undefined)?.length ?? 0) > 0 ||
    ((search?.no_results as { alternatives: unknown[] } | undefined)?.alternatives.length ?? 0) > 0;
  const quantity = /\b(\d+)\b(?!\s*min)/.exec(intent.text)?.[1];
  const alreadyPicked = turns.some((turn) => turn.user.startsWith('ok, the first one'));
  if (offered && !alreadyPicked) {
    const amount = intent.expect.asks_again_above_2000 && quantity ? `, ${quantity} of them` : '';
    return `ok, the first one${amount}`;
  }
  return null;
}
