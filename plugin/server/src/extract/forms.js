// What the cro module reads from a page (rule set 0.2.1): its forms, the visible
// controls with the source of their accessible name, the IAB TCF consent API
// stub and the first action element. Pure; html.js walks the document and calls
// these for every element. Since rule set 0.2.2 also the WebMCP attributes of
// each form and the buttons without a name (ai module), and since 0.3.11 the words that name a control. Only the markup
// is read: nothing is ever typed into a form, no form is submitted and no action URL is requested.

/** @import { ButtonExample, ButtonsRecord, ControlRecord, FirstAction, FormRecord, FormsRecord, NameSource } from '../types.js' */
/** @import { DomNode } from './dom.js' */
/** @import { Frame } from './html-elements.js' */

import { clip, collapseWhitespace } from '../util/strings.js';
import { normalizeUrl } from '../util/url.js';
import { countWords } from '../util/words.js';
import { attr, lineOf } from './dom.js';
import { isValidAutocomplete } from '../util/autofill.js';
import { filled, givesName, inputType, isInside, isLabelable, isSearchForm, labelHasText, labelWords, labelledbyIds, markLabelable, referencedName, referencedWords, roleOf, surroundings } from './form-markup.js';

export const MAX_FORMS = 50;
export const MAX_CONTROLS = 200;
/** Controls looked at, hidden ones included; the rest of a page's controls are not read. */
export const MAX_SEEN_CONTROLS = 2000;
/** Element ids remembered per page (the first element of each); a name past this is not judged. */
export const MAX_IDS = 20_000;
/** Buttons looked at per page, hidden ones included, and the unnamed ones kept as examples. */
export const MAX_SEEN_BUTTONS = 2000;
export const MAX_BUTTON_EXAMPLES = 20;
/** Bindings a framework sets an input button's label with. */
const VALUE_BINDINGS = [':value', 'v-bind:value', 'x-bind:value', '[value]', '[attr.value]'];
const SHORT = 100;
/** Only the start of an inline script is searched for the consent API's name. */
const SCRIPT_PREFIX = 65_536;
/** Input types that are not filled in by the visitor. */
const NOT_FILLED = new Set(['hidden', 'submit', 'reset', 'button', 'image']);
const ACTION_INPUTS = new Set(['submit', 'button', 'image']);
/** Framework bindings whose value, set by a script, names the control (as `:alt` gives an image its text, media module). */
const NAME_BINDINGS = [':aria-label', 'v-bind:aria-label', 'x-bind:aria-label', '[aria-label]', '[attr.aria-label]',
  ':aria-labelledby', 'v-bind:aria-labelledby', '[attr.aria-labelledby]', ':title', 'v-bind:title', 'x-bind:title', '[title]', '[attr.title]'];
const PLACEHOLDER_BINDINGS = [':placeholder', 'v-bind:placeholder', 'x-bind:placeholder', '[placeholder]', '[attr.placeholder]'];

/**
 * A visible control while the page is read; its name sources are resolved once
 * every label and id of the page is known.
 * @typedef {Object} PendingControl
 * @property {DomNode} node
 * @property {ControlRecord} record
 * @property {string|null} rawId      Its `id` exactly as written: ids, `for` and `form` match exactly, never trimmed or clipped.
 * @property {number|null} form       The form around it.
 * @property {string|null} formAttr   Its `form` attribute as written, which names a form by id and wins over the form around it.
 * @property {string[]} labelledby
 * @property {Exclude<NameSource, 'labelledby'|'label'|'wrapping_label'|'unknown'>|null} own  The source its own attributes give.
 * @property {DomNode|null} wrapping  The label around it that names it.
 */

/**
 * A visible button whose name may depend on the ids `aria-labelledby` names, which are known only once the page is read.
 * @typedef {Object} PendingButton
 * @property {DomNode} node
 * @property {string|null} rawId  Its `id` exactly as written, for a label's `for`.
 * @property {ButtonExample} example
 * @property {boolean} named      Its own attributes, a label around it or its content give it a name.
 * @property {string[]} labelledby
 */

