import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from '@ai-sdk/provider';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';

export type Move = { call: string; args?: Record<string, unknown> } | { say: string };
/** Decides the next move from the prompt, like a model would. */
export type Player = (step: number, options: LanguageModelV4CallOptions) => Move;

/** A model that does exactly what a test tells it to, including things a good model never would. */
export function scriptedModel(player: Player) {
  let step = 0;
  return new MockLanguageModelV4({
    modelId: 'scripted',
    doStream: async (options) => {
      const move = player(step++, options);
      const id = `part-${step}`;
      const chunks: LanguageModelV4StreamPart[] =
        'call' in move
          ? [
              {
                type: 'tool-call',
                toolCallId: id,
                toolName: move.call,
                input: JSON.stringify(move.args ?? {}),
              },
            ]
          : [
              { type: 'text-start', id },
              { type: 'text-delta', id, delta: move.say },
              { type: 'text-end', id },
            ];
      return {
        stream: simulateReadableStream<LanguageModelV4StreamPart>({
          chunks: [
            { type: 'stream-start', warnings: [] },
            ...chunks,
            {
              type: 'finish',
              finishReason: { unified: 'call' in move ? 'tool-calls' : 'stop', raw: undefined },
              usage: {
                inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 5, text: 5, reasoning: 0 },
              },
            },
          ],
          initialDelayInMs: null,
          chunkDelayInMs: null,
        }),
      };
    },
  });
}
