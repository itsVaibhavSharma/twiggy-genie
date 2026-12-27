/**
 * Phones type "can’t" with a curly apostrophe, and pasted text brings odd spaces. Everything that reads
 * what a person meant expects the plain form: to a pattern looking for "don't", "ok don’t" is just "ok".
 */
export const plainText = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[\u2018\u2019\u02BC\u2032\uFF07`´]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u200B\u2060\uFEFF]/g, '');
