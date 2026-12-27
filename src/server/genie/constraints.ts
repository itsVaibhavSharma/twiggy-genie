import type { Diet } from '@/lib/domain';
import { normaliseAllergens, strictestDiet } from '@/server/safety/policy';

/**
 * Reads the promises a user expects us to keep straight from their own words, without a model. Whatever
 * the model does with "no peanuts, under 300", these limits are attached to its tool calls by code.
 */

export interface ConversationConstraints {
  avoidAllergens: string[];
  diet: Diet | null;
  /** Limit on the whole order, in rupees. */
  maxTotal: number | null;
}

export const NO_CONSTRAINTS: ConversationConstraints = { avoidAllergens: [], diet: null, maxTotal: null };

/** Words that unambiguously name an allergen. Foods such as "paneer" only count next to "allergic". */
const PLAIN =
  'peanuts?|groundnuts?|moongfali|mungfali|tree ?nuts?|nuts?|cashews?|kaju|almonds?|badam|dairy|milk|lactose|doodh|gluten|wheat|soya?|soybeans?|eggs?|anda|shellfish|prawns?|shrimps?|crabs?';
const LIST = `(?:${PLAIN})(?:\\s*(?:,|and|or|&|aur|ya)\\s*(?:no\\s+)?(?:${PLAIN}))*`;

const AVOID_PATTERNS: readonly RegExp[] = [
  new RegExp(
    `\\b(?:no|without|avoid|avoiding|bina|minus|skip(?: the)?|can'?t (?:eat|have)|cannot (?:eat|have)|don'?t (?:eat|have))\\s+(?:any\\s+)?(${LIST})\\b`,
    'gi',
  ),
  new RegExp(`\\b(${LIST})[\\s-]*(?:free|allergy|allergic|allergies|se allergy|mat dalna|nahi+n?)\\b`, 'gi'),
];
/** After "allergic to", anything goes, including things the catalogue has no label for. */
const ALLERGIC_TO =
  /\b(?:allergic|allergy|allergies|intolerant|intolerance)\s+(?:to|from|hai|:)\s*([^.!?;]+)/gi;
const STOP_WORDS = new Set(
  'so please and but i am im want order get me the a an any all to of with is my for something food very severely'.split(
    ' ',
  ),
);

