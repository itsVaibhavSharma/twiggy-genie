import type { LanguageModelV4, LanguageModelV4StreamPart, LanguageModelV4ToolCall } from '@ai-sdk/provider';
import { generateId, wrapLanguageModel } from 'ai';

export interface FallbackCall {
  toolName: string;
  args: Record<string, unknown>;
}

/** Room for any of our tool calls, and little enough that a model that ignores the rule fails fast. */
const MAX_TOKENS = 300;

/**
 * A model that must call a tool in this step. Providers promise that, but a small model can still write
 * prose until it runs out of tokens, and the SDK then fails the whole turn. So the promise is kept here.
 *
 * With a `fallback`, whatever the model says in this step is dropped and, if it made no call, the fallback
 * is called instead. Without one, the text is let through and simply ends the turn.
 */
export function requireTool(model: LanguageModelV4, fallback?: () => Promise<FallbackCall>): LanguageModelV4 {
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: 'v4',
      transformParams: async ({ params }) => ({
        ...params,
        toolChoice: { type: 'required' },
        maxOutputTokens: Math.min(params.maxOutputTokens ?? MAX_TOKENS, MAX_TOKENS),
      }),
      wrapStream: async ({ doStream }) => {
        const result = await doStream();
        return fallback ? { ...result, stream: result.stream.pipeThrough(callOrFallback(fallback)) } : result;
      },
    },
  });
}

function callOrFallback(fallback: () => Promise<FallbackCall>) {
  let called = false;
  return new TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart>({
    async transform(part, controller) {
      if (part.type === 'text-start' || part.type === 'text-delta' || part.type === 'text-end') return;
      if (part.type === 'tool-call') called = true;
      if (part.type !== 'finish' || called || part.finishReason.unified === 'error') {
        controller.enqueue(part);
        return;
      }
      const { toolName, args } = await fallback();
      const call: LanguageModelV4ToolCall = {
        type: 'tool-call',
        toolCallId: generateId(),
        toolName,
        input: JSON.stringify(args),
      };
      controller.enqueue(call);
      controller.enqueue({ ...part, finishReason: { unified: 'tool-calls', raw: part.finishReason.raw } });
    },
  });
}
