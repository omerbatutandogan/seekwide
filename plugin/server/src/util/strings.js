/** Control characters, direction controls and invisible format characters, checked one by one by `visible`. */
const HIDDEN = /[\p{Cc}\p{Cf}]/gu;
const BIDI = /\p{Bidi_Control}/u;
const FIRST_TAG = 0xe0000;

/**
 * What remains of one matched character: tab, line feed and carriage return
 * stay; other control characters, direction controls and Unicode tag
 * characters (U+E0000 and up) go; other format characters (such as the
 * zero-width joiner in emoji) stay.
 * @param {string} char
 * @returns {string}
 */
function visible(char) {
  if (char === '\t' || char === '\n' || char === '\r') return char;
  if (BIDI.test(char)) return '';
  const code = /** @type {number} */ (char.codePointAt(0));
  if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return '';
  return code >= FIRST_TAG ? '' : char;
}

/**
 * `value` without the characters a person cannot see but a model reads:
 * control characters other than tab and line breaks, direction overrides and
 * Unicode tag characters. A page could hide text in them, or make a report
 * read differently from what it says.
 * @param {string} value
 * @returns {string}
 */
export function stripHidden(value) {
  return value.replace(HIDDEN, visible);
}

/**
 * Collapse runs of whitespace to single spaces and trim, removing the
 * characters `stripHidden` removes.
 * @param {string} value
 * @returns {string}
 */
export function collapseWhitespace(value) {
  return stripHidden(value.replace(/\s+/g, ' ')).trim();
}

/**
 * `text` without the characters of `chars` at its end. A loop, not a pattern: a
 * pattern such as /\/+$/ takes quadratic time on a long run of slashes.
 * @param {string} text
 * @param {string} chars
 * @returns {string}
 */
export function trimEnd(text, chars) {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

/**
 * True when a text has a character that shows something: neither white space (a no-break space is white space) nor one
 * that Unicode has ignored in display (the zero-width space, the soft hyphen, the word joiner).
 * @param {string} text
 */
export const hasVisibleText = (text) => /[^\s\p{Default_Ignorable_Code_Point}]/u.test(text);

/**
 * Cut a string to at most `max` characters, marking the cut with an ellipsis,
 * never inside a surrogate pair, and remove what `stripHidden` removes. Page-derived strings are clipped
 * before they are stored or returned so one oversized attribute cannot bloat a
 * report or a tool result, or hide text in it.
 * @param {string} value
 * @param {number} [max]
 * @returns {string}
 */
export function clip(value, max = 300) {
  if (value.length <= max) return stripHidden(value);
  let end = Math.max(0, max - 1);
  // Never between the two halves of a character outside the Basic Multilingual Plane (an emoji, a rare CJK character).
  if (end > 0 && /[\uD800-\uDBFF]/.test(value[end - 1])) end -= 1;
  return `${stripHidden(value.slice(0, end))}…`;
}

/**
 * The language whose rules turn a page's text into small letters or capitals (Unicode's SpecialCasing: in Turkish and
 * Azerbaijani I is the capital of ı, and İ that of i): the first part of its `lang`. Without a usable one it is `und`,
 * Unicode's default rules, because a call that names no language may take the machine's.
 * @param {string|null} lang  As written on the page ("tr", "tr-TR", "tr_TR").
 * @returns {string}
 */
export const caseLanguage = (lang) => /^\s*([a-z]{2,3})(?![a-z])/i.exec(lang ?? '')?.[1] ?? 'und';

/**
 * A decimal digit of any script as one of 0 to 9. The digits of a script follow one another from zero, and some sets
 * follow one another without a gap (the styled digits 𝟎 to 𝟿), so its place among them gives its value.
 * @param {string} digit
 */
function plainDigit(digit) {
  const code = /** @type {number} */ (digit.codePointAt(0));
  let first = code;
  while (/\p{Nd}/u.test(String.fromCodePoint(first - 1))) first -= 1;
  return String((code - first) % 10);
}

/**
 * `text` with the full-width forms of ASCII characters (｜ ： Ａ) as the plain ones and the digits of every script
 * (٢٠٢٤, २०२४, ２０２４) as 0 to 9, so that a pattern written for the plain ones reads them. Nothing else changes: a
 * footnote mark after a year (2024²) does not become a digit of it, as Unicode's compatibility form (NFKC) has it.
 * @param {string} text
 * @returns {string}
 */
export const plainForms = (text) => text
  .replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
  .replace(/[^\P{Nd}0-9]/gu, plainDigit);
