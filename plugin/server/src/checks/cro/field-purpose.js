// What a form field asks the visitor for (cro module, rule set 0.3.11), by its name or id, the words that label it and the
// kind of element it is. Pure.
//
// One word is not enough: `phone_model` holds a phone and asks for a device, `email_frequency` holds an email and offers
// "every week", "Email or phone" takes either. A word for a personal detail counts when no word beside it says that
// something else is asked for, and when the element can take the answer. A word that is not among them (field-words.js)
// changes nothing: `email_footer` is an email address.

import { ABOUT, A_CODE, CODE, CODE_PLACE, FOR_A_CHECK, IN_PORTUGUESE, KINDS, LAYOUT_WORDS, NAMES_NUMBER, NAMES_PHONE, NOT_PERSONAL, OF_A_PLACE, OR, OR_COMMA, PART_FIRST, REQUEST, SEND_TO, SIDES, TO_TYPE, UP_TO_FOR, WAS_SENT, WHICH_DEVICE, WHOLE_NUMBER } from './field-words.js';

/** @import { ControlRecord } from '../../types.js' */
/** @import { Entry } from './field-words.js' */

/** "or" where a line, a bracket or a colon begins or ends with it. */
const OR_AT_END = 'or|oder|veya|ou?|oppure|of';
/** What stands between two things that a label says and does not part them. */
const GOES_ON = new RegExp([
  // A bracket or a colon before two things to choose from and nothing else: "Contact (email or phone)", "Login: email or phone".
  // After "type" and the like they are the answers: "Phone type (home or work)".
  `(?<!\\b(?:type|os|size) ?)[([:] ?(?=[^ ()]+(?: [^ ()]+){0,2} (?:${OR_AT_END}) [^ ()]+(?: [^ ()]+){0,2} ?(?:[)\\]\\n]|$))`,
  // A bracket or a colon before "or", or before what a phone is: "Email (or phone)", "Handy (Marke und Modell)".
  `[([:] ?(?=(?:${OR_AT_END}|make and|brand|model[a-z]*|mark[ae]|marca|marque|merk|hersteller)\\b)`,
  // A new line before "or" with one thing after it: "Email", "or phone number". More words can say anything: "or call our phone line".
  `\\n(?=(?:${OR_AT_END})[ \\n](?:\\S+(?: (?:number|numara\\S*))?|numero d[ei] \\S+)(?:\\n|$))`,
  // A new line after a word or a sign that joins: "Email /", "Phone"; "Model of", "your phone".
  `(?<=\\b(?:${OR_AT_END}|del?|di|do|du|de[sr])|[/,])\\n`,
].join('|'), 'gi');
/** Where the first thing that a label says ends: at a line, another bracket or colon, a question mark, a dash or the end of a sentence (not at "bzw." and "od.", German for "or"). */
const LABEL_END = /[\n([:;?!–—]| - |(?<!\b(?:bzw|od))\. (?=\p{Lu})/u;
/** Single letters that stand for one word ("P.O. Box", "c/o"), but not the Spanish and Italian "and/or" (y/o, e/o). */
const INITIALS = /\b(?![ey]\/o\b)[a-z][./][a-z]\b\.?/gi;
/** The French "where", which is "or" without its accent: "E-mail où recevoir le code". */
const WHERE = /où/gi;
/** A part of a label that only counts: "Step 1", "Question 3". */
const COUNTS = /^\p{L}+ \d+\s*$/u;

/** @param {string} text */
const withoutAccents = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '');

/**
 * The words of a text and its commas in small letters, with one space between them and at both ends. The way by the
 * capitals joins letters that share one: ı and i, ß and ss.
 * @param {string} text
 */
const spaced = (text) => ` ${text.replaceAll(',', ' , ').toLowerCase().toUpperCase().toLowerCase().split(/[^a-z0-9,]+/).filter(Boolean).join(' ')} `;

/**
 * The words of a name, an id or a whole label: divided at anything that is not a letter or digit and at a change from a
 * small letter to a capital, accents removed (`billingFirstName` and `billing_first-name` read "billing first name").
 * @param {string|null|undefined} value
 */
const wordsOfText = (value) => spaced(withoutAccents(value ?? '').replace(/([a-z])([A-Z])/g, '$1 $2'));

/**
 * The words of a control's name and id, with a space before and after each.
 * @param {ControlRecord} control
 */
export const nameWords = (control) => wordsOfText(`${control.name ?? ''} ${control.id ?? ''}`);

/**
 * The words of the first thing that a control's label says, a slash read as "or" and "&" as "and", without a request to
 * type; none without a label. What has no letter or only counts is passed over: "1. Email or phone".
 * @param {ControlRecord} control
 */
function wordsOfLabel(control) {
  const label = withoutAccents((control.label ?? '').replace(WHERE, 'where')).replace(GOES_ON, ' ').replace(INITIALS, (letters) => letters.replace(/[./]/g, ''));
  const said = label.split(LABEL_END).find((part) => /\p{L}/u.test(part) && !COUNTS.test(part)) ?? '';
  return spaced(said.replace(/[/|]/g, ' or ').replace(/[&+]/g, ' and ')).replace(REQUEST, ' ');
}

/**
 * Whether an "or" stands close between two different kinds of one group, with single words that name none passed over
 * ("Phone, fax or email"). In a long sentence, after another word for one of them and in what one of them is for, it
 * joins something else: "Enter your email for updates by mail or phone", "Email for news or a promo code".
 * @param {string} text
 */
function joinsTwo(text) {
  const said = IN_PORTUGUESE.test(text) ? text.replaceAll(' o ', ' ') : text;
  if (!OR.test(said)) return false;
  const parts = said.split(OR_COMMA).map((part) => part.trim());
  return SIDES.some((group) => {
    const kindOf = (/** @type {string} */ words) => group.find(([, pattern]) => pattern.test(` ${words} `))?.[0];
    const items = parts.filter((part) => part.includes(' ') || kindOf(part) !== undefined);
    return items.slice(1).some((after, index) => {
      const before = items[index];
      const [left, right] = [kindOf(before.replace(UP_TO_FOR, '')), kindOf(after.split(' ', 4).join(' '))];
      return left !== undefined && right !== undefined && left !== right && kindOf(before.split(' ').slice(0, -3).join(' ')) === undefined;
    });
  });
}

/**
 * True when a control takes either of two things, by its name, its id or its label: "Email or phone", `username_or_email`.
 * @param {ControlRecord} control
 */
export const takesEither = (control) => [wordsOfText(control.name), wordsOfText(control.id), wordsOfLabel(control)].some(joinsTwo);

/**
 * Whether a text asks for something about what a kind names (a phone's model, which phone somebody has) and not for the
 * thing itself.
 * @param {string} text @param {string} kind
 */
function asksAbout(text, kind) {
  const patterns = ABOUT[kind];
  const first = patterns?.mention.exec(text);
  if (!patterns || !first) return false;
  const end = first.index + first[0].length;
  return patterns.after.test(text.slice(end)) || patterns.before.test(text.slice(0, end)) || WHICH_DEVICE.test(text);
}

/**
 * Whether a label asks for a code that the site sent, and not where to send one. The code is named before the number or
 * the address that it went to ("Code sent to your phone"), in Turkish after it ("Telefonunuza gelen kod"); the other way
 * round the number is asked for ("Your number for the code", "Doğrulama kodu gönderilecek numara"). So it is when the
 * code is still to come ("We'll text you a code", in Turkish only after the code: "SMS ile alacağınız kod" is that code),
 * unless the label asks to type it ("Enter the code you receive"). The code of a country or an area, by the label or by
 * the name (`phone_country_code`, "Enter code"), is another one.
 * @param {string} label @param {string} name  The words of the control's name and id.
 */
function asksForSentCode(label, name) {
  const code = CODE.exec(label);
  if (code === null || OF_A_PLACE.test(label + name)) return false;
  const [before, after] = [label.slice(0, code.index + 1), label.slice(code.index + code[0].length - 1)];
  const turkish = code[0].startsWith(' kod');
  if (CODE_PLACE.test(turkish ? after : before)) return false;
  if (TO_TYPE.test(label)) return true;
  return !SEND_TO.test(turkish ? after : label) && (WAS_SENT.test(label) || (FOR_A_CHECK.test(label) && !A_CODE.test(before)));
}

/** How a control of each type takes an answer. The other types are a password, a choice between buttons, a date, a file and the like. @type {ReadonlyMap<string, Entry>} */
const ENTRIES = new Map([['text', 'text'], ['email', 'text'], ['tel', 'text'], ['url', 'text'], ['textarea', 'lines'], ['number', 'number'], ['select', 'list']]);
/** What the type of an input says that it asks for. @type {ReadonlyMap<string, string>} */
const TYPE_KINDS = new Map([['email', 'email'], ['tel', 'phone'], ['password', 'password']]);

/** The first kind that a name or an id says and that a control can take. @param {string} words @param {Entry} entry */
const kindSaid = (words, entry) => KINDS.find(([, pattern, entries]) => entries.includes(entry) && pattern.test(words))?.[0];

/**
 * The words of a name that is written as a path, from the last part on that names the phone, the email or the address: the
 * parts before it say which form or group the field belongs to (`mensaje[email]`, `Modelo.Telefono`,
 * `contrato[telefono][value]`). Undefined when no part names it.
 * @param {string|null} name @param {string} kind
 */
function wordsInPath(name, kind) {
  const parts = (name ?? '').split(/[[.:$]/);
  const from = parts.findLastIndex((part) => ABOUT[kind]?.mention.test(wordsOfText(part)));
  return from === -1 ? undefined : wordsOfText(parts.slice(from).join(' '));
}

/**
 * The words of a name or an id without those for the narrow layout (`zip-mobile`, `q-mobile`). All of them when it says
 * nothing else, or when the label names a phone: `shipping_address[mobile]`, labelled "Mobile number".
 * @param {string} words @param {ControlRecord} control
 */
function withoutLayout(words, control) {
  const others = words.replace(LAYOUT_WORDS, '');
  return others === words || others === ' ' || NAMES_PHONE.test(wordsOfLabel(control)) ? words : others;
}

/**
 * The whole phone number or a part of it, whichever the label of a field named after one of them asks for: a part when it
 * begins with that and names no number, and the whole number, in a field that can take it, when it names both.
 * @param {string} kind @param {string} label  The words of the first thing that the label says.
 * @param {ControlRecord} control
 */
function wholeOrPart(kind, label, control) {
  const all = wordsOfText((control.label ?? '').replace(/[&+]/g, ' and '));
  if (kind === 'phone_part') return WHOLE_NUMBER.test(all) && control.type !== 'select' ? 'phone' : kind;
  return PART_FIRST.test(label) && !SEND_TO.test(label) && !NAMES_NUMBER.test(all) ? 'phone_part' : kind;
}

/**
 * What the label of a control leaves of the kind that its name or id says: none when it asks for something about it or
 * for a code that was sent there (the code of an address is its postal code), and of a phone the whole number or a part.
 * @param {string} kind @param {ControlRecord} control
 */
function borneOut(kind, control) {
  if (ABOUT[kind] === undefined) return kind;
  const label = wordsOfLabel(control);
  if (asksAbout(label, kind) || (kind !== 'address' && asksForSentCode(label, nameWords(control)))) return null;
  return kind === 'phone' || kind === 'phone_part' ? wholeOrPart(kind, label, control) : kind;
}

/**
 * The kind of information about the visitor that a control asks for: named by its name, or by its id when the name says
 * none, and borne out by its label and its element. Null when it asks for none, or for something about a phone, an email
 * or an address. For a control that takes either of two kinds (`takesEither`) it is one of them.
 * @param {ControlRecord} control
 * @returns {string|null}
 */
export function fieldKind(control) {
  const entry = ENTRIES.get(control.type);
  const [name, id] = [wordsOfText(control.name), wordsOfText(control.id)];
  if (entry === undefined || NOT_PERSONAL.test(name) || NOT_PERSONAL.test(id)) return null;
  // In a name, a word for the narrow layout still says a phone when nothing else says a kind: `customer_mobile`.
  for (const words of new Set([withoutLayout(name, control), name, withoutLayout(id, control)])) {
    const kind = kindSaid(words, entry);
    if (kind !== undefined) return asksAbout(wordsInPath(control.name, kind) ?? words, kind) ? null : borneOut(kind, control);
  }
  return null;
}

/**
 * The kind that the type of a control says, else the one it asks for (`fieldKind`).
 * @param {ControlRecord} control
 */
export const kindTaken = (control) => TYPE_KINDS.get(control.type) ?? fieldKind(control);

/**
 * The control's purpose as WCAG 1.3.5 reads it: from its type (email, tel, password), else from what it asks for. Null
 * when neither is information about the visitor, and for a control that takes either of two kinds and whose type names
 * none, which has no one purpose.
 * @param {ControlRecord} control
 * @returns {string|null}
 */
export function personalPurpose(control) {
  const kind = kindTaken(control);
  return kind !== null && !TYPE_KINDS.has(control.type) && takesEither(control) ? null : kind;
}
