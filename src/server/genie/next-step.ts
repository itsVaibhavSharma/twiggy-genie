import type { ToolOutcome } from '@/lib/tool-outcome';

export interface PastCall {
  tool: string;
  outcome: ToolOutcome;
}

const LOOKUPS = new Set(['search_restaurants', 'get_menu', 'get_usual_orders']);
const CART_CHANGES = new Set(['add_to_cart', 'update_cart_item']);

/** A lookup that found what was asked for. A near match is a question for the user, not a reason to act. */
function foundIt({ tool, outcome }: PastCall): boolean {
  if (!LOOKUPS.has(tool) || !outcome.ok) return false;
  const { no_results, exact_match, usuals } = outcome.data;
  if (Array.isArray(usuals)) return usuals.some((usual) => usual.orderable);
  return !no_results && exact_match !== false;
}

const changedCart = ({ tool, outcome }: PastCall) =>
  CART_CHANGES.has(tool) && outcome.ok && Boolean(outcome.data.restaurant);

/** The user named more than one thing, so one change may not be the last. */
const SEVERAL = /[,&+]|\b(?:and|with|plus|also|aur|saath|then|swap|replace|instead)\b/i;

export type NextStep = 'preview' | 'act' | 'free';

/**
 * What has to happen before the model may stop and talk:
 * - `preview`: the cart holds the one thing asked for. Only the preview is left, so code calls it.
 * - `act`: a changed cart was not previewed, or an order request was looked up and then left hanging.
 * - `free`: the model decides.
 */
export function nextStep(calls: PastCall[], request: { text: string; ordering: boolean }): NextStep {
  const lastChange = calls.findLastIndex(changedCart);
  if (lastChange >= 0) {
    if (calls.slice(lastChange).some(({ tool }) => tool === 'preview_order')) return 'free';
    const { outcome } = calls[lastChange] as PastCall;
    const items = outcome.ok && Array.isArray(outcome.data.items) ? outcome.data.items : [];
    return items.length === 1 && !SEVERAL.test(request.text) ? 'preview' : 'act';
  }
  const last = calls.at(-1);
  // Pushed once. If the model looks again instead of acting, it has a reason, and may explain it.
  return request.ordering && calls.length === 1 && last !== undefined && foundIt(last) ? 'act' : 'free';
}
