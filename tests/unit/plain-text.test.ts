import { describe, expect, it } from 'vitest';
import { plainText } from '@/lib/plain-text';
import { isAffirmative } from '@/server/genie/consent';
import { readConstraints } from '@/server/genie/constraints';

describe('text typed on a phone', () => {
  it('means the same with curly quotes', () => {
    expect(readConstraints(plainText('I can’t eat peanuts')).avoidAllergens).toEqual(['peanut']);
    expect(isAffirmative(plainText('ok don’t'))).toBe(false);
    expect(plainText('“ok”\u00A0go\u200B')).toBe('"ok" go');
  });

  it('leaves Hindi and rupees alone', () => {
    expect(plainText('मुझे ₹200 का पनीर चाहिए')).toBe('मुझे ₹200 का पनीर चाहिए');
  });
});