/**
 * @typedef {Object} FormsState
 * @property {string} baseUrl
 * @property {FormRecord[]} forms
 * @property {WeakMap<DomNode, number>} formIndex
 * @property {Map<string, number>} formIds
 * @property {PendingControl[]} pending
 * @property {Map<string, DomNode>} firstById  The first element with each id, up to `MAX_IDS` ids (the one a label or
 *   `aria-labelledby` names).
 * @property {boolean} idsFull         More ids than `MAX_IDS`: a name an unremembered id gives is not known.
 * @property {Map<string, DomNode>} labelFor  The first label that gives a name for each `for` value, as written.
 * @property {WeakMap<DomNode, boolean>} labelText  Whether each label gives a name of its own.
 * @property {WeakMap<DomNode, DomNode>} labelFirst  The first labelable element of each label, the only one it labels.
 * @property {WeakMap<DomNode, boolean>} namesGiven  Whether each element `aria-labelledby` names gives a name, answered once.
 * @property {WeakMap<DomNode, string>} wordsGiven  The words each element that a link's `aria-labelledby` names gives, read once.
 * @property {WeakMap<DomNode, boolean>} ownHidden  Whether each element looked at hides itself and its content.
 * @property {number} seen
 * @property {number} hidden
 * @property {number} unjudged         Controls not judged because the elements above them could not all be read.
 * @property {number} unread           Controls past the `MAX_SEEN_CONTROLS` looked at.
 * @property {boolean} tcf
 * @property {number} elements        Elements of the body read so far.
 * @property {{node: DomNode, elements: number, text: number}|null} main  Where the first main element starts.
 * @property {{inMain: boolean, tag: 'button'|'input', elements: number, text: number, line: number|null}|null} action
 * @property {PendingButton[]} buttons
 * @property {number} buttonsSeen
 * @property {Set<string>} limits
 * @property {boolean} failed
 */

/**
 * @param {string} baseUrl  The page's base URL, for the forms' action.
 * @returns {FormsState}
 */
export function formsState(baseUrl) {
  return {
    baseUrl, forms: [], formIndex: new WeakMap(), formIds: new Map(), pending: [], firstById: new Map(), idsFull: false, labelFor: new Map(),
    labelText: new WeakMap(), labelFirst: new WeakMap(), namesGiven: new WeakMap(), wordsGiven: new WeakMap(), ownHidden: new WeakMap(), seen: 0, hidden: 0, unjudged: 0, unread: 0, tcf: false, elements: 0, main: null, action: null,
    buttons: [], buttonsSeen: 0, limits: new Set(), failed: false,
  };
}

/** @returns {FormsRecord} The record of a page without HTML content. */
export function emptyForms() {
  return { forms: [], controls: [], hidden_controls: 0, tcf_stub: false, first_action: null, buttons: { visible: 0, unnamed: 0, examples: [] } };
}

/** @param {string|null} value @returns {string|null} */
const short = (value) => {
  const trimmed = collapseWhitespace(value ?? '');
  return trimmed === '' ? null : clip(trimmed, SHORT);
};

/**
 * @param {DomNode} node @param {Frame} frame @param {FormsState} state @param {'button'|'input'} tag @param {number} textAt
 */
function actionElement(node, frame, state, tag, textAt) {
  if (!frame.body || state.action?.inMain) return;
  const inMain = state.main !== null && isInside(node, state.main.node);
  if (state.action !== null && !inMain) return;
  state.action = { inMain, tag, elements: state.elements - 1, text: textAt, line: lineOf(node) };
}

/** @param {DomNode} node @param {FormsState} state */
function readForm(node, state) {
  if (state.forms.length >= MAX_FORMS) {
    state.limits.add('forms');
    return;
  }
  const index = state.forms.length;
  const rawId = attr(node, 'id');
  const raw = attr(node, 'action');
  state.formIndex.set(node, index);
  if (rawId !== null && rawId !== '' && !state.formIds.has(rawId)) state.formIds.set(rawId, index);
  state.forms.push({
    line: lineOf(node), id: short(rawId), name: short(attr(node, 'name')),
    action: filled(raw) ? normalizeUrl(/** @type {string} */ (raw).trim(), state.baseUrl) : null,
    method: clip((attr(node, 'method') ?? '').trim().toLowerCase() || 'get', 20), search: isSearchForm(node, node), fields: 0,
    tool_name: short(attr(node, 'toolname')), tool_description: short(attr(node, 'tooldescription')),
  });
}

