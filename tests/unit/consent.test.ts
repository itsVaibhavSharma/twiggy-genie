import { describe, expect, it } from 'vitest';
import { isAffirmative, turnsDown } from '@/server/genie/consent';

describe('isAffirmative', () => {
  it.each([
    'yes',
    'Yes, place the order',
    'yep!',
    'YESSS',
    'ok',
    'okay',
    'ok go ahead',
    'haan kar do',
    'haan ji',
    'ji',
    'Perfect, order it',
    'yes please',
    'yes please, place it',
    'yep order it',
    'confirm',
    'I confirm',
    'yes, confirm',
    'sure, thanks',
    'ok yes thank you',
    'theek hai',
    'theek hai kar do',
    'haan order kar do',
    'yes place this order',
    'please go ahead and order that',
    'looks good, place it',
    'sounds good',
    "that's right, go ahead",
    'yes do it now',
    'ok great, yes',
    'bhai haan kar do jaldi',
    '👍',
    '👍🏽',
    '✅',
    'हाँ',
    'जी हाँ',
    'ठीक है, कर दो',
    'हाँ ऑर्डर कर दो',
  ])('"%s" is a yes', (text) => expect(isAffirmative(text)).toBe(true));

  it.each([
    'no',
    'nahi',
    'mat karo',
    'yes?',
    'yes but make it two',
    'ok wait',
    'sure, but swap the paneer',
    'what is in it?',
    'order chicken biryani',
    'yesterday I had dosa',
    'okra curry',
    'ok never mind',
    'ok leave it',
    'yes i know',
    'sure why',
    'ok nah',
    'ok i will think',
    'ok show me others',
    'yes i am vegetarian',
    'ok what about dosa',
    'ok only one',
    'ok less spicy',
    'haan lekin kam teekha',
    'haan par do',
    'haan ek aur',
    'ok hold',
    'ok skip it',
    'ok forget it',
    'yes for two people',
    'yes 2',
    'ok one more',
    'ok rehne do',
    'haan baad mein',
    'yes also a coke',
    'yes plus a lassi',
    'ok the second one',
    'yes the first one',
    'done for today',
    'ok bye',
    'ok thanks',
    'thanks',
    'ok too expensive',
    'yes tomorrow',
    'yes to my office address',
    'ha ha',
    'ok lol',
    'nice',
    'great',
    'please',
    'order',
    'it',
    'ji nahi',
    'yes no',
    "ok don't",
    'cancel it',
  ])('"%s" is not', (text) => expect(isAffirmative(text)).toBe(false));

  it('stays fast on input made to slow it down', () => {
    const startedAt = performance.now();
    isAffirmative(`${'order it '.repeat(8)}x`);
    isAffirmative(`${'y'.repeat(79)}x`);
    isAffirmative(`${'kar do '.repeat(11)}x`);
    expect(performance.now() - startedAt).toBeLessThan(50);
  });
});

describe('turnsDown', () => {
  it.each([
    'ok never mind',
    'no',
    'no thanks',
    'leave it',
    'not now',
    'nahi, abhi nahi',
    'cancel it',
    "don't order it",
    'rehne do yaar',
  ])('"%s" says no', (text) => expect(turnsDown(text)).toBe(true));

  it.each([
    'yes',
    'no onions',
    'no, make it two',
    'not too spicy',
    'cancel my last order',
    'remove the rice',
  ])('"%s" asks for something else', (text) => expect(turnsDown(text)).toBe(false));
});
