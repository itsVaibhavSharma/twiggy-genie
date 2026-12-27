import { type ConversationConstraints, readConstraints } from './constraints';

/** Words that carry a wish but nothing to search on, in English and Hinglish. */
const FILLER = new Set(
  `a an the i im i'm am is are me my we us you your it its it's this that these those one ones thing things to of in on
  for from with and or so please pls hey hi hello genie bro bhai yaar namaste
  want wanna need would like could can get give show find bring send order buy have eat eating feel feeling make do add
  some something anything whatever any more another again same surprise recommend suggest choose pick help
  nice good great tasty yummy delicious yum amazing best interesting special different new food meal dish dishes khana
  hungry starving starved craving very really so much now today right just
  two three four five six ten double both 2 3 4 5 6 10
  kuch kuchh mujhe mereko hume chahiye chaiye accha acha achha badhiya mast bhook bhuk lagi lag rahi raha hai hain hu hoon
  khana khaana khilao khila do de dedo dena bhej bhejo mangwa mangwao mangana order karna karo kardo kar batao bata`
    .split(/\s+/)
    .filter(Boolean),
);

const hasLimits = ({ avoidAllergens, diet, maxTotal }: ConversationConstraints) =>
  avoidAllergens.length > 0 || diet !== null || maxTotal !== null;

/**
 * Whether a message gives nothing at all to act on, such as "something nice" or "make it two" with no cart.
 * Then asking is the only honest move and code insists on it. Everything else is the model's call.
 */
export function nothingToActOn(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}\p{M}\d']+/gu) ?? [];
  return words.every((word) => FILLER.has(word)) && !hasLimits(readConstraints(text));
}
