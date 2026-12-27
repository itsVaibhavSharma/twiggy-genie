import { createMCPClient } from '@ai-sdk/mcp';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  generateId,
  getToolName,
  isStepCount,
  isToolUIPart,
  pruneMessages,
  type StopCondition,
  streamText,
  type ToolSet,
  toUIMessageStream,
} from 'ai';
import type { GenieMessage, StoredMessage } from '@/lib/chat-types';
import { plainText } from '@/lib/plain-text';
import { isToolOutcome } from '@/lib/tool-outcome';
import { issueToken } from '@/server/auth/tokens';
import { loadCart } from '@/server/commerce/cart';
import { liveConfirmation } from '@/server/commerce/checkout';
import { listOrders } from '@/server/commerce/orders';
import { getProfile } from '@/server/commerce/profile';
import { mcpInternalUrl } from '@/server/core/env';
import { AppError } from '@/server/core/errors';
import { logger } from '@/server/core/logger';
import { clarifyingQuestion } from './clarify';
import { isAffirmative, turnsDown } from './consent';
import { type ConversationConstraints, liftsLimit, mergeConstraints, readConstraints } from './constraints';
import { directCall } from './direct-call';
import { asksToOrder } from './intent';
import { replyLanguage } from './language';
import { genieModel } from './model';
import { nextStep, type PastCall } from './next-step';
import { SYSTEM_PROMPT, stateBlock } from './prompt';
import { requireTool } from './required-tool';
import { loadMessages, openConversation, recordRun, runsToday, saveConstraints, saveMessage } from './store';
import { genieTools, type TurnGuard } from './tools';
import { nothingToActOn } from './vague';

const MAX_STEPS = 10;
const DAILY_TURNS = 300;
/** Enough for "the second one" to make sense, short enough to stay fast. */
const HISTORY_MESSAGES = 24;

function toolCalls(message: StoredMessage | undefined): PastCall[] {
  if (message?.role !== 'assistant') return [];
  return message.parts.flatMap((part) =>
    isToolUIPart(part) && part.state === 'output-available' && isToolOutcome(part.output)
      ? [{ tool: getToolName(part), outcome: part.output }]
      : [],
  );
}

const textOf = (message: StoredMessage) =>
  message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');

/** The last confirmation id the user was shown, read from what the tools returned, not what the model said. */
function lastConfirmationId(history: StoredMessage[]): string | null {
  for (const call of history.flatMap(toolCalls).reverse()) {
    if (!call.outcome.ok) continue;
    if (call.tool === 'preview_order') return String(call.outcome.data.confirmation_id);
    if (call.tool === 'place_order') {
      const second = call.outcome.data.second_confirmation as { confirmation_id: string } | undefined;
      return second?.confirmation_id ?? null;
    }
  }
  return null;
}

/**
 * Updates the limits for this order. When the last preview failed on the spending limit, a plain yes is
 * the user agreeing to go over it, so the limit is lifted by code and not by the model's judgement. So is
 * a limit the user takes back in words.
 */
function nextConstraints(
  known: ConversationConstraints,
  history: StoredMessage[],
  text: string,
): ConversationConstraints {
  const last = toolCalls(history.at(-1));
  const hitLimit = last.some(
    (call) => !call.outcome.ok && call.outcome.error.code === 'SPENDING_LIMIT_EXCEEDED',
  );
  const ordered = last.some((call) => call.outcome.ok && call.outcome.data.placed === true);
  const base =
    (hitLimit && isAffirmative(text)) || ordered || liftsLimit(text) ? { ...known, maxTotal: null } : known;
  return mergeConstraints(base, readConstraints(text));
}

const finishedCalls = ({ toolResults }: { toolResults: { toolName: string; output: unknown }[] }) =>
  toolResults.flatMap(({ toolName, output }): PastCall[] =>
    isToolOutcome(output) ? [{ tool: toolName, outcome: output }] : [],
  );

const questionAsked: StopCondition<ToolSet> = ({ steps }) =>
  steps
    .at(-1)
    ?.toolResults.some(
      (result) => result.toolName === 'ask_user' && isToolOutcome(result.output) && result.output.ok,
    ) ?? false;

export interface TurnInput {
  userId: string;
  conversationId: string;
  text: string;
  signal: AbortSignal;
}

