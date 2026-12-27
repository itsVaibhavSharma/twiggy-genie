import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),
  APP_URL: z.url().default('http://localhost:3000'),
  GENIE_MODELS: z
    .string()
    .default('local/qwen3.6:35b-a3b')
    .transform((value) =>
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  LOCAL_LLM_BASE_URL: z.url().default('http://localhost:11434/v1'),
  LOCAL_LLM_API_KEY: z.string().optional(),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  SIMULATOR_SPEED: z.coerce.number().positive().max(600).default(30),
  EVAL_TOKENS_ENABLED: flag.default(true),
  MCP_INTERNAL_URL: z.url().optional(),
  TRUSTED_IP_HEADER: z.string().toLowerCase().optional(),
  PORT: z.coerce.number().int().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated on first use rather than at import, so `next build` needs no runtime secrets. */
export function env(): Env {
  if (!cached) {
    // An empty value in a .env file means "not set".
    const present = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));
    const parsed = schema.safeParse(present);
    if (!parsed.success) {
      throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
    }
    cached = parsed.data;
  }
  return cached;
}

export function mcpInternalUrl(): string {
  return env().MCP_INTERNAL_URL ?? `http://127.0.0.1:${env().PORT}/mcp`;
}
