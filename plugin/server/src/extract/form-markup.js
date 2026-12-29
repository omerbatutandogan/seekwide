// What the markup around a form control says (cro module, rule set 0.2.1):
// whether an element hides itself, the type of an input, whether a label or a
// referenced element gives a name, the form and label around a control, and
// whether a form is a search form. Pure; used by forms.js while the document is
// walked, and by html.js for the words `aria-labelledby` gives a link.

/** @import { DomNode } from './dom.js' */
/** @import { FormsState } from './forms.js' */

import { clip, collapseWhitespace, hasVisibleText } from '../util/strings.js';
import { offscreen } from './concealment.js';
import { NON_TEXT_ELEMENTS, attr, isAriaHidden, linesOf, styleOf, textOf } from './dom.js';

/** Elements looked at above a control; a control deeper than this is not judged. */
export const MAX_ANCESTORS = 200;
/** Nodes looked at inside an element for something that names it. */
const MAX_NAME_NODES = 800;
/** Characters kept of the words that name a link or a control. */
export const MAX_NAME_CHARS = 100;
const MAX_TYPE_CHARS = 30;
/** Elements whose text is not the text of a label around a control. */
const NOT_LABEL_TEXT = new Set([...NON_TEXT_ELEMENTS, 'select', 'textarea', 'datalist', 'option', 'optgroup']);
/** Elements a label can label (HTML: labelable elements; an input of type hidden is not one). */
const LABELABLE = new Set(['button', 'input', 'meter', 'output', 'progress', 'select', 'textarea']);

/** True for a value that says something: it is there and shows a character. @param {string|null} value */
export const filled = (value) => value !== null && hasVisibleText(value);

/** @param {DomNode} node */
export const roleOf = (node) => (attr(node, 'role') ?? '').trim().toLowerCase().split(/\s+/, 1)[0];

/** The input types HTML defines. */
const INPUT_TYPES = new Set(['hidden', 'text', 'search', 'tel', 'url', 'email', 'password', 'date', 'month', 'week', 'time',
  'datetime-local', 'number', 'range', 'color', 'checkbox', 'radio', 'file', 'submit', 'image', 'reset', 'button']);
