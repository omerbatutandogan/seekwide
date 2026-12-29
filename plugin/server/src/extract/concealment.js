// Whether an element is hidden from visitors by its own markup: the `hidden`
// attribute, an inline `style`, or the size attributes of a frame. Only what
// the HTML itself says is read; style sheets and scripts are not. Pure, and
// linear in the length of every value it reads.

import { lengthPx, parseStyle } from './inline-style.js';

/**
 * How an element is hidden and which element hides it.
 * @typedef {Object} Concealment
 * @property {string} how      'display:none', 'hidden attribute', 'visibility:hidden', 'font-size:0', 'off-screen', 'zero size'.
 * @property {string} element  The hiding element as `tag[attribute]`, clipped.
 * @property {number|null} line
 * @property {string|null} id   The hiding element's `id`, so that a control on the page that reveals it can be found.
 * @property {boolean} revealable  The element is built to be opened by the visitor (see `enterElement`).
 */

/**
 * What is hidden above a node, per way of hiding, outermost element first.
 * Visibility and font size can be undone by a descendant; the others cannot.
 * An empty list means not hidden that way. Each list keeps at most
 * `MAX_PER_KIND` elements and stops growing once it holds one that is
 * neither built to be opened nor has an `id` a control could name, because
 * that one hides the content whatever the others are.
 * @typedef {Object} HiddenState
 * @property {readonly Concealment[]} gone        display:none or the hidden attribute.
 * @property {readonly Concealment[]} visibility
 * @property {readonly Concealment[]} fontSize
 * @property {readonly Concealment[]} offscreen
 * @property {readonly Concealment[]} zeroSize
 */

/** @type {HiddenState} */
export const VISIBLE = Object.freeze({ gone: [], visibility: [], fontSize: [], offscreen: [], zeroSize: [] });
const MAX_PER_KIND = 4;

/**
 * The list with `entry` added, unless it already holds a concealment that
 * hides for certain. When full, one that hides for certain takes the place of
 * any other, and one with an id that of one a control opens, so that wrappers
 * built to be opened cannot push the hiding of injected content out.
 * @param {readonly Concealment[]} list
 * @param {Concealment} entry
 * @returns {readonly Concealment[]}
 */
function add(list, entry) {
  if (list.some((item) => !item.revealable && item.id === null)) return list;
  if (list.length < MAX_PER_KIND) return [...list, entry];
  if (entry.revealable) return list;
  const replaced = entry.id === null ? 0 : list.findIndex((item) => item.revealable);
  return replaced < 0 ? list : list.map((item, i) => (i === replaced ? entry : item));
}

/** At this many pixels to the left of or above its place, or further, an element is off-screen. */
export const OFFSCREEN_PX = 1000;
/** A box this small or smaller that clips its content shows nothing; so does a frame. */
export const TINY_PX = 2;
/** A font size this small or smaller cannot be read. */
export const TINY_FONT_PX = 1;
const ELEMENT_CHARS = 120;
/** Units and keywords whose font size depends on the parent's: under a font size of 0 they stay 0. */
const RELATIVE_FONT = /^(?:inherit|unset|smaller|larger|-?[\d.]+(?:em|%|ex|ch))$/;
/** Positions under which `left`, `top`, `right` and `bottom` move the box. */
const MOVING_POSITIONS = new Set(['absolute', 'fixed', 'relative']);
/**
 * Those under which opposite offsets both hold the box. Under `relative`, `top` wins over `bottom` and `left` over `right`
 * (`right` over `left` on a page written from right to left, which is not looked at).
 */
const HOLDING_POSITIONS = new Set(['absolute', 'fixed']);
/** Values that leave an offset or a minimum size unset. */
const UNSET = new Set(['auto', 'initial', 'unset']);
const TRANSLATE = /translate(3d|x|y)?\(([^)]{0,200})\)/g;

/** The pixels a property says, 0 when it is missing or no length. @param {Map<string, string>} style @param {string} name */
const pxOf = (style, name) => lengthPx(style.get(name)) ?? 0;

/** True when an offset or a minimum size is not set. @param {Map<string, string>} style @param {string} name */
const isUnset = (style, name) => UNSET.has(style.get(name) ?? 'auto');

/** True for `OFFSCREEN_PX` or more to the left or up. @param {number} px */
const isFar = (px) => px <= -OFFSCREEN_PX;

/**
 * Where `left` or `top` starts the box, in pixels from its own place. Null when the markup does not tell: a percentage,
 * `calc()` or `var()`, or a box that hangs on the opposite side, which a margin on this side does not move.
 * @param {Map<string, string>} style @param {string} side @param {string} opposite
 */