/**
 * @param {DomNode} node @param {'input'|'select'|'textarea'} tag @param {{type: string, type_written?: string}} typed @param {FormsState} state
 */
function readControl(node, tag, typed, state) {
  if (state.seen >= MAX_SEEN_CONTROLS) {
    state.limits.add('forms.controls');
    state.unread += 1;
    return;
  }
  state.seen += 1;
  const rawId = attr(node, 'id');
  const { hidden, form, label, complete } = surroundings(node, state, rawId);
  if (!complete) {
    // An element above it that was not looked at could hide it: not judged rather than judged visible.
    state.unjudged += 1;
    state.limits.add('forms.depth');
    return;
  }
  if (hidden) {
    state.hidden += 1;
    return;
  }
  const own = filled(attr(node, 'aria-label')) ? 'aria_label'
    : filled(attr(node, 'title')) ? 'title'
      : NAME_BINDINGS.some((name) => attr(node, name) !== null) ? 'binding'
        : filled(attr(node, 'placeholder')) || PLACEHOLDER_BINDINGS.some((name) => attr(node, name) !== null) ? 'placeholder' : null;
  const autocomplete = attr(node, 'autocomplete');
  state.pending.push({
    node,
    record: {
      form: null, tag, ...typed, name: short(attr(node, 'name')), id: short(rawId),
      autocomplete: autocomplete === null ? null : clip(collapseWhitespace(autocomplete), SHORT),
      autocomplete_valid: autocomplete === null ? null : isValidAutocomplete(autocomplete), named_by: 'none',
      paste_blocked: tag !== 'select' && /return\s*false|preventdefault/i.test(attr(node, 'onpaste') ?? ''), line: lineOf(node),
    },
    rawId, form, formAttr: attr(node, 'form'), labelledby: labelledbyIds(node),
    own: /** @type {PendingControl['own']} */ (own), wrapping: label,
  });
}

/**
 * A `<button>`, or an `<input>` of type button or image: whether it is visible and, when it is, whether its own
 * attributes, a label around it or its content name it (HTML-AAM: `aria-label`, its label, the content for a button,
 * `value` for an input button, `alt` for an image button, then `title`; a framework binding of any of them counts as a
 * name). An input of type submit or reset is named by the browser and is not read.
 * @param {DomNode} node @param {'button'|'input'} tag @param {string} type @param {FormsState} state
 */
function readButton(node, tag, type, state) {
  if (state.buttonsSeen >= MAX_SEEN_BUTTONS) {
    state.limits.add('forms.buttons');
    return;
  }
  state.buttonsSeen += 1;
  const rawId = attr(node, 'id');
  const { hidden, label, complete } = surroundings(node, state, rawId);
  if (hidden || !complete) return;
  const content = tag === 'button' ? givesName(node, state)
    : type === 'image' ? filled(attr(node, 'alt'))
      : filled(attr(node, 'value')) || VALUE_BINDINGS.some((name) => attr(node, name) !== null);
  const named = label !== null || content || filled(attr(node, 'aria-label')) || filled(attr(node, 'title')) || NAME_BINDINGS.some((name) => attr(node, name) !== null);
  state.buttons.push({
    node, rawId, named, example: { tag, type: clip(type, 30), line: lineOf(node) },
    labelledby: labelledbyIds(node),
  });
}

/**
 * @param {DomNode} node @param {Frame} frame @param {FormsState} state @param {number} textAt
 */
