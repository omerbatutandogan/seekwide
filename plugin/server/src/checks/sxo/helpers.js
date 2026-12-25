// Questions the sxo checks share (search experience). Pure.

/** @import { PageRecord } from '../../types.js' */

import { plainForms } from '../../util/strings.js';

/** The date every rule of this module was read against its documentation. */
export const VERIFIED = '2026-11-14';

/** Fields that are the same for every sxo check. */
export const SXO = Object.freeze({
  module: /** @type {const} */ ('sxo'),
  engine: /** @type {const} */ ('code'),
  last_verified: VERIFIED,
});

/** Official documentation the rules are based on (CHECKS-SPEC, reference list). */
export const DOCS = Object.freeze({
  TITLE: 'https://developers.google.com/search/docs/appearance/title-link',
  GOOGLE_INTERSTITIALS: 'https://developers.google.com/search/docs/appearance/avoid-intrusive-interstitials',
  AXE_META_VIEWPORT: 'https://dequeuniversity.com/rules/axe/4.10/meta-viewport',
});

/**
 * What stands between the parts of a title: `|`, `·`, `•`, `–` and `—` anywhere; `-`, `:` and `/` with a space on at
 * least one side, since "e-commerce", "1/2" and "10:30" are words. Adjacent ones ("||", "--") are one separator. A
 * hyphen or en dash at the start or after a space is none but a minus sign when a number stands right behind it, alone
 * or with a currency or percent sign before it: "Offer: -15 %", "–€ 5" (as Dutch writes it), "-%30" (as Turkish does).
 */
const SEPARATORS = /(?:(?!(?<=^|\s)[-–](?:[\p{Sc}%٪]\s?)?\d)(?:[|·•–—]|(?<=\s)[-:/]|[-:/](?=\s)))+/u;

/**
 * The parts of a title between its separators, trimmed, empty parts included: separators with only spaces between
 * them leave an empty part. Full-width separators (｜) and the digits of every script are read as the plain ones.
 * @param {string} title
 * @returns {string[]}
 */
export const titleParts = (title) => plainForms(title).split(SEPARATORS).map((part) => part.trim());

/**
 * The first `<h1>` of a page with text, or null.
 * @param {PageRecord} page
 */
export const firstH1 = (page) => page.headings.find((heading) => heading.level === 1 && heading.text.trim() !== '')?.text ?? null;

/**
 * The first title of a page, trimmed, or null when it has none with text.
 * @param {PageRecord} page
 */
export function firstTitle(page) {
  const title = page.titles[0]?.trim() ?? '';
  return title === '' ? null : title;
}

/**
 * A text without accents and without the characters that show nothing, like the soft hyphen of "Bäcke&shy;rei". The two
 * that stand between words or their parts stay: the zero-width space in Khmer, the zero-width non-joiner in Persian.
 * @param {string} value
 */
export const bareLetters = (value) => value.normalize('NFKD').replace(/(?![\u200B\u200C])[\p{M}\p{Default_Ignorable_Code_Point}]/gu, '');

/**
 * Its bare letters as small ones, for finding a word of one text in another: "İletişim" reads "iletisim". By way of the
 * capitals, where letters that share one meet: ı and i (KAPI, kapı), ß and ss (STRASSE, Straße); small letters come
 * first because the capital ẞ is SS only by way of ß.
 *
 * Looser than what makes two titles (`sameTextKeys` in seo/common.js) or two addresses (`addressKey` in seo/local.js)
 * the same: here one shared word is enough, and a word met by mistake only keeps a hint back.
 * @param {string} value
 */
export const fold = (value) => bareLetters(value).toLowerCase().toUpperCase().toLowerCase();
