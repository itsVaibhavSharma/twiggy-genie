import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModelV4 } from '@ai-sdk/provider';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { wrapLanguageModel } from 'ai';
import { env } from '@/server/core/env';
import { AppError } from '@/server/core/errors';
import { logger } from '@/server/core/logger';

function createModel(spec: string): LanguageModelV4 | null {
  const [provider, ...rest] = spec.split('/');
  const id = rest.join('/');
  const config = env();
  switch (provider) {
    case 'local':
      return createOpenAICompatible({
        name: 'local',
        baseURL: config.LOCAL_LLM_BASE_URL,
        apiKey: config.LOCAL_LLM_API_KEY,
        includeUsage: true,
      })(id);
    case 'google':
      return config.GOOGLE_GENERATIVE_AI_API_KEY
        ? createGoogleGenerativeAI({ apiKey: config.GOOGLE_GENERATIVE_AI_API_KEY })(id)
        : null;
    case 'groq':
      return config.GROQ_API_KEY ? createGroq({ apiKey: config.GROQ_API_KEY })(id) : null;
    case 'openrouter':
      return config.OPENROUTER_API_KEY ? createOpenRouter({ apiKey: config.OPENROUTER_API_KEY })(id) : null;
    default:
      throw new Error(`Unknown model provider "${provider}" in GENIE_MODELS`);
  }
}

/** Tries `backup` when `primary` cannot be reached, is rate limited, or rejects the call. */
function withFailover(primary: LanguageModelV4, backup: LanguageModelV4): LanguageModelV4 {
  const switchOver = (error: unknown, signal: AbortSignal | undefined) => {
    if (signal?.aborted) throw error;
    logger.warn({ err: error, from: primary.modelId, to: backup.modelId }, 'model failed, switching');
  };
  return wrapLanguageModel({
    model: primary,
    middleware: {
      specificationVersion: 'v4',
      wrapStream: async ({ doStream, params }) => {
        try {
          return await doStream();
        } catch (error) {
          switchOver(error, params.abortSignal);
          return backup.doStream(params);
        }
      },
      wrapGenerate: async ({ doGenerate, params }) => {
        try {
          return await doGenerate();
        } catch (error) {
          switchOver(error, params.abortSignal);
          return backup.doGenerate(params);
        }
      },
    },
  });
}

/** The configured models as one, first choice first. Entries without an API key are skipped. */
export function genieModel(): LanguageModelV4 {
  const models = env()
    .GENIE_MODELS.map(createModel)
    .filter((model) => model !== null);
  const last = models.at(-1);
  if (!last) throw new AppError('MODEL_UNAVAILABLE', 'Genie has no language model configured.');
  return models.slice(0, -1).reduceRight((backup, primary) => withFailover(primary, backup), last);
}
