/**
 * Text handling for the A1 classifier. Pure, no I/O.
 * Vietnamese residents type with and without diacritics, so everything is folded to unaccented lowercase
 * ASCII first; syllables are already separated by spaces, so syllable unigrams + bigrams approximate words.
 */
const COMBINING_MARKS = /[̀-ͯ]/g; // Unicode combining diacritics (after NFD)

/** Lowercase, remove diacritics (đ -> d), keep letters/digits only as separators for tokens. */
export function fold(text: string): string {
  return text
    .slice(0, 4_000)
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(/đ/g, 'd');
}

/** Syllable unigrams plus adjacent bigrams of the folded text, in order, duplicates kept (term frequency). */
export function features(text: string): string[] {
  const syllables = fold(text)
    .split(/[^a-z0-9]+/)
    .filter((s) => s.length > 0);
  const out: string[] = [];
  for (let i = 0; i < syllables.length; i++) {
    out.push(syllables[i]!);
    if (i + 1 < syllables.length) out.push(`${syllables[i]}_${syllables[i + 1]}`);
  }
  return out;
}
