import type { UIMessage } from 'ai';

export interface TurnMetadata {
  model?: string;
  latencyMs?: number;
  toolCalls?: number;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * What was true when the user sent the message: cart, limits, pending confirmation. It is stored with the
 * message so that a later turn repeats the earlier prompt byte for byte and the model server can reuse it.
 */
export type TurnData = { state: string };

export type GenieMessage = UIMessage<TurnMetadata, TurnData>;
export type StoredMessage = Pick<GenieMessage, 'id' | 'role' | 'parts' | 'metadata'>;
