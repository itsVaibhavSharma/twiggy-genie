/**
 * Whether a message is a plain yes to the preview on screen. This is the one reading that spends money, so
 * it lists what agreement looks like and refuses everything else: every word has to be part of agreeing.
 * Looking for signs of doubt instead can never be complete, and "ok never mind" would place an order.
 *
 * A false negative costs one more question. A false positive costs a meal.
 */

/** Clear agreement, with or without anything else around it. */
const YES = String.raw`y+e+s+|yeah+|yep|yup|ya|y|haa*n+(?: ?ji)?|haa+|ji(?: haa*n)?|sure|absolutely|definitely|of course|bilkul|chalega|proceed|(?:i )?(?:confirm|agree)(?:ed)?|(?:that'?s |all )(?:right|correct|fine|good)|correct|(?:sounds|looks) (?:good|great|perfect|right)|go (?:ahead|for it)|do it|(?:please )?(?:place|book|order|confirm) (?:it|this|that|(?:the|my|this|that) order|order)|(?:order )?(?:place |confirm )?(?:kar ?do|krdo|kar ?dijiye)|th[ei]+k (?:hai|h)|👍\p{EMod}?|✅|हाँ|हां|जी|बिल्कुल|ठीक है|(?:ऑर्डर )?कर दो|कर दीजिए`;
/** Agreement on its own ("ok"), but not beside a thank-you: "ok thanks" may just as well end the conversation. */
const MILD = 'ok(?:ay)?|k|alright|perfect|done';
const THANKS = 'thanks?(?: you)?|thx|ty|shukriya|dhanyava?a?d|धन्यवाद|शुक्रिया';
const FILLER =
  "please|pls|plz|great|cool|nice|good|genie|bhai|yaar|now|abhi|then|just|and|so|oh|hmm+|well|right away|jaldi(?: se)?|quickly|for me|for us|order|it|this|that|the|let'?s|प्लीज़|प्लीज|अभी";

const GAP = String.raw`[\s,.!;:-]*`;
const word = (pattern: string) => String.raw`(?:${pattern})(?![\p{L}\p{M}\d'])`;
const AGREES = new RegExp(
  `^${GAP}(?:${word(`(?<yes>${YES})|(?<mild>${MILD})|${THANKS}|${FILLER}`)}${GAP})+$`,
  'iu',
);
const CLEAR_YES = new RegExp(`(?<![\\p{L}\\p{M}\\d'])${word(YES)}`, 'iu');
const MILD_YES = new RegExp(`(?<![\\p{L}\\p{M}\\d'])${word(MILD)}`, 'iu');
const GIVES_THANKS = new RegExp(`(?<![\\p{L}\\p{M}\\d'])${word(THANKS)}`, 'iu');

const LONGEST = 80;

export function isAffirmative(text: string): boolean {
  const message = text.trim();
  if (message.length > LONGEST || !AGREES.test(message)) return false;
  return CLEAR_YES.test(message) || (MILD_YES.test(message) && !GIVES_THANKS.test(message));
}

const TURNS_DOWN =
  /^(?:(?:oh|ok(?:ay)?|actually|hmm+|sorry|genie|bhai|yaar)[\s,.!]+)*(?:no+|nope|nah|never ?mind|leave it|forget (?:it|about it)|skip it|drop it|not (?:now|today|yet)|maybe later|later|cancel(?: (?:it|that|this))?|don'?t(?: (?:order|place)(?: (?:it|that|this))?)?|nahi+n?|mat karo|rehne do|chhodo|chodo|baad mein|नहीं|रहने दो)(?:[\s,.!]+(?:thanks|thank you|thx|please|genie|bhai|yaar|now|abhi|nahi+n?|it|no))*[\s,.!]*$/iu;

/** Whether a message only says no to the preview, and asks for nothing else. */
export const turnsDown = (text: string) => TURNS_DOWN.test(text.trim());
