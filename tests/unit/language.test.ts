import { expect, it } from 'vitest';
import { replyLanguage } from '@/server/genie/language';

it.each([
  [['I want prawn curry'], 'English'],
  [['paneer biryani for two'], 'English'],
  [['kuch spicy paneer chahiye, under 300'], 'Hinglish'],
  [['do plate momos bhej do bhai'], 'Hinglish'],
  [['मुझे पनीर चाहिए'], 'Hindi'],
  [['kuch meetha chahiye', 'ok', 'yes'], 'Hinglish'],
  [['kuch meetha chahiye', 'show me something cheaper'], 'English'],
  [['ok'], 'English'],
])('%j is answered in %s', (messages, language) => {
  expect(replyLanguage(messages)).toMatch(new RegExp(`^${language}`));
});
