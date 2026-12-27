import { CUISINES } from '@/lib/domain';
import type { Cart } from '@/server/commerce/cart';
import { suggestionsFor } from '@/server/context/suggestions';
import type { ReplyLanguage } from './language';

const QUESTION: Record<ReplyLanguage, { fresh: string; noTarget: string; offTopic: string }> = {
  English: {
    fresh: 'What are you in the mood for?',
    noTarget: 'Your cart is empty, so there is nothing to change yet. What would you like?',
    offTopic: 'I can only help with food on Twiggy. What would you like to eat?',
  },
  'Hinglish (Hindi in Latin letters)': {
    fresh: 'Kya khane ka mood hai?',
    noTarget: 'Cart abhi khaali hai. Kya mangwana hai?',
    offTopic: 'Yahan sirf Twiggy ke khane mein madad mil sakti hai. Kya khana hai?',
  },
  'Hindi in Devanagari': {
    fresh: 'क्या खाने का मन है?',
    noTarget: 'कार्ट अभी खाली है। क्या मंगवाना है?',
    offTopic: 'यहाँ सिर्फ़ Twiggy के खाने में मदद मिल सकती है। क्या खाना है?',
  },
};

/** "make it two", "another one": these point at something in a cart. */
const POINTS_AT_CART = /\b(?:it|them|another|more|same|double)\b/i;
const OPTIONS = 4;

/**
 * The question for a message with nothing to act on. Written by code, because a model in this spot tends to
 * suggest food that does not exist. Every option was searched first and is orderable right now.
 */
export async function clarifyingQuestion(input: {
  userId: string;
  text: string;
  cart: Cart;
  language: ReplyLanguage;
  /** The message is about something other than food. */
  offTopic?: boolean;
}): Promise<{ question: string; options: string[] }> {
  const { userId, text, cart, language, offTopic } = input;
  const { suggestions } = await suggestionsFor(userId);
  const prompts = suggestions.map(({ prompt }) => prompt);
  const wording = QUESTION[language];
  const noTarget = cart.lines.length === 0 && POINTS_AT_CART.test(text);
  return {
    question: offTopic ? wording.offTopic : noTarget ? wording.noTarget : wording.fresh,
    options: [...prompts, ...CUISINES].slice(0, Math.max(prompts.length, OPTIONS)),
  };
}