/** Runs one chat turn and returns it as a stream the browser can render while it happens. */
export async function runTurn({ userId, conversationId, signal, ...input }: TurnInput): Promise<Response> {
  const text = plainText(input.text);
  const startedAt = Date.now();
  if ((await runsToday(userId)) >= DAILY_TURNS) {
    throw new AppError(
      'RATE_LIMITED',
      'You have reached the daily chat limit. The menu and cart still work.',
    );
  }

  const conversation = await openConversation(userId, conversationId, text);
  const history = await loadMessages(userId, conversationId);
  const [profile, cart, [lastOrder]] = await Promise.all([
    getProfile(userId),
    loadCart(userId),
    listOrders(userId, 1),
  ]);

  const constraints = nextConstraints(conversation.constraints, history, text);
  const shownId = lastConfirmationId(history);
  const pendingTotal = shownId ? await liveConfirmation(userId, shownId, cart) : null;
  const pending = shownId && pendingTotal !== null ? { id: shownId, total: pendingTotal } : null;
  const guard: TurnGuard = {
    userId,
    constraints,
    pendingConfirmationId: pending?.id ?? null,
    userSaidYes: isAffirmative(text),
    alreadyAsked: toolCalls(history.at(-1)).some((call) => call.tool === 'ask_user' && call.outcome.ok),
    usualBudget: profile.defaultBudget,
  };

  const language = replyLanguage([...history.filter((message) => message.role === 'user').map(textOf), text]);
  const ordering = asksToOrder(text);
  const state = stateBlock({
    ordering,
    declined: cart.lines.length > 0 && turnsDown(text),
    language,
    profile,
    cart,
    lastOrder: lastOrder ?? null,
    constraints,
    pending,
    now: new Date(),
  });
  const userMessage: StoredMessage = {
    id: generateId(),
    role: 'user',
    parts: [
      { type: 'text', text },
      { type: 'data-state', data: state },
    ],
  };
  await saveConstraints(conversationId, constraints);
  await saveMessage(conversationId, userMessage);

  const model = genieModel();
  const { token } = await issueToken({ userId, kind: 'genie', label: 'Genie' });
  const client = await createMCPClient({
    transport: { type: 'http', url: mcpInternalUrl(), headers: { Authorization: `Bearer ${token}` } },
  });

  try {
    const tools = await genieTools(client, guard);
    const messages = pruneMessages({
      messages: await convertToModelMessages<GenieMessage>(
        [...history.slice(-HISTORY_MESSAGES), userMessage],
        {
          tools,
          // A turn that was stopped mid-call left a call without a result. Models reject those.
          ignoreIncompleteToolCalls: true,
          convertDataPart: (part) => ({ type: 'text', text: part.data }),
        },
      ),
      reasoning: 'all',
      toolCalls: 'before-last-12-messages',
      emptyMessages: 'remove',
    });
    const confirmed = guard.userSaidYes ? pending : null;
    // Before any tool has run, everything the model could say about food would be made up.
    const ungrounded = toolCalls(history.at(-1)).length === 0;
    const clarify =
      ungrounded && cart.lines.length === 0 && nothingToActOn(text)
        ? await clarifyingQuestion({ userId, text, cart, language })
        : null;
    const insteadOfProse = async () => ({
      toolName: 'ask_user',
      args: await clarifyingQuestion({ userId, text, cart, language, offTopic: true }),
    });

    const result = streamText({
      model,
      instructions: SYSTEM_PROMPT,
      messages,
      tools,
      temperature: 0.2,
      maxOutputTokens: 900,
      maxRetries: 1,
      abortSignal: signal,
      stopWhen: [isStepCount(MAX_STEPS), questionAsked],
      prepareStep: ({ stepNumber, steps }) => {
        if (stepNumber === 0 && confirmed) {
          // A plain yes to a live preview has one meaning, so no model is asked what to do.
          return { model: directCall('place_order', { confirmation_id: confirmed.id }) };
        }
        if (stepNumber === 0 && clarify) return { model: directCall('ask_user', clarify) };
        if (stepNumber === 0 && ungrounded) return { model: requireTool(model, insteadOfProse) };
        // Always leave room for an answer in words.
        if (stepNumber === MAX_STEPS - 1) return { toolChoice: 'none' };
        const next = nextStep(steps.flatMap(finishedCalls), { text, ordering });
        if (next === 'preview') return { model: directCall('preview_order', {}) };
        return next === 'act' ? { model: requireTool(model) } : { toolChoice: 'auto' };
      },
      onError: ({ error }) => logger.error({ err: error, conversationId }, 'genie turn failed'),
    });

    let usage = { inputTokens: 0, outputTokens: 0, calls: 0, model: model.modelId };
    const stream = toUIMessageStream<ToolSet, GenieMessage>({
      stream: result.stream,
      sendReasoning: false,
      originalMessages: [...history, userMessage] as GenieMessage[],
      generateMessageId: generateId,
      messageMetadata: ({ part }) => {
        if (part.type === 'finish-step') usage.model = part.response.modelId;
        if (part.type === 'tool-call') usage.calls++;
        if (part.type !== 'finish') return undefined;
        usage = {
          ...usage,
          inputTokens: part.totalUsage.inputTokens ?? 0,
          outputTokens: part.totalUsage.outputTokens ?? 0,
        };
        return {
          model: usage.model,
          latencyMs: Date.now() - startedAt,
          toolCalls: usage.calls,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
        };
      },
      onError: () => 'Genie lost its train of thought. Please send that again.',
      onEnd: async ({ responseMessage, isAborted, finishReason }) => {
        try {
          if (responseMessage.parts.length > 0) await saveMessage(conversationId, responseMessage);
          await recordRun({
            userId,
            conversationId,
            model: usage.model,
            toolCalls: usage.calls,
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            latencyMs: Date.now() - startedAt,
            outcome: isAborted
              ? 'aborted'
              : finishReason && finishReason !== 'error'
                ? 'completed'
                : 'failed',
          });
        } finally {
          await client.close();
        }
      },
    });
    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    await client.close();
    throw error;
  }
}
