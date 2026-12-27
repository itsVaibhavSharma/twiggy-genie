'use client';

import { ChevronRight, LoaderCircle, ShieldAlert, Wrench } from 'lucide-react';
import { allergenLabel, rupees } from '@/lib/domain';
import type { ToolOutcome } from '@/lib/tool-outcome';
import { cx } from '../ui';

export interface TraceCall {
  id: string;
  tool: string;
  input: Record<string, unknown>;
  /** Missing while the call is still running. */
  outcome?: ToolOutcome;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const count = (value: unknown, one: string, many = `${one}s`) =>
  `${Number(value)} ${Number(value) === 1 ? one : many}`;

function searchLabel(input: Record<string, unknown>): string {
  const filters = [
    text(input.query) && `“${input.query}”`,
    text(input.cuisine),
    input.veg_only && 'veg only',
    input.max_price && `under ${rupees(Number(input.max_price))}`,
    input.max_eta_minutes && `within ${input.max_eta_minutes} min`,
    input.min_spice && `spice ${input.min_spice}+`,
    input.max_spice !== undefined && input.max_spice !== null && `spice up to ${input.max_spice}`,
    ...(Array.isArray(input.avoid_allergens)
      ? input.avoid_allergens.map((a) => `no ${allergenLabel(String(a)).toLowerCase()}`)
      : []),
  ].filter(Boolean);
  return filters.length > 0 ? `Searched for ${filters.join(', ')}` : 'Searched nearby restaurants';
}

/** One plain sentence per call, saying what happened rather than which function ran. */
function describe({ tool, input, outcome }: TraceCall): string {
  if (outcome && !outcome.ok) return outcome.error.message;
  const data = outcome?.data ?? {};
  switch (tool) {
    case 'search_restaurants':
      return `${searchLabel(input)}${outcome ? `: ${count(data.total_dishes, 'dish', 'dishes')}` : ''}`;
    case 'get_menu':
      return outcome ? `Read the menu of ${data.name}` : 'Reading a menu';
    case 'add_to_cart':
      return 'Added to the cart';
    case 'update_cart_item':
      return Number(input.quantity) === 0 ? 'Removed a dish' : `Set the quantity to ${input.quantity}`;
    case 'view_cart':
      return 'Checked the cart';
    case 'preview_order':
      return 'Checked safety, price and delivery for the whole cart';
    case 'place_order':
      return !outcome
        ? 'Placing the order'
        : data.placed
          ? 'Placed the order'
          : 'Stopped for a second confirmation';
    case 'track_order':
      return 'Looked up the order';
    case 'cancel_order':
      return 'Cancelled the order';
    case 'get_usual_orders':
      return 'Looked at past orders';
    default:
      return tool;
  }
}

export function Trace({ calls }: { calls: TraceCall[] }) {
  if (calls.length === 0) return null;
  return (
    <ul className="space-y-0.5 text-[0.9375rem]" aria-label="What Genie did">
      {calls.map((call) => {
        const refused = call.outcome?.ok === false;
        const Icon = !call.outcome ? LoaderCircle : refused ? ShieldAlert : Wrench;
        return (
          <li key={call.id}>
            <details className="group">
              <summary
                className={cx(
                  'inline-flex list-none items-start gap-2 rounded py-0.5 [&::-webkit-details-marker]:hidden',
                  refused ? 'font-medium text-mirchi' : 'text-muted hover:text-ink',
                )}
              >
                <Icon aria-hidden className={cx('mt-1 size-3.5 shrink-0', !call.outcome && 'animate-spin')} />
                <span>{describe(call)}</span>
                <ChevronRight
                  aria-hidden
                  className="mt-1 size-3.5 shrink-0 transition group-open:rotate-90"
                />
              </summary>
              <pre className="mt-1 mb-2 max-h-64 overflow-auto rounded-lg border border-line bg-ground p-3 font-ticket text-[0.8125rem] leading-relaxed">
                {`${call.tool}(${JSON.stringify(call.input, null, 2)})`}
                {call.outcome &&
                  `\n\n${JSON.stringify(call.outcome.ok ? call.outcome.data : call.outcome.error, null, 2)}`}
              </pre>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