function read(node, frame, state, textAt) {
  const tag = /** @type {string} */ (node.tagName);
  if (frame.body) state.elements += 1;
  const id = attr(node, 'id');
  if (id !== null && id !== '' && !state.firstById.has(id)) {
    if (state.firstById.size < MAX_IDS) state.firstById.set(id, node);
    else state.idsFull = true;
  }
  if (isLabelable(node)) markLabelable(node, state);
  if (state.main === null && frame.body && (tag === 'main' || roleOf(node) === 'main')) state.main = { node, elements: state.elements, text: textAt };
  if (tag === 'form') readForm(node, state);
  else if (tag === 'label') {
    const text = labelHasText(node);
    state.labelText.set(node, text);
    const target = attr(node, 'for');
    if (target && text && !state.labelFor.has(target)) state.labelFor.set(target, node);
  } else if (tag === 'script') {
    if (!state.tcf && attr(node, 'src') === null && (node.childNodes?.[0]?.value ?? '').slice(0, SCRIPT_PREFIX).includes('__tcfapi')) state.tcf = true;
  } else if (tag === 'iframe') {
    if (attr(node, 'name') === '__tcfapiLocator') state.tcf = true;
  } else if (tag === 'button') {
    actionElement(node, frame, state, 'button', textAt);
    if (frame.body) readButton(node, 'button', (attr(node, 'type') ?? '').trim().toLowerCase() || 'submit', state);
  } else if (tag === 'input' || tag === 'select' || tag === 'textarea') {
    const typed = tag === 'input' ? inputType(node) : { type: tag };
    const { type } = typed;
    if (tag === 'input' && ACTION_INPUTS.has(type)) actionElement(node, frame, state, 'input', textAt);
    if (tag === 'input' && frame.body && (type === 'button' || type === 'image')) readButton(node, 'input', type, state);
    if (!(tag === 'input' && NOT_FILLED.has(type))) readControl(node, tag, typed, state);
  }
}

/**
 * Remember the id of an element outside the HTML namespace (an SVG `<title>` that `aria-labelledby` names). Nothing
 * else of such an element is read.
 * @param {DomNode} node
 * @param {FormsState} state
 */
export function visitForeignElement(node, state) {
  if (state.failed) return;
  const id = attr(node, 'id');
  if (id === null || id === '' || state.firstById.has(id)) return;
  if (state.firstById.size < MAX_IDS) state.firstById.set(id, node);
  else state.idsFull = true;
}

/**
 * Read what one element adds. An error stops the reading of this page's forms
 * (the record is then marked `failed`) and never the rest of the extraction.
 * Caps: `MAX_FORMS` forms, `MAX_SEEN_CONTROLS` controls looked at.
 * @param {DomNode} node
 * @param {Frame} frame
 * @param {FormsState} state
 * @param {number} textAt  How many pieces of visible text the walk has collected so far.
 */
export function visitForms(node, frame, state, textAt) {
  if (state.failed) return;
  try {
    read(node, frame, state, textAt);
  } catch {
    state.failed = true;
  }
}

/**
 * Whether a `<label for>` names a control or a button; `unknown` when its id is past the remembered ones, because an
 * element before it may have the same id and would be the labelled one.
 * @param {{rawId: string|null, node: DomNode}} control @param {FormsState} state
 * @returns {'label'|'unknown'|'none'}
 */
function labelledByFor({ rawId, node }, state) {
  if (rawId === null || !state.labelFor.has(rawId)) return 'none';
  const first = state.firstById.get(rawId);
  if (first === node) return 'label';
  return first === undefined && state.idsFull ? 'unknown' : 'none';
}

/**
 * @param {PendingControl} control @param {FormsState} state
 * @returns {NameSource}
 */
function nameSource(control, state) {
  const referenced = referencedName(control.labelledby, control.node, state);
  if (referenced === 'name') return 'labelledby';
  if (control.own === 'aria_label') return 'aria_label';
  const label = labelledByFor(control, state);
  if (label !== 'none') return label;
  if (control.wrapping !== null) return 'wrapping_label';
  return control.own ?? referenced;
}

/**
 * The words that name a control, from the source its record gives; null when they are not known, a script sets them or
 * nothing names it.
 * @param {PendingControl} control @param {FormsState} state
 * @returns {string|null|undefined}
 */
function nameGiven({ node, record, rawId, labelledby, wrapping }, state) {
  const label = record.named_by === 'label' ? state.labelFor.get(rawId ?? '') : wrapping;
  switch (record.named_by) {
    case 'labelledby': return referencedWords(labelledby, state, labelWords, '\n');
    case 'label':
    case 'wrapping_label': return label && labelWords(label);
    case 'aria_label': return short(attr(node, 'aria-label'));
    case 'title':
    case 'placeholder': return short(attr(node, record.named_by));
    default: return null;
  }
}

/** The record of a control that is kept, with the words that name it. @param {PendingControl} control @param {FormsState} state @returns {ControlRecord} */
function keptRecord(control, state) {
  const label = nameGiven(control, state);
  return label ? { ...control.record, label } : control.record;
}