/** No type has one of these characters, and the placeholder of a template does: `{{type}}`, `[[type]]`, `<%= type %>`, `${type}`. */
const IN_PLACEHOLDER = /[{[<%$]/;

/**
 * The type a browser gives an `<input>`, and the attribute as written where HTML does not define it: such an input is a
 * text field, as one without the attribute is (HTML: the missing and the invalid value default are both the Text state; a
 * space beside a type makes it invalid). A template's placeholder stays as written: a type not known here takes its place.
 * @param {DomNode} node
 * @returns {{type: string, type_written?: string}}
 */
export function inputType(node) {
  const written = attr(node, 'type') ?? '';
  const type = written.toLowerCase();
  if (INPUT_TYPES.has(type) || IN_PLACEHOLDER.test(type)) return { type: clip(type, MAX_TYPE_CHARS) };
  return written === '' ? { type: 'text' } : { type: 'text', type_written: clip(written, MAX_TYPE_CHARS) };
}

/** What `silent` said of each element: thousands of labels and named elements may share the elements around them. @type {WeakMap<DomNode, boolean>} */
const silences = new WeakMap();

/**
 * True when the element's own markup takes it and its content out of what assistive technology reads: the `hidden`
 * attribute (not `until-found`), `aria-hidden="true"`, or an inline `display: none` or `visibility: hidden`. Text moved
 * off-screen is still read (the usual way to label for screen readers only).
 * @param {DomNode} node
 */
function silent(node) {
  const known = silences.get(node);
  if (known !== undefined) return known;
  const hidden = attr(node, 'hidden');
  const style = styleOf(node);
  const result = (hidden !== null && hidden.trim().toLowerCase() !== 'until-found') || isAriaHidden(node)
    || style.get('display') === 'none' || ['hidden', 'collapse'].includes(style.get('visibility') ?? '');
  silences.set(node, result);
  return result;
}

/** True when the element or one of the `MAX_ANCESTORS` around it is `silent`. @param {DomNode} node */
function silenced(node) {
  /** @type {DomNode|null} */
  let at = node;
  for (let depth = 0; at !== null && depth <= MAX_ANCESTORS; depth += 1) {
    if (silent(at)) return true;
    at = at.parentNode ?? null;
  }
  return false;
}

/**
 * True when the element's own markup hides it and its content from visitors: what `silent` names, or an inline
 * off-screen position.
 * @param {DomNode} node @param {FormsState} state
 */
export function hidesItself(node, state) {
  const known = state.ownHidden.get(node);
  if (known !== undefined) return known;
  const result = silent(node) || offscreen(styleOf(node));
  state.ownHidden.set(node, result);
  return result;
}

/**
 * True for an element a label can label.
 * @param {DomNode} node
 */
export function isLabelable(node) {
  const tag = node.tagName ?? '';
  return LABELABLE.has(tag) && !(tag === 'input' && inputType(node).type === 'hidden');
}

/**
 * The `alt` of an image that has one, even an empty one, which says that the image has no name (HTML-AAM, `img`), else
 * the `title` of the element.
 * @param {DomNode} node
 */
const altOrTitle = (node) => attr(node, node.tagName === 'img' && attr(node, 'alt') !== null ? 'alt' : 'title');

/** An element that Chrome shows as an image, so that its `title` names it: `<img>`, `<svg>` or `role="img"`. @param {DomNode} node */
const isPicture = (node) => node.tagName === 'img' || node.tagName === 'svg' || roleOf(node) === 'img';

/** What `speaks` said of each text and element. @type {WeakMap<DomNode, boolean>} */
const spoken = new WeakMap();

/**
 * Whether a text, or an element by its attributes, says something. Read once, for a page may put thousands of labels
 * and named elements around one long text.
 * @param {DomNode} node
 */
function speaks(node) {
  let result = spoken.get(node);
  if (result === undefined) {
    result = node.nodeName === '#text' ? hasVisibleText(node.value ?? '')
      : filled(attr(node, 'aria-label')) || (isPicture(node) && filled(altOrTitle(node)));
    spoken.set(node, result);
  }
  return result;
}

/**
 * Whether something inside an element names it, as accessible name computation reads content (accname 1.2): text that
 * shows something, an element with an `aria-label`, or an image by its `alt` or, without one, its `title`. The `title` of
 * any other element inside gives none: Chrome has no name for a button with a titled icon. Left out are the elements of
 * `notText` and what its markup takes out of the accessibility tree (`silent`), unless the element is taken out as a
 * whole (`silenced`): then only a label's `for` or a reference leads to it, with all it holds.
 * @param {DomNode} root @param {Set<string>} notText
 */
function contentNames(root, notText) {
  /** Whether the element is taken out as a whole, asked at the first part that is. @type {boolean|undefined} */
  let hidden;
  // In document order, so that the element's own first text is found at once even when labels are nested deeply.
  /** @type {DomNode[]} */
  const stack = [...(root.childNodes ?? [])].reverse();
  for (let budget = MAX_NAME_NODES; stack.length > 0 && budget > 0; budget -= 1) {
    const node = /** @type {DomNode} */ (stack.pop());
    if (node.nodeName === '#text') {
      if (speaks(node)) return true;
      continue;
    }
    if (!node.tagName || notText.has(node.tagName) || (silent(node) && !(hidden ??= silenced(root)))) continue;
    if (speaks(node)) return true;
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
  }
  return false;
}

/**
 * Whether a label gives a name of its own: its `aria-label`, or its content outside the controls it holds.
 * @param {DomNode} label
 */
export const labelHasText = (label) => filled(attr(label, 'aria-label')) || contentNames(label, NOT_LABEL_TEXT);

/**
 * Whether a button, or an element that `aria-labelledby` names, gives a name: its own `aria-label`, `title` or, for an
 * image, `alt`, or its content (an SVG `<title>` gives its text).
 * Answered once per element (`state.namesGiven`): any number of controls may name the same large element.
 * @param {DomNode} node @param {FormsState} state
 */
export function givesName(node, state) {
  const known = state.namesGiven.get(node);
  if (known !== undefined) return known;
  const result = filled(attr(node, 'aria-label')) || filled(altOrTitle(node)) || contentNames(node, NON_TEXT_ELEMENTS);
  state.namesGiven.set(node, result);
  return result;
}

/** The ids an element's `aria-labelledby` names, the first ten. @param {DomNode} node */
export function labelledbyIds(node) {
  const ids = attr(node, 'aria-labelledby');
  return ids === null ? [] : ids.split(/[\t\n\f\r ]+/).filter(Boolean).slice(0, 10);
}

/**
 * What `aria-labelledby` gives an element, once every id of the page is known: a name from another element, none, or
 * `unknown` when an id is past the remembered ones and could give it.
 * @param {string[]} ids @param {DomNode} node @param {FormsState} state
 * @returns {'name'|'unknown'|'none'}
 */
export function referencedName(ids, node, state) {
  const targets = ids.map((id) => state.firstById.get(id));
  if (targets.some((target) => target !== undefined && target !== node && givesName(target, state))) return 'name';
  return state.idsFull && targets.includes(undefined) ? 'unknown' : 'none';
}

/** What `labelWords` read of each element. @type {WeakMap<DomNode, string>} */
const labelsRead = new WeakMap();

/**
 * The words that a label, or an element that `aria-labelledby` names, gives a control: its `aria-label`, else its content,
 * else its `alt` or `title`; '' when none says anything. Of the content, the fields and buttons in it are left out and, unless
 * the element is hidden as a whole, its hidden parts. The lines of `linesOf` stay apart, so that a hint is not taken for a
 * part of the question; white space is collapsed within each, and `MAX_NAME_CHARS` characters are kept in all.
 * Read once per element: any number of controls may stand in one label.
 * @param {DomNode} node
 */
export function labelWords(node) {
  const known = labelsRead.get(node);
  if (known !== undefined) return known;
  /** Whether the element is hidden as a whole, asked at the first part that is. @type {boolean|undefined} */
  let hidden;
  const own = attr(node, 'aria-label');
  const lines = filled(own) ? [own ?? ''] : linesOf(node, MAX_NAME_CHARS, (part) => silent(part) && !(hidden ??= silenced(node)));
  const said = (lines.some(filled) ? lines : [altOrTitle(node) ?? '']).map(collapseWhitespace).filter(filled);
  const words = clip(said.join('\n'), MAX_NAME_CHARS);
  labelsRead.set(node, words);
  return words;
}

/**
 * The words an element gives a link whose `aria-labelledby` names it: its `aria-label`, else its text, else its `alt` or
 * `title`; '' when none says anything. Read once per element (`state.wordsGiven`): any number of links may name the same large one.
 * @param {DomNode} node @param {FormsState} state
 */
function wordsGiven(node, state) {
  const known = state.wordsGiven.get(node);
  if (known !== undefined) return known;
  const said = [attr(node, 'aria-label'), textOf(node, true, MAX_NAME_CHARS, true), altOrTitle(node)].find(filled) ?? '';
  const words = clip(collapseWhitespace(said), MAX_NAME_CHARS);
  state.wordsGiven.set(node, words);
  return words;
}

/**
 * The words `aria-labelledby` gives a link or a control, once every id of the page is known: those of each element it
 * names, in its order, the link itself too when it is listed. Null when they are not known, because an id is past the
 * remembered ones or the reading of the ids failed; undefined when no element says anything.
 * @param {string[]} ids @param {FormsState} state
 * @param {(node: DomNode, state: FormsState) => string} [wordsOf]  How an element is read: as for a link by default, for a control `labelWords`.
 * @param {string} [between]  What stands between two elements: a new line for a control, like the parts of a label.
 */
export function referencedWords(ids, state, wordsOf = wordsGiven, between = ' ') {
  const targets = ids.map((id) => state.firstById.get(id));
  if (state.failed || (state.idsFull && targets.includes(undefined))) return null;
  const words = targets.map((target) => (target === undefined ? '' : wordsOf(target, state))).filter(filled);
  return words.length === 0 ? undefined : clip(words.join(between), MAX_NAME_CHARS);
}

/**
 * Remember, for every label around a labelable element, the first labelable element it holds: only that one is
 * labelled by it (HTML). Called for every labelable element in document order.
 * @param {DomNode} node @param {FormsState} state
 */
export function markLabelable(node, state) {
  let parent = node.parentNode ?? null;
  for (let depth = 0; parent && parent.tagName && depth < MAX_ANCESTORS; depth += 1) {
    if (parent.tagName === 'label' && !state.labelFirst.has(parent)) state.labelFirst.set(parent, node);
    parent = parent.parentNode ?? null;
  }
}

/**
 * True when an element around a control is a label that names it: the label has text and either has a non-empty `for` that
 * is exactly the control's id, or has no `for` attribute at all and the control is its first labelable element; a `for`
 * attribute, even empty, means the label does not label what it wraps unless it names it.
 * @param {DomNode} around @param {DomNode} node  The control. @param {FormsState} state @param {string|null} rawId
 */
function wrapsAndNames(around, node, state, rawId) {
  if (around.tagName !== 'label' || state.labelText.get(around) !== true) return false;
  const target = attr(around, 'for');
  return target === null ? state.labelFirst.get(around) === node : target !== '' && target === rawId;
}

/**
 * What the elements around a control say about it: whether one hides it, the form it is in, the label around it that
 * names it (the innermost one that does, when labels are nested), and whether every element above it was looked at
 * (`complete`; when not, the control is not judged).
 * @param {DomNode} node @param {FormsState} state @param {string|null} rawId  The control's `id` as written.
 */
export function surroundings(node, state, rawId) {
  let hidden = hidesItself(node, state);
  /** @type {number|null} */
  let form = null;
  /** @type {DomNode|null} */
  let label = null;
  let parent = node.parentNode ?? null;
  let depth = 0;
  for (; parent && parent.tagName && depth < MAX_ANCESTORS; depth += 1) {
    if (!hidden && hidesItself(parent, state)) hidden = true;
    if (form === null && state.formIndex.has(parent)) form = /** @type {number} */ (state.formIndex.get(parent));
    if (label === null && wrapsAndNames(parent, node, state, rawId)) label = parent;
    parent = parent.parentNode ?? null;
  }
  return { hidden, form, label, complete: !(parent && parent.tagName) };
}

/**
 * True when `ancestor` is an element around `node`.
 * @param {DomNode} node @param {DomNode} ancestor
 */
export function isInside(node, ancestor) {
  let parent = node.parentNode ?? null;
  for (let depth = 0; parent && depth < MAX_ANCESTORS; depth += 1) {
    if (parent === ancestor) return true;
    parent = parent.parentNode ?? null;
  }
  return false;
}

/** @param {DomNode} form @param {DomNode} node */
export function isSearchForm(form, node) {
  if (roleOf(form) === 'search') return true;
  let parent = node.parentNode ?? null;
  for (let depth = 0; parent && parent.tagName && depth < MAX_ANCESTORS; depth += 1) {
    if (parent.tagName === 'search' || roleOf(parent) === 'search') return true;
    parent = parent.parentNode ?? null;
  }
  return false;
}
