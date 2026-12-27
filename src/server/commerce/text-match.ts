/**
 * Small, dependency-free matcher for food words. It has to cope with spelling ("biriyani", "panner"),
 * Hinglish ("murgh", "anda") and filler ("order me something nice"), across about 500 dishes per city.
 */

const FILLER = new Set(
  `a an and any anything are around arrive arrives at best bring can chahiye cheap could craving delicious
  deliver delivered delivery dinner dish dishes do eat fast feel find food for from get give go good great
  hot hungry i in is it item items khana khane ko kuch kuchh large like looking lunch me meal meals menu
  minutes mujhe my nearby nice of on options or order out place please popular quick really recommend
  restaurant restaurants snack some something spicy tasty than that the to today tonight two under veg
  veggie vegetarian want wanna we what whatever which with would you yummy`.split(/\s+/),
);

/** Word the user says -> word the catalogue uses. */
const ALIASES: Record<string, string> = {
  murgh: 'chicken',
  murg: 'chicken',
  gosht: 'mutton',
  lamb: 'mutton',
  goat: 'mutton',
  anda: 'egg',
  eggs: 'egg',
  jhinga: 'prawn',
  prawns: 'prawn',
  shrimp: 'prawn',
  machli: 'fish',
  machhli: 'fish',
  chawal: 'rice',
  potato: 'aloo',
  chickpea: 'chole',
  chana: 'chole',
  meetha: 'desserts',
  mithai: 'desserts',
  sweet: 'desserts',
  sweets: 'desserts',
  dessert: 'desserts',
  chowmein: 'noodles',
  noodle: 'noodles',
  light: 'healthy',
  salads: 'salad',
  golgappa: 'pani puri',
  puchka: 'pani puri',
  idly: 'idli',
  vadai: 'vada',
};

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function queryTerms(query: string): string[] {
  return [...new Set(words(query).flatMap((word) => (FILLER.has(word) ? [] : words(ALIASES[word] ?? word))))];
}

function withinEdits(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, substitution));
    }
    previous = current;
  }
  return (previous[b.length] ?? Number.POSITIVE_INFINITY) <= limit;
}

export function wordMatches(term: string, word: string): boolean {
  if (term === word) return true;
  if (/\d/.test(term)) return false;
  if (term.length >= 4 && (word.startsWith(term) || term.startsWith(`${word}s`))) return true;
  if (term.length < 5) return false;
  return withinEdits(term, word, term.length >= 8 ? 2 : 1);
}

export interface Searchable {
  dish: string[];
  cuisine: string[];
  restaurant: string[];
}

/** Share of the query's terms found, 0 to 1, plus a small bonus for hits in the dish name itself. */
export function matchScore(
  terms: readonly string[],
  target: Searchable,
): { coverage: number; score: number } {
  let covered = 0;
  let score = 0;
  for (const term of terms) {
    const hit = (list: string[]) => list.some((word) => wordMatches(term, word));
    const weight = hit(target.dish) ? 1 : hit(target.cuisine) ? 0.8 : hit(target.restaurant) ? 0.7 : 0;
    if (weight > 0) covered++;
    score += weight;
  }
  return { coverage: covered / terms.length, score: score / terms.length };
}
