import type { UIMessage } from 'ai';

export interface TurnMetadata {
  model?: string;
  latencyMs?: number;
  toolCalls?: number;
  inputTokens?: number;
  outputTokens?: number;
}

export type GenieMessage = UIMessage<TurnMetadata>;
export type StoredMessage = Pick<GenieMessage, 'id' | 'role' | 'parts' | 'metadata'>;
