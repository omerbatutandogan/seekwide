// What an inline `style` says, read as CSS computes it. Pure, and linear in
// the length of the attribute, which an untrusted page writes.

/** Only this much of a `style` attribute is read; a longer one is cut there. */
export const MAX_STYLE_CHARS = 20_000;
/** A value longer than this is not a length. */
const MAX_LENGTH_CHARS = 40;
const LENGTH = /^(-?(?:\d+(?:\.\d*)?|\.\d+))(px|pt|pc|em|rem|ch|ex|%|vw|vh|vmin|vmax|in|cm|mm)?$/;
/**
 * Pixels per unit. Font-relative units count as 16 px. Percentages and
 * viewport units have no size of their own (an off-canvas menu moved by
 * -100% is a menu), so they are not lengths here, except that 0 is 0.
 */
const PX_PER_UNIT = /** @type {Record<string, number>} */ ({
  px: 1, pt: 4 / 3, pc: 16, em: 16, rem: 16, ch: 8, ex: 8, in: 96, cm: 37.8, mm: 3.78,
});

/**
 * The longhands that `margin`, `padding`, `inset` and their logical forms set, in the order of their values. The start of
 * a line is read as the left: on a page written from right to left, a box pushed out at the start is out of sight as well.
 */
const LONGHANDS = new Map(['margin', 'padding', 'inset'].flatMap((name) => {
  const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map((side) => (name === 'inset' ? side : `${name}-${side}`));
  return /** @type {[string, string[]][]} */ ([
    [name, [top, right, bottom, left]],
    [`${name}-block`, [top, bottom]], [`${name}-block-start`, [top]], [`${name}-block-end`, [bottom]],
    [`${name}-inline`, [left, right]], [`${name}-inline-start`, [left]], [`${name}-inline-end`, [right]],
  ]);
}));
/** What one side of such a shorthand may say: `auto`, 0, or a number with its unit. */
const SIDE_VALUE = /^(?:auto|-?(?:0|[\d.]+(?:[a-z]+|%)))$/;
/** The size in `font`: its first length, or 0, before any function. A line height may follow, and the font family must. */
const FONT_SIZE = /^[^(]*?(?<!\S)(0|[\d.]+(?:[a-z]+|%))(?=(?:\/\S*)?\s)/;

/**
 * The font size that `font` sets, when it is above 0. A size of 0 counts as none, because `font: 0/0 a` puts a picture in
 * the place of a text or closes the gaps between inline blocks. `medium` stands for none, and for one that cannot be read:
 * a name, a function, or a number without a unit. Whether CSS accepts the rest of the value is not checked.
 * @param {string} value
 */
function fontSizeOf(value) {
  if (value === 'inherit' || value === 'unset') return value;
  const size = FONT_SIZE.exec(value)?.[1] ?? '';
  return Number.parseFloat(size) > 0 ? size : 'medium';
}

/**
 * Sets what one declaration says: of a shorthand its longhands, else the property itself. A side left out has the value of
 * the opposite one. A shorthand that cannot be read whole (`var()`, `calc()`, a word other than `auto`, a number without a
 * unit) is not taken apart: each longhand gets all of it, which is no length.
 * @param {Map<string, string>} declarations @param {string} name @param {string} value
 */
function declare(declarations, name, value) {
  const longhands = LONGHANDS.get(name);
  if (longhands !== undefined) {
    const parts = value.split(/\s+/);
    const readable = parts.length <= longhands.length && parts.every((part) => SIDE_VALUE.test(part));
    const [first, second = first, third = first, fourth = second] = readable ? parts : [value];
    const values = [first, second, third, fourth];
    longhands.forEach((longhand, i) => declarations.set(longhand, values[i]));
  } else if (name === 'font') declarations.set('font-size', fontSizeOf(value));
  else declarations.set(name, value);
}

/** @param {string} text @returns {string} The text without its comments; one that is never closed runs to the end. */
function withoutComments(text) {
  let plain = '';
  for (let at = 0; at < text.length;) {
    const open = text.indexOf('/*', at);
    if (open < 0) return plain + text.slice(at);
    plain += text.slice(at, open);
    const close = text.indexOf('*/', open + 2);
    if (close < 0) break;
    at = close + 2;
  }
  return plain;
}

/**
 * What the declarations of an inline style come to, as CSS cascades them: lower-cased names, values trimmed and without
 * `!important`. The last declaration of a property wins, an important one over any that is not. `margin`, `padding`,
 * `inset`, their logical forms and `font` are given as the longhands they set. Comments are removed and at most
 * `MAX_STYLE_CHARS` characters are read.
 * @param {string|null} style
 * @returns {Map<string, string>}
 */
export function parseStyle(style) {
  /** @type {Map<string, string>} */
  const declarations = new Map();
  if (!style) return declarations;
  /** @type {[string, string][]} */
  const important = [];
  for (const part of withoutComments(style.slice(0, MAX_STYLE_CHARS)).split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim().toLowerCase();
    const written = part.slice(colon + 1).trim().toLowerCase();
    const value = written.endsWith('important') ? written.replace(/!\s*important$/, '').trim() : written;
    if (name === '' || value === '') continue;
    if (value === written) declare(declarations, name, value);
    else important.push([name, value]);
  }
  for (const [name, value] of important) declare(declarations, name, value);
  return declarations;
}

/**
 * A CSS length in pixels; null when it is not a plain length. `0` without a
 * unit is 0.
 * @param {string|undefined} value
 * @returns {number|null}
 */
export function lengthPx(value) {
  if (value === undefined || value.length > MAX_LENGTH_CHARS) return null;
  const match = LENGTH.exec(value.trim());
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  if (match[2] === undefined || !Object.hasOwn(PX_PER_UNIT, match[2])) return number === 0 ? 0 : null;
  return number * PX_PER_UNIT[match[2]];
}
