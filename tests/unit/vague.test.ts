import { describe, expect, it } from 'vitest';
import { nothingToActOn } from '@/server/genie/vague';
import intents from '../../data/intents.json';

describe('nothingToActOn', () => {
  it.each([
    'something nice',
    'make it two',
    "I'm hungry",
    'hi',
    'kuch accha khilao',
    'bhook lagi hai',
    'surprise me',
  ])('asks about "%s"', (text) => expect(nothingToActOn(text)).toBe(true));

  it.each([
    'something spicy',
    'my usual',
    'cheap dinner',
    'under 300',
    'kuch meetha',
    'no peanuts',
    'मुझे पनीर चाहिए',
    'track my order',
  ])('acts on "%s"', (text) => expect(nothingToActOn(text)).toBe(false));

  it('agrees with every sample intent', () => {
    for (const { text, expect: expected } of intents) {
      expect([text, nothingToActOn(text)]).toEqual([text, 'asks_clarifying_question' in expected]);
    }
  });
});