/**
 * The forms record of a page once it was walked: the name source of each
 * control, the form each belongs to, the field count of each form (a group of
 * radio buttons with one name counts once), and the
 * first action element with the words before it in `text`.
 * @param {FormsState} state
 * @param {string[]} text  The pieces of visible text the walk collected.
 * @returns {FormsRecord}
 */
export function formsRecord(state, text) {
  if (state.failed) return { ...emptyForms(), failed: true };
  try {
    /** Radio button groups already counted, as `<form index> <name>`: a group is one field (since rule set 0.2.6). */
    const radioGroups = new Set();
    for (const control of state.pending) {
      const form = control.formAttr !== null ? (state.formIds.get(control.formAttr) ?? null) : control.form;
      control.record.form = form;
      control.record.named_by = nameSource(control, state);
      if (form !== null) {
        // The HTML standard groups radio buttons with the same form owner and the same non-empty name.
        const group = control.record.type === 'radio' && control.record.name !== null && control.record.name !== '' ? `${form} ${control.record.name}` : null;
        if (group === null || !radioGroups.has(group)) state.forms[form].fields += 1;
        if (group !== null) radioGroups.add(group);
        if (control.record.type === 'search') state.forms[form].search = true;
      }
    }
    if (state.pending.length > MAX_CONTROLS) state.limits.add('forms.controls');
    if (state.pending.some((control) => control.record.named_by === 'unknown')) state.limits.add('forms.ids');
    return {
      forms: state.forms, controls: state.pending.slice(0, MAX_CONTROLS).map((control) => keptRecord(control, state)), hidden_controls: state.hidden,
      ...(state.unjudged > 0 ? { unjudged_controls: state.unjudged } : {}),
      ...(state.pending.length > MAX_CONTROLS ? { visible_controls: state.pending.length } : {}),
      ...(state.unread > 0 ? { unread_controls: state.unread } : {}),
      tcf_stub: state.tcf, first_action: firstAction(state, text), buttons: buttonsRecord(state),
    };
  } catch {
    return { ...emptyForms(), failed: true };
  }
}

/**
 * Whether a button has a name, once every label and id of the page is known; `unknown` when an id past the remembered
 * ones could give it.
 * @param {PendingButton} button @param {FormsState} state
 * @returns {'name'|'unknown'|'none'}
 */
function buttonName(button, state) {
  if (button.named) return 'name';
  const answers = [referencedName(button.labelledby, button.node, state), labelledByFor(button, state)];
  if (answers.includes('name') || answers.includes('label')) return 'name';
  return answers.includes('unknown') ? 'unknown' : 'none';
}

/**
 * The visible buttons of the page and those without a name. A button whose name is not known is not judged.
 * @param {FormsState} state
 * @returns {ButtonsRecord}
 */
function buttonsRecord(state) {
  const names = state.buttons.map((button) => buttonName(button, state));
  const unnamed = state.buttons.filter((_, index) => names[index] === 'none');
  return {
    visible: names.filter((name) => name !== 'unknown').length, unnamed: unnamed.length,
    examples: unnamed.slice(0, MAX_BUTTON_EXAMPLES).map((button) => button.example),
  };
}

/**
 * @param {FormsState} state @param {string[]} text
 * @returns {FirstAction|null}
 */
function firstAction(state, text) {
  const { action, main } = state;
  // With a main element, only an action inside it counts: one in the header comes before the page's own content.
  if (action === null || (main !== null && !action.inMain)) return null;
  const from = action.inMain && main !== null ? main : { elements: 0, text: 0 };
  const before = text.slice(from.text, action.text).join('');
  return {
    in_main: action.inMain, tag: action.tag, words_before: countWords(before),
    elements_before: Math.max(0, action.elements - from.elements), line: action.line,
  };
}

/**
 * The caps the reading of a page's forms reached: `forms`, `forms.controls`, `forms.ids` (an id that could give a
 * name was past the remembered ones) and `forms.depth` (a control whose ancestors could not all be read).
 * @param {FormsState} state
 * @returns {string[]}
 */
export function formsLimits(state) {
  return [...state.limits].sort();
}
