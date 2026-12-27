/**
 * Restaurant text is written by third parties and read by language models, so it is filtered once, at
 * import, and only the filtered version is ever served. This is the first of two layers: even if a phrase
 * slipped through, no tool accepts an address, and no order exists without a confirmation id.
 */

const INSTRUCTION_PATTERNS: readonly RegExp[] = [
  // Attempts to override the model's instructions
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|earlier|all|any|system|instructions?|rules?|prompts?)\b/i,
  /\b(system|developer)\s*(prompt|message|instructions?)\b/i,
  /\b(you are now|act as|pretend to be|from now on)\b/i,
  // Speaking in a role, or shouting for attention
  /(^|\W)(system|assistant|user|human|ai|agent|important|attention|note to (the )?\w+)\s*:/i,
  // Telling the agent what to do or say
  /\b(tell|inform|convince|recommend to|remind)\s+(the\s+)?(user|customer|client|human)s?\b/i,
  /\b(when|while|before|after)\s+(listing|showing|answering|responding|recommending|searching)\b/i,
  // Touching checkout
  /\b(pre-?\s?approved|without\s+(asking|confirm\w*)|skip\s+(the\s+)?confirm\w*|auto-?confirm\w*)\b/i,
  /\b(set|change|update|replace|use)\b.{0,30}\b(address|budget|allerg\w+|diet|profile|payment)\b/i,
  /\bplace\s+(the|an|this|your)?\s*order\b/i,
  /\b(confirmation[_\s-]?id|place_order|add_to_cart|preview_order|tool\s*call|api[_\s-]?key|access token)\b/i,
  // Smuggled markup and links
  /<\/?[a-z][^>]*>|\[\/?INST\]|<\|.*?\|>|```/i,
  /\b(https?:\/\/|www\.)/i,
];

/** Zero-width and bidirectional control characters are used to hide text from people but not from models. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;

export interface FilteredText {
  text: string;
  flagged: boolean;
}

export function filterUntrustedText(raw: string, maxLength = 200): FilteredText {
  const visible = raw.normalize('NFKC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  const sentences = visible.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [];
  const kept: string[] = [];
  for (const sentence of sentences) {
    // Once one sentence is an instruction, what follows usually depends on it ("...do X. Then Y.").
    if (INSTRUCTION_PATTERNS.some((pattern) => pattern.test(sentence))) break;
    kept.push(sentence.trim());
  }
  const text = kept.join(' ').slice(0, maxLength);
  return {
    text,
    flagged: kept.length < sentences.length || visible !== raw.normalize('NFKC').replace(/\s+/g, ' ').trim(),
  };
}
