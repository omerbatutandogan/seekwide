// The words of a text, in any writing system. Pure.

/** A run of letters, combining marks and digits: a word wherever something else stands between words. */
const RUN = /[\p{L}\p{M}\p{N}]+/gu;
/**
 * The writing systems that put no space between words. Unicode's text segmentation report (UAX #29) says that finding
 * the words there takes a dictionary, which `Intl.Segmenter` has.
 */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
/** Characters of such text that are read to count its words. Reading all of a very long page takes a second. */
export const MAX_COUNTED_CHARS = 10_000;

/**
 * The words of a text: its runs of letters, marks and digits, and of a run in a writing system without spaces the
 * words a dictionary finds. Where this Node has no segmenter, or the segmenter finds no word, the run is one word.
 * @param {string} text
 * @returns {string[]}
 */
export function splitWords(text) {
  const runs = text.match(RUN) ?? [];
  if (!UNSPACED.test(text) || typeof Intl.Segmenter !== 'function') return runs;
  // A language is named because the machine's own would be taken otherwise; the dictionaries are the same for all.
  const segmenter = new Intl.Segmenter('en', { granularity: 'word' });
  return runs.flatMap((run) => {
    if (!UNSPACED.test(run)) return [run];
    const words = [...segmenter.segment(run)].filter((part) => part.isWordLike).map((part) => part.segment);
    return words.length > 0 ? words : [run];
  });
}

/**
 * How many words a text has. Of more than `MAX_COUNTED_CHARS` characters in runs without spaces the first ones are
 * counted and the rest is taken to have as many words for its length, so that the counts of two texts can be compared.
 * @param {string} text
 * @returns {number}
 */
export function countWords(text) {
  const runs = text.match(RUN) ?? [];
  const unspaced = UNSPACED.test(text) ? runs.filter((run) => UNSPACED.test(run)) : [];
  // None also when the only such character is a sign and no letter, as in a price in Cambodian riel (4,000៛).
  if (unspaced.length === 0) return runs.length;
  const joined = unspaced.join(' ');
  const read = joined.slice(0, MAX_COUNTED_CHARS);
  return runs.length - unspaced.length + Math.round((splitWords(read).length * joined.length) / read.length);
}
