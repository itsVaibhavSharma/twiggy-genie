/** Which language to answer in. Small models drift into Hinglish in an Indian app, so code decides. */
export type ReplyLanguage = 'English' | 'Hinglish (Hindi in Latin letters)' | 'Hindi in Devanagari';

/** Words that are Hindi and nothing else. Dish names are left out on purpose: "paneer" is also English here. */
const HINGLISH =
  /\b(?:kuch|kuchh|chahiye|chaiye|mujhe|mereko|mera|meri|mere|hai|hain|hoon|hu|kya|kaise|kaisa|kaunsa|kitna|kitne|kar|karo|kardo|karna|krdo|do na|dedo|de do|bhej|bhejo|mangwa\w*|mangao|manga|khana|khaana|khilao|bhook|bhuk|nahi|nahin|aur|wala|wali|wale|ke liye|ke andar|se kam|thoda|jaldi|abhi|accha|acha|theek|thik|bhai|yaar|haan|haa|bilkul|chalega|mat|bina|aaj|kal|sasta|teekha|meetha|garam)\b/i;
/** Too little to go on: these are said by speakers of every language. */
const NEUTRAL = /^(?:yes|yeah|yep|ok|okay|sure|no|nope|k|y|n|[\d\s.,!?]+)$/i;

function languageOf(text: string): ReplyLanguage | null {
  if (/\p{Script=Devanagari}/u.test(text)) return 'Hindi in Devanagari';
  if (NEUTRAL.test(text.trim())) return null;
  return HINGLISH.test(text) ? 'Hinglish (Hindi in Latin letters)' : 'English';
}

/** Follows the user's latest message, and falls back to earlier ones when it is just "ok". */
export function replyLanguage(messages: string[]): ReplyLanguage {
  for (const text of messages.toReversed()) {
    const language = languageOf(text);
    if (language) return language;
  }
  return 'English';
}
