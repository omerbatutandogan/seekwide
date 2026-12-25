// The words of a text, in any writing system. Pure.

/** A run of letters, combining marks and digits: a word wherever something else stands between words. */
const RUN = /[\p{L}\p{M}\p{N}]+/gu;
/**
 * The writing systems that put no space between words. Unicode's text segmentation report (UAX #29) says that finding
 * the words there takes a dictionary, which `Intl.Segmenter` has.
 */
export const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
/**
 * A much quicker question, asked first: is there a character from the parts of Unicode that hold all of these? On most
 * pages there is none. It may take others for one of them but may never miss one; words.test.js asks it for each.
 */
export const PERHAPS_UNSPACED = /[\u0E00-\u1FFF\u2E80-\uFFFF]/;
/** @param {string} text */
const hasUnspaced = (text) => PERHAPS_UNSPACED.test(text) && UNSPACED.test(text);
/** Characters of such text that are read to count its words. Reading all of a very long page takes a second. */
export const MAX_COUNTED_CHARS = 10_000;

/** @type {Intl.Segmenter|null|undefined} */
let kept;
/**
 * The segmenter, made for the first text that needs it and kept for the others; null where this Node has none or fails
 * to make one. A language is named because the machine's own would be taken otherwise; the dictionaries are the same.
 */
function wordSegmenter() {
  if (kept === undefined) {
    try {
      kept = new Intl.Segmenter('en', { granularity: 'word' });
    } catch {
      kept = null;
    }
  }
  return kept;
}

/**
 * The words of a text: its runs of letters, marks and digits, and of a run in a writing system without spaces the
 * words a dictionary finds. Where this Node has no segmenter, or the segmenter finds no word, the run is one word.
 * @param {string} text
 * @returns {string[]}
 */
export function splitWords(text) {
  const runs = text.match(RUN) ?? [];
  const segmenter = hasUnspaced(text) ? wordSegmenter() : null;
  if (segmenter === null) return runs;
  return runs.flatMap((run) => {
    if (!hasUnspaced(run)) return [run];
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
  const unspaced = hasUnspaced(text) ? runs.filter(hasUnspaced) : [];
  // None also when the only such character is a sign and no letter, as in a price in Cambodian riel (4,000៛).
  if (unspaced.length === 0) return runs.length;
  const joined = unspaced.join(' ');
  const read = joined.slice(0, MAX_COUNTED_CHARS);
  return runs.length - unspaced.length + Math.round((splitWords(read).length * joined.length) / read.length);
}
