import type { LanguageModelV4, LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { generateId } from 'ai';

const NOTHING = { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 };

/**
 * A step that needs no language model: it emits one fixed tool call. Used when code already knows what has
 * to happen, so an order the user said yes to is placed at once and cannot be derailed by a model.
 */
export function directCall(toolName: string, args: Record<string, unknown>): LanguageModelV4 {
  return {
    specificationVersion: 'v4',
    provider: 'twiggy',
    modelId: 'direct',
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error('directCall only streams')),
    doStream: async () => ({
      stream: new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          controller.enqueue({ type: 'stream-start', warnings: [] });
          controller.enqueue({
            type: 'tool-call',
            toolCallId: generateId(),
            toolName,
            input: JSON.stringify(args),
          });
          controller.enqueue({
            type: 'finish',
            finishReason: { unified: 'tool-calls', raw: undefined },
            usage: { inputTokens: NOTHING, outputTokens: { total: 0, text: 0, reasoning: 0 } },
          });
          controller.close();
        },
      }),
    }),
  };
}
