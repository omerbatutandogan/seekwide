// Whether a text uses the words of a search, for the seo.keywords.* checks and
// the report's brand searches. Pure.
//
// Both sides are folded (lower case, accents removed, the Turkish dotless ı
// read as i) and split into words: runs of letters and digits, in any writing
// system. Words under three characters (unless they hold a digit, as a model
// number: "iphone 15") and a short list of English and Turkish function words
// are not significant. A text uses a search when it holds every
// significant word of the search as a whole word; there is no stemming, so a
// plural or a suffix is another word. A search with no significant word is
// never matched. Writing systems without spaces between words (Chinese,
// Japanese, Thai) are read as long runs of letters, so their searches rarely match.

import { fold } from '../imports/columns.js';

/** Words shorter than this are not significant, unless they hold a digit. */
export const MIN_WORD_LENGTH = 3;

/** English and Turkish function words of three or more letters, folded. */
export const STOP_WORDS = new Set([
  // English
  'the', 'and', 'for', 'with', 'from', 'into', 'onto', 'about', 'over', 'under', 'than', 'then', 'that', 'this', 'these', 'those',
  'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how', 'are', 'was', 'were', 'been', 'being', 'have', 'has', 'had',
  'does', 'did', 'can', 'could', 'will', 'would', 'should', 'may', 'might', 'must', 'you', 'your', 'yours', 'our', 'ours', 'their',
  'theirs', 'its', 'his', 'her', 'hers', 'they', 'them', 'she', 'not', 'nor', 'but', 'any', 'all', 'some', 'each', 'per', 'via',
  'also', 'just', 'very', 'there', 'here', 'out', 'off', 'too',
  // Turkish, folded: için → icin, nasıl → nasil, çok → cok, şu → su, önce → once, değil → degil
  'bir', 'ile', 'icin', 'gibi', 'kadar', 'daha', 'cok', 'ama', 'veya', 'nasil', 'neden', 'nedir', 'nerede', 'hangi', 'kim',
  'olan', 'olarak', 'her', 'hem', 'ise', 'bunu', 'sunu', 'buna', 'ancak', 'yani', 'sonra', 'once', 'degil',
]);

const WORD = /[\p{L}\p{N}]+/gu;
const DIGIT = /\p{N}/u;

/**
 * The form in which two searches are the same search: folded, whitespace collapsed.
 * @param {string} query
 * @returns {string}
 */
export function searchKey(query) {
  return fold(query);
}

/**
 * The words of a text, folded, in order.
 * @param {string} text
 * @returns {string[]}
 */
export function words(text) {
  return fold(text).match(WORD) ?? [];
}

/**
 * The significant words of a text, folded, in order: three or more characters or a digit among them, not a function word.
 * @param {string} text
 * @returns {string[]}
 */
export function significantWords(text) {
  return words(text).filter(isSignificant);
}

/** @param {string} word A folded word. */
const isSignificant = (word) => ([...word].length >= MIN_WORD_LENGTH || DIGIT.test(word)) && !STOP_WORDS.has(word);

/** A run of letters, combining marks and digits as written, before folding: folding drops the marks, so they never split a word. */
const WRITTEN_WORD = /[\p{L}\p{M}\p{N}]+/gu;

/** Greek small sigma: lower-casing a whole text writes ς or σ by the letters around it, so the two are compared as one. */
const oneSigma = (/** @type {string} */ word) => word.replace(/ς/g, 'σ');

/**
 * Where the wanted words first stand one after another, in their order, among the significant words of a text, as
 * `hasPhrase` compares them: in the text as written, the start and end of the first word and of the last, so a caller can
 * show the words with what surrounds them. Each run of letters, marks and digits is folded on its own, so the final
 * sigma, which lower-casing writes by context, is compared as σ. Null when they do not stand there, or for no wanted word.
 * @param {string} text
 * @param {string[]} wanted  The query's significant words.
 * @returns {{start: number, end: number, firstEnd: number, lastStart: number}|null}
 */
export function findPhrase(text, wanted) {
  if (wanted.length === 0) return null;
  const want = wanted.map(oneSigma);
  /** @type {{word: string, start: number, end: number}[]} */
  const have = [];
  for (const match of text.matchAll(WRITTEN_WORD)) {
    const start = /** @type {number} */ (match.index);
    for (const word of words(match[0])) {
      if (isSignificant(word)) have.push({ word: oneSigma(word), start, end: start + match[0].length });
    }
  }
  for (let first = 0; first + want.length <= have.length; first += 1) {
    if (want.every((word, i) => have[first + i].word === word)) {
      const last = have[first + want.length - 1];
      return { start: have[first].start, end: last.end, firstEnd: have[first].end, lastStart: last.start };
    }
  }
  return null;
}

/**
 * Whether every wanted word is among the words of a text.
 * @param {Set<string>} have  The text's words (`words`).
 * @param {string[]} wanted   The query's significant words; false when empty.
 */
export function hasAllWords(have, wanted) {
  return wanted.length > 0 && wanted.every((word) => have.has(word));
}

/**
 * Whether the wanted words stand one after another, in their order, in a list of words.
 * @param {string[]} have    The text's significant words (`significantWords`).
 * @param {string[]} wanted  The query's significant words; false when empty.
 */
export function hasPhrase(have, wanted) {
  if (wanted.length === 0) return false;
  for (let start = 0; start + wanted.length <= have.length; start += 1) {
    if (wanted.every((word, i) => have[start + i] === word)) return true;
  }
  return false;
}

/**
 * Whether `text` holds every significant word of `query` as a whole word, in any order. False for a query without one.
 * @param {string} text
 * @param {string} query
 */
export function usesQuery(text, query) {
  return hasAllWords(new Set(words(text)), significantWords(query));
}

/**
 * Whether `text` holds the significant words of `query` one after another, in the query's order, among its own
 * significant words (so short words and function words between them do not count). False for a query without one.
 * @param {string} text
 * @param {string} query
 */
export function mentionsQuery(text, query) {
  return hasPhrase(significantWords(text), significantWords(query));
}

/**
 * The words of a name or a search for brand matching: as `words`, after an apostrophe and the letters after it are
 * dropped, so a possessive or a Turkish suffix ("harbor's", "Işık'ın") leaves the name itself.
 * @param {string} text
 */
const nameWords = (text) => words(text.replace(/['’]\p{L}+/gu, ''));

/**
 * Whether a query names a brand: the brand's words one after another among the query's words (split on anything but
 * letters and digits, so "harbor-coffee" and "harbor's coffee" name "Harbor Coffee"), or, for a name of several
 * words, as one word written without its spaces ("harborcoffee").
 * @param {string} query
 * @param {string} brand
 */
export function namesBrand(query, brand) {
  const name = nameWords(brand);
  if (name.length === 0) return false;
  const have = nameWords(query);
  for (let start = 0; start + name.length <= have.length; start += 1) {
    if (name.every((word, i) => have[start + i] === word)) return true;
  }
  // Only a name of several words is looked for without its spaces; one word inside another ("acme" in "acmeville") is not the brand.
  return name.length > 1 && have.includes(name.join(''));
}

/**
 * Whether a search names one of the brand's names, both folded as the report folds them.
 * @param {string} query
 * @param {string[]} brands  The brand's names as written.
 */
export function isBrandSearch(query, brands) {
  return brands.some((brand) => namesBrand(query, brand));
}
