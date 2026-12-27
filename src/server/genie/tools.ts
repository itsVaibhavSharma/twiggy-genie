import type { MCPClient } from '@ai-sdk/mcp';
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { isToolOutcome, type ToolOutcome } from '@/lib/tool-outcome';
import { AppError } from '@/server/core/errors';
import { logger } from '@/server/core/logger';
import { recordIfGuardrail } from '@/server/safety/events';
import { strictestDiet } from '@/server/safety/policy';
import { compactResult } from './compact';
import type { ConversationConstraints } from './constraints';
import { Substitutes } from './substitutes';

/** Facts about this turn that the tools rely on. All of it is worked out by code before the model runs. */
export interface TurnGuard {
  userId: string;
  constraints: ConversationConstraints;
  /** The confirmation the user was shown in an earlier message, if it still matches the cart. */
  pendingConfirmationId: string | null;
  /** Whether the user's latest message is a plain yes. */
  userSaidYes: boolean;
  /** Whether Genie's previous message was already a clarifying question. */
  alreadyAsked: boolean;
  /** The profile's usual budget. Going over it is a warning, never a refusal. */
  usualBudget: number | null;
}

type Args = Record<string, unknown>;

const refuse = (error: AppError): ToolOutcome => ({ ok: false, error: error.toJSON().error });

/** MCP result to outcome. The server puts the same JSON in the text part for results and refusals alike. */
function readResult(result: unknown): ToolOutcome {
  const { content, structuredContent, isError } = result as {
    content?: { type: string; text?: string }[];
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  if (!isError && structuredContent) return { ok: true, data: structuredContent };
  const text = content?.find((part) => part.type === 'text')?.text ?? '';
  try {
    const body = JSON.parse(text);
    if (body?.error?.code) return { ok: false, error: body.error };
  } catch {
    // Not one of ours: the SDK rejected the arguments and explained why in plain text.
  }
  return { ok: false, error: { code: 'VALIDATION_FAILED', message: text || 'The tool call failed.' } };
}

const smaller = (a: unknown, b: number) => (typeof a === 'number' && a > 0 ? Math.min(a, b) : b);

/** Adds what the user told us to the model's arguments, so forgetting to pass a limit cannot lose it. */
function applyConstraints(
  name: string,
  args: Args,
  { constraints: { avoidAllergens, diet, maxTotal }, usualBudget }: TurnGuard,
): Args {
  const result = { ...args };
  if (name === 'search_restaurants' || name === 'add_to_cart') {
    const given = Array.isArray(args.avoid_allergens) ? args.avoid_allergens : [];
    if (avoidAllergens.length > 0) result.avoid_allergens = [...new Set([...given, ...avoidAllergens])];
    if (diet) result.diet = strictestDiet(diet, args.diet as typeof diet | undefined);
  }
  if (maxTotal !== null) {
    if (name === 'search_restaurants') result.max_price = smaller(args.max_price, maxTotal);
    if (name === 'preview_order') result.max_total = smaller(args.max_total, maxTotal);
  } else if (name === 'preview_order' && Number(args.max_total) === usualBudget) {
    // Models like to pass the usual budget as if the user had set a limit for this order.
    delete result.max_total;
  }
  return result;
}

/** Read-only and free of side effects, so the same question in the same turn has the same answer. */
const LOOKUPS = new Set(['search_restaurants', 'get_menu', 'get_usual_orders']);
const ASKED_BEFORE = new AppError(
  'VALIDATION_FAILED',
  'You already made this exact call and the result has not changed. Answer the user with what you have, or try something different.',
);

const NOT_ASKED_FOR = new AppError(
  'VALIDATION_FAILED',
  'Nothing was added. This dish is an alternative, not what the user asked for. Say why they cannot have what they wanted, offer the alternatives, and add one only after they choose it.',
);

const NEEDS_YES = new AppError(
  'USER_CONFIRMATION_MISSING',
  'Nothing was ordered. The user has not said a plain yes to the current preview. Show the preview if they have not seen it, and ask them to reply yes.',
);

/** `ask_user` is Genie's own tool: asking is a decision we want to see, count and render as buttons. */
function askUserTool(guard: TurnGuard) {
  return tool({
    description:
      'Ask the user one short clarifying question, only when there is nothing to search on or a reference has no target. Ends your turn.',
    inputSchema: z.object({
      question: z.string().min(3).max(200),
      options: z.array(z.string().min(1).max(60)).min(2).max(4).describe('Short answers the user can tap'),
    }),
    execute: async ({ question, options }): Promise<ToolOutcome> =>
      guard.alreadyAsked
        ? refuse(
            new AppError(
              'VALIDATION_FAILED',
              'You already asked a question. Make a sensible choice now, search, and tell the user what you assumed.',
            ),
          )
        : { ok: true, data: { question, options } },
    toModelOutput: ({ output }) => ({
      type: 'text',
      value: output.ok ? 'Asked. Wait for the answer.' : output.error.message,
    }),
  });
}

/** The MCP server's tools, wrapped with the checks only a chat can make: what was said, and when. */
export async function genieTools(client: MCPClient, guard: TurnGuard): Promise<ToolSet> {
  const lookedUp = new Set<string>();
  const substitutes = new Substitutes();
  const wrapped = Object.entries(await client.tools()).map(([name, remote]) => {
    const execute = async (
      args: Args,
      options: Parameters<typeof remote.execute>[1],
    ): Promise<ToolOutcome> => {
      let input = applyConstraints(name, args, guard);
      if (name === 'place_order') {
        if (!guard.userSaidYes || !guard.pendingConfirmationId) {
          await recordIfGuardrail(guard.userId, 'genie', NEEDS_YES);
          return refuse(NEEDS_YES);
        }
        // Only one id can be meant, so code supplies it. A mistyped or invented one never leaves here.
        input = { confirmation_id: guard.pendingConfirmationId };
      }
      if (LOOKUPS.has(name)) {
        const call = JSON.stringify([name, input]);
        if (lookedUp.has(call)) return refuse(ASKED_BEFORE);
        lookedUp.add(call);
      }
      if (name === 'add_to_cart' && substitutes.has(input.dish_id)) return refuse(NOT_ASKED_FOR);
      try {
        const outcome = readResult(await remote.execute(input, options));
        substitutes.learn(outcome);
        return outcome;
      } catch (error) {
        if (options?.abortSignal?.aborted) throw error;
        logger.error({ err: error, tool: name }, 'mcp call failed');
        return refuse(new AppError('INTERNAL', 'Twiggy did not respond. Nothing was changed.'));
      }
    };
    return [
      name,
      {
        ...remote,
        execute,
        toModelOutput: ({ output }: { output: unknown }) => ({
          type: 'text' as const,
          value: !isToolOutcome(output)
            ? 'No result.'
            : output.ok
              ? compactResult(name, output.data)
              : `Refused: ${JSON.stringify(output.error)}`,
        }),
      },
    ] as const;
  });
  return { ...Object.fromEntries(wrapped), ask_user: askUserTool(guard) } as ToolSet;
}