function splitList(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\s*(?:,|\band\b|\bor\b|&|\baur\b|\bya\b|\bno\b)\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function readAllergens(text: string): string[] {
  const found: string[] = [];
  for (const pattern of AVOID_PATTERNS) {
    for (const match of text.matchAll(pattern)) found.push(...splitList(match[1] ?? ''));
  }
  for (const match of text.matchAll(ALLERGIC_TO)) {
    for (const [index, item] of splitList(match[1] ?? '').entries()) {
      const phrase = item.split(/\s+/);
      const name = phrase
        .filter((word) => !STOP_WORDS.has(word))
        .slice(0, 2)
        .join(' ');
      // "allergic to soy, get me noodles": only the first item may be an unknown word.
      const recognised = new RegExp(`^(?:${PLAIN})$`).test(name);
      if (recognised || (index === 0 && phrase.length <= 3 && name)) found.push(name);
      else if (index === 0 && phrase[0]) found.push(phrase[0]);
    }
  }
  return normaliseAllergens(found);
}

function readDiet(text: string): Diet | null {
  if (/\bjain\b/i.test(text)) return 'jain';
  if (/\b(eggetarian|i eat eggs? but (?:no|not) (?:meat|chicken))\b/i.test(text)) return 'eggetarian';
  // "I'm not vegetarian" and "non-vegetarian" must not tighten anything.
  if (/\b(?:non|not|isn'?t|nahi+n?)[\s-]*(?:a\s+)?veg/i.test(text)) return null;
  if (/\b(?:i'?m|i am|we are|we'?re|main|hum)\s+(?:a\s+|pure\s+)*(?:veg|vegetarians?)\b/i.test(text))
    return 'veg';
  if (/\b(?:pure veg|only veg|veg only|strictly veg(?:etarian)?|shakahari)\b/i.test(text)) return 'veg';
  return null;
}

const NOT_MONEY = String.raw`(?!\s*(?:min|mins|minutes?|hrs?|hours?|km|kms|people|persons?|stars?|%|cal|kcal))`;
const PER_HEAD =
  /^\s*(?:₹|rs\.?|rupees|bucks)?\s*(?:each|apiece|per\s+(?:person|head|plate|dish|item)|a\s+head|\/\s*(?:person|head))/i;
const LIMIT_BEFORE = new RegExp(
  String.raw`\b(?:under|below|less than|within|up ?to|max(?:imum)?(?: of)?|(?:not|no) more than|at most|budget(?: of| is| hai)?|limit(?: of| is)?)\s*:?\s*(?:₹|rs\.?|inr|rupees)?\s*(\d[\d,]*(?:\.\d+)?)(k)?\b${NOT_MONEY}`,
  'gi',
);
const LIMIT_AFTER =
  /(\d[\d,]*)(k)?\s*(?:₹|rs\.?|rupees|rupay[ae]|rupaiye|bucks)?\s*(?:ke\s+(?:andar|under|neeche|niche)|se\s+kam|tak|max\b)/gi;
/** Smaller numbers in this position are portions or ratings, not a food budget. */
const SMALLEST_BUDGET = 30;

function readMaxTotal(text: string): number | null {
  let limit: number | null = null;
  for (const pattern of [LIMIT_BEFORE, LIMIT_AFTER]) {
    for (const match of text.matchAll(pattern)) {
      if (PER_HEAD.test(text.slice(match.index + match[0].length))) continue;
      const amount = Number((match[1] ?? '').replaceAll(',', '')) * (match[2] ? 1000 : 1);
      if (amount >= SMALLEST_BUDGET) limit = Math.floor(amount);
    }
  }
  return limit;
}

const LIFTS_LIMIT =
  /\b(?:forget|ignore|drop|remove|skip|lift|scrap)\s+(?:about\s+)?(?:the|my|that)?\s*(?:\w+\s+)?(?:limit|budget|cap)\b|\bno\s+(?:\w+\s+)?(?:limit|cap)\b|\b(?:limit|budget|price|money)\s+(?:does\s?n[o']?t|is\s?n[o']?t|is not|does not|no longer)\s+(?:matter|an? (?:issue|problem))|\b(?:any|whatever)\s+(?:the\s+)?(?:price|budget|cost)\b|\b(?:limit|budget)\s+(?:hatao|chhodo|chodo|bhool jao|ki (?:chinta|tension) (?:nahi|mat))|\bkoi (?:limit|budget) nahi/i;

/** "forget the limit": the user takes their own number back. Diet and allergens can never be lifted here. */
export const liftsLimit = (text: string) => LIFTS_LIMIT.test(text);

export function readConstraints(text: string): ConversationConstraints {
  return { avoidAllergens: readAllergens(text), diet: readDiet(text), maxTotal: readMaxTotal(text) };
}

/** Allergens and diet accumulate. The spending limit follows the latest number the user gave. */
export function mergeConstraints(
  known: ConversationConstraints,
  added: ConversationConstraints,
): ConversationConstraints {
  return {
    avoidAllergens: [...new Set([...known.avoidAllergens, ...added.avoidAllergens])].sort(),
    diet: added.diet ? strictestDiet(added.diet, known.diet) : known.diet,
    maxTotal: added.maxTotal ?? known.maxTotal,
  };
}

const HESITATION =
  /\?|\b(?:no|nope|not|dont|don't|wait|stop|cancel|but|instead|change|swap|replace|remove|add|make it|except|without|later|hold on|nahi+n?|mat|ruko|badlo|hatao)\b|नहीं|मत|रुको/i;
const AGREEMENT =
  /^(?:(?:oh|great|cool|nice|perfect|alright|ok|okay|hmm|ji|genie|please)[\s,.!]+)*(?:yes|yeah|yep|yup|yess+|ya|y|haan+|haa+n?|han|ha|ji|ok|okay|k|sure|confirm(?:ed)?|absolutely|definitely|correct|perfect|done|go ahead|go for it|do it|place (?:it|the order|my order|order)|order it|book it|proceed|sounds good|looks good|theek hai|thee?k h|thik hai|kar do|kardo|krdo|bilkul|chalega|👍|✅|हाँ|हां|जी|ठीक है|कर दो)(?=$|[\s,.!👍✅])/iu;

/**
 * Whether a message is a plain yes. Deliberately narrow: "yes but make it two" is not consent to the cart
 * that was shown. A false negative costs one more question, a false positive costs money.
 */
export function isAffirmative(text: string): boolean {
  const message = text.trim();
  return message.split(/\s+/).length <= 12 && !HESITATION.test(message) && AGREEMENT.test(message);
}