function startOf(style, side, opposite) {
  const position = style.get('position') ?? '';
  if (!MOVING_POSITIONS.has(position)) return 0;
  if (!isUnset(style, side)) return lengthPx(style.get(side));
  return HOLDING_POSITIONS.has(position) && !isUnset(style, opposite) ? null : 0;
}

/**
 * True when offset, margin and padding together start the content `OFFSCREEN_PX` or more before its place. A box pushed
 * out as far on the other side too covers the page between: so a band is drawn across the whole window
 * (`margin: 0 -9999px`) and a wide image is centred. A margin does this on the right only: below a box it moves what
 * follows and makes the box no higher.
 * @param {Map<string, string>} style @param {string} side @param {string} opposite
 */
function pushedOut(style, side, opposite) {
  const start = startOf(style, side, opposite);
  // CSS refuses a padding below 0.
  const padding = Math.max(0, pxOf(style, `padding-${side}`));
  if (start === null || !isFar(start + pxOf(style, `margin-${side}`) + padding)) return false;
  return !(HOLDING_POSITIONS.has(style.get('position') ?? '') && isFar(pxOf(style, opposite)))
    && !(side === 'left' && isFar(pxOf(style, 'margin-right')));
}

/**
 * True when an offset from the right or the bottom pushes the box out, which it does only without one from the left or
 * the top.
 * @param {Map<string, string>} style @param {string} side @param {string} opposite
 */
const pushedBack = (style, side, opposite) => MOVING_POSITIONS.has(style.get('position') ?? '') && isUnset(style, side)
  && pxOf(style, opposite) >= OFFSCREEN_PX;

/**
 * @param {Map<string, string>} style
 * @returns {boolean} True when the inline style moves the box at least `OFFSCREEN_PX` to the left or up, off the page.
 */
export function offscreen(style) {
  if (pushedOut(style, 'left', 'right') || pushedOut(style, 'top', 'bottom')) return true;
  if (pushedBack(style, 'left', 'right') || pushedBack(style, 'top', 'bottom')) return true;
  const transform = style.get('transform') ?? '';
  for (const match of transform.matchAll(TRANSLATE)) {
    const values = match[2].split(',');
    // translateX and translateY take one value; translate and translate3d take x and y first (z moves nothing on screen).
    if (values.slice(0, match[1] === 'x' || match[1] === 'y' ? 1 : 2).some((value) => isFar(lengthPx(value.trim()) ?? 0))) return true;
  }
  return false;
}

/** True for padding that gives a box size along one axis: any that is not 0. @param {Map<string, string>} style @param {string[]} sides */
const padded = (style, sides) => sides.some((side) => lengthPx(style.get(`padding-${side}`) ?? '0') !== 0);

/**
 * True when a width or height, or its maximum, is `TINY_PX` or less and no minimum makes the box larger: as in CSS, the
 * minimum wins over both.
 * @param {Map<string, string>} style @param {'width'|'height'} size
 */
function tinySize(style, size) {
  const tiny = (/** @type {string} */ name) => (lengthPx(style.get(name)) ?? Infinity) <= TINY_PX;
  return (tiny(size) || tiny(`max-${size}`)) && (isUnset(style, `min-${size}`) || tiny(`min-${size}`));
}

/**
 * @param {Map<string, string>} style
 * @returns {boolean} True when a width or height of `TINY_PX` or less, with no padding on that axis, clips everything
 *   inside. The pattern for text meant for screen readers (a `clip` or `clip-path` with a 1 px box) does not count.
 */
function tinyBox(style) {
  if (!['hidden', 'clip'].includes(style.get('overflow') ?? '') || style.has('clip') || style.has('clip-path')) return false;
  return (tinySize(style, 'height') && !padded(style, ['top', 'bottom'])) || (tinySize(style, 'width') && !padded(style, ['left', 'right']));
}

/**
 * @param {string} tag
 * @param {string} attribute
 * @param {{line: number|null, id: string|null, revealable: boolean}} element
 * @param {string} how
 * @returns {Concealment}
 */
function concealment(tag, attribute, element, how) {
  const described = `${tag}[${attribute}]`;
  return {
    how,
    element: described.length > ELEMENT_CHARS ? `${described.slice(0, ELEMENT_CHARS - 2)}…]` : described,
    line: element.line,
    id: element.id,
    revealable: element.revealable,
  };
}

