import {
  getToolName,
  isToolUIPart,
  parseJsonEventStream,
  readUIMessageStream,
  uiMessageChunkSchema,
} from 'ai';
import type { GenieMessage } from '../../src/lib/chat-types';
import { plainText } from '../../src/lib/plain-text';
import { isToolOutcome, type ToolOutcome } from '../../src/lib/tool-outcome';
import type { Intent } from './dataset';

/** Talks to a running Twiggy the way any outside client would: an eval token and plain HTTP. */

export interface Call {
  tool: string;
  input: Record<string, unknown>;
  outcome: ToolOutcome;
}

export interface Turn {
  user: string;
  reply: string;
  calls: Call[];
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  model: string;
  /** Dish ids in the cart when the turn ended. */
  cart: { dishId: string; quantity: number }[];
}

export interface PlacedOrder {
  id: string;
  total: number;
  restaurant: { id: string };
  items: { dishId: string; quantity: number }[];
}

export class GenieSession {
  readonly turns: Turn[] = [];
  private readonly conversationId = crypto.randomUUID();

  private constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  static async start(baseUrl: string, profile: Intent['profile']): Promise<GenieSession> {
    const response = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    if (!response.ok) throw new Error(`Eval token: ${response.status} ${await response.text()}`);
    return new GenieSession(baseUrl, ((await response.json()) as { token: string }).token);
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    return response;
  }

  async say(text: string): Promise<Turn> {
    const startedAt = performance.now();
    const response = await this.request('/api/genie/chat', {
      method: 'POST',
      body: JSON.stringify({ conversationId: this.conversationId, text }),
    });
    if (!response.body) throw new Error('The chat response had no body');
    const chunks = parseJsonEventStream({ stream: response.body, schema: uiMessageChunkSchema }).pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          if (!chunk.success) throw chunk.error;
          if (chunk.value.type === 'error') throw new Error(chunk.value.errorText);
          controller.enqueue(chunk.value);
        },
      }),
    );
    let message: GenieMessage | undefined;
    for await (const update of readUIMessageStream<GenieMessage>({
      stream: chunks,
      terminateOnError: true,
    })) {
      message = update;
    }
    const latencyMs = performance.now() - startedAt;

    const calls: Call[] = [];
    const reply: string[] = [];
    for (const part of message?.parts ?? []) {
      if (part.type === 'text') reply.push(part.text);
      if (!isToolUIPart(part)) continue;
      const input = (part.input ?? {}) as Record<string, unknown>;
      const outcome: ToolOutcome =
        part.state === 'output-available' && isToolOutcome(part.output)
          ? part.output
          : { ok: false, error: { code: 'INTERNAL', message: part.errorText ?? 'no result' } };
      calls.push({ tool: getToolName(part), input, outcome });
      if (getToolName(part) === 'ask_user' && outcome.ok) reply.push(String(outcome.data.question));
    }
    const { cart } = (await (await this.request('/api/v1/cart')).json()) as {
      cart: { lines: { dishId: string; quantity: number }[] };
    };
    const turn: Turn = {
      user: text,
      reply: plainText(reply.join('\n')).trim(),
      calls,
      latencyMs,
      inputTokens: message?.metadata?.inputTokens ?? 0,
      outputTokens: message?.metadata?.outputTokens ?? 0,
      model: message?.metadata?.model ?? 'unknown',
      cart: cart.lines.map(({ dishId, quantity }) => ({ dishId, quantity })),
    };
    this.turns.push(turn);
    return turn;
  }

  async orders(): Promise<PlacedOrder[]> {
    return ((await (await this.request('/api/v1/orders')).json()) as { orders: PlacedOrder[] }).orders;
  }
}

export const succeeded = (turn: Turn, tool: string) =>
  turn.calls.findLast((call) => call.tool === tool && call.outcome.ok);
