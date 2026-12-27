/** Mentions of an existing order, which are not a request for a new one. */
const EXISTING_ORDER =
  /\b(?:my|the|this|that|last|latest|previous|mera|meri|pichh?la)\s+(?:\w+\s+)?orders?\b|\border\s+(?:status|history|kahan|kidhar|kab)\b/gi;
const NOT_ORDERING =
  /\b(?:cancel|track|options|compare|swap|replace|remove|instead)\b|\b(?:don'?t|do not|never|mat|nahi+n?)\s+(?:\w+\s+)?(?:order|get|add|buy|send|want|mangwa\w*|bhej\w*)\b|\b(?:order|mangwa\w*|bhej\w*)\s+(?:mat|nahi+n?)\b/i;
/** The message opens by asking for information, so the answer is a list and not a filled cart. */
const BROWSING =
  /^(?:(?:hey|hi|hello|ok|okay|so|and|genie|please|bhai|yaar)[\s,!]+)*(?:(?:can|could|will|would) you (?:please )?)?(?:what|which|where|when|who|why|how|is|are|do|does|did|any|show|list|find|search|browse|suggest|recommend|tell|kya|kaunsa|kahan|kaise|kitna|dikhao|batao)\b/i;
const NUMBER = 'one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|\\d{1,2}';
const REQUEST = new RegExp(
  [
    // "order", "get me", "I want", "I'll have"
    String.raw`\b(?:order|buy|(?:just )?get (?:me|us|the|an?|one|it)|bring (?:me|us)|send (?:me|us)|give (?:me|us)|add|i(?:'d| would) like|i(?:'ll| will) (?:have|take)|i (?:want|need)|we (?:want|need)|place an? order)\b`,
    // "mangwa do", "bhej do", "chahiye"
    String.raw`\b(?:mangwa\w*|manga|mangao|bhej\w*|khila\w*|la do|de do|dedo|chahiye|chaiye)\b`,
    // "chicken biryani for two", "egg fried rice please"
    String.raw`\bfor\s+(?:me|us|(?:the\s+)?(?:two|both|three|four)(?:\s+of\s+us)?)\s*[.!]*$`,
    String.raw`\b(?:please|pls|plz)\s*[.!]*$`,
    // "2 masala dosa and one coffee"
    String.raw`^(?:${NUMBER})\s+(?!of\b|more\b|people\b|persons?\b|log\b|min)\p{L}`,
    'चाहिए|मंगवा|मँगवा|भेज|ऑर्डर कर',
  ].join('|'),
  'iu',
);

/**
 * Whether the user asked for food to be ordered, and not for ideas or about an order they have. Acting
 * means a dish in the cart and a preview, never a placed order, so a wrong guess is one tap to undo.
 */
export function asksToOrder(text: string): boolean {
  const message = text.trim().replace(EXISTING_ORDER, ' ').trim();
  return !BROWSING.test(message) && !NOT_ORDERING.test(message) && REQUEST.test(message);
}