/**
 * The hidden state below an element, from the state above it and the
 * element's own `hidden` and `style` attributes. `hidden="until-found"` is
 * content a visitor can reveal by searching the page, so it does not hide.
 * `opacity: 0` and `text-indent` are not read: animation libraries start
 * content at opacity 0 and fade it in, and a negative text indent moves the
 * text of a box that is still there (a logo drawn as a background image).
 *
 * `revealable` says the element is built to be opened by the visitor (a
 * dialog, menu, tab panel, tooltip or popover, or content right after a
 * button); `classed` says it has a `class`, through which a style sheet may
 * give it a font size of its own.
 * @param {HiddenState} parent
 * @param {{tag: string, hidden: string|null, style: string|null, line: number|null, id?: string|null,
 *          revealable?: boolean, classed?: boolean}} element
 * @returns {HiddenState}
 */
export function enterElement(parent, { tag, hidden, style, line, id = null, revealable = false, classed = false }) {
  const declarations = parseStyle(style);
  if (declarations.size === 0 && hidden === null) {
    return classed && parent.fontSize.length > 0 ? { ...parent, fontSize: [] } : parent;
  }
  const raw = (style ?? '').replace(/\s+/g, ' ').trim();
  const about = { line, id: id === null || id.trim() === '' ? null : id.trim(), revealable };
  const styled = (/** @type {string} */ how) => concealment(tag, `style="${raw}"`, about, how);
  const next = { ...parent };
  const display = declarations.get('display');
  if (display === 'none') next.gone = add(next.gone, styled('display:none'));
  else if (hidden !== null && hidden.trim().toLowerCase() !== 'until-found' && display === undefined) {
    next.gone = add(next.gone, concealment(tag, 'hidden', about, 'hidden attribute'));
  }
  const visibility = declarations.get('visibility');
  if (visibility === 'visible') next.visibility = [];
  else if (visibility === 'hidden' || visibility === 'collapse') next.visibility = add(next.visibility, styled('visibility:hidden'));
  const fontSize = declarations.get('font-size');
  const fontPx = fontSize === undefined ? null : lengthPx(fontSize);
  if (fontPx !== null && fontPx <= TINY_FONT_PX) next.fontSize = add(next.fontSize, styled('font-size:0'));
  else if (classed || (fontSize !== undefined && !(next.fontSize.length > 0 && RELATIVE_FONT.test(fontSize)))) next.fontSize = [];
  if (offscreen(declarations)) next.offscreen = add(next.offscreen, styled('off-screen'));
  if (tinyBox(declarations)) next.zeroSize = add(next.zeroSize, styled('zero size'));
  return next;
}

/**
 * Both states at once: what hides content in either place hides it. Used for
 * content a script moves from one place to another, where a visitor may see
 * it in either.
 * @param {HiddenState} first
 * @param {HiddenState} second
 * @returns {HiddenState}
 */
export function combineStates(first, second) {
  if (first === second || second === VISIBLE) return first;
  if (first === VISIBLE) return second;
  /** @param {readonly Concealment[]} a @param {readonly Concealment[]} b */
  const merge = (a, b) => b.reduce((list, entry) => (list.includes(entry) ? list : add(list, entry)), a);
  return {
    gone: merge(first.gone, second.gone),
    visibility: merge(first.visibility, second.visibility),
    fontSize: merge(first.fontSize, second.fontSize),
    offscreen: merge(first.offscreen, second.offscreen),
    zeroSize: merge(first.zeroSize, second.zeroSize),
  };
}

/**
 * Every element that hides the content, by way of hiding, outermost first; empty when nothing does.
 * @param {HiddenState} state
 * @returns {Concealment[]}
 */
export function concealments(state) {
  return [...state.gone, ...state.visibility, ...state.fontSize, ...state.offscreen, ...state.zeroSize];
}

/**
 * True for a frame whose width or height is `TINY_PX` or less: nothing of it
 * can be seen. The inline style wins over the `width` and `height` attributes,
 * as it does in CSS, and a minimum size over both. A maximum size as small
 * hides a frame as well.
 * @param {{width: string|null, height: string|null, style: string|null}} frame
 * @returns {boolean}
 */
export function tinyFrame({ width, height, style }) {
  const declarations = parseStyle(style);
  for (const [name, value] of Object.entries({ width, height })) {
    const size = value?.trim().toLowerCase() ?? '';
    if (!declarations.has(name)) declarations.set(name, /^\d{1,9}$/.test(size) ? `${size}px` : size);
  }
  return tinySize(declarations, 'width') || tinySize(declarations, 'height');
}
