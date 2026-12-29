// What the cro module reads from a page's forms (rule set 0.2.1).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractHtml } from '../../plugin/server/src/extract/html.js';
import { MAX_CONTROLS, MAX_FORMS, MAX_IDS, MAX_SEEN_CONTROLS, emptyForms, formsRecord, formsState, visitForms } from '../../plugin/server/src/extract/forms.js';
import { extractPage } from '../../plugin/server/src/extract/page.js';
import { assertWithin, cpuMs } from '../helpers/timing.js';
import { JAPANESE } from '../helpers/unspaced-text.js';
import { PAGE_URL, makeFetch, makeInput } from './fetch-result.js';

/** @param {string} body */
const read = (body) => /** @type {import('../../plugin/server/src/types.js').FormsRecord} */ (
  extractHtml(`<html><head><title>T</title></head><body>${body}</body></html>`, { responseUrl: 'https://example.test/c', siteHost: 'example.test', includeSubdomains: false }).forms);

/** @param {string} body */
const names = (body) => Object.fromEntries(read(body).controls.map((control) => [control.name, control.named_by]));

test('each visible control records the first source of its name, labels named after the control included', () => {
  assert.deepEqual(names([
    '<input name="a" id="a"><label for="a">Email</label>',
    '<label>Phone <input name="b"></label>',
    '<label><input name="c" placeholder="Only inside"></label>',
    '<input name="d" aria-labelledby="missing other"><span id="other">Country</span>',
    '<input name="e" aria-labelledby="nowhere">',
    '<input name="f" aria-label="Search">',
    '<input name="g" title="City">',
    '<input name="h" :aria-label="t(\'name\')">',
    '<input name="i" placeholder="Your name">',
    '<input name="j" [placeholder]="hint">',
    '<input name="k" aria-label="  ">',
    '<label for="l"></label><input name="l" id="l">',
    '<textarea name="m"></textarea><select name="n"><option>Pick one</option></select>',
  ].join('')), {
    a: 'label', b: 'wrapping_label', c: 'placeholder', d: 'labelledby', e: 'none', f: 'aria_label', g: 'title', h: 'binding',
    i: 'placeholder', j: 'placeholder', k: 'none', l: 'none', m: 'none', n: 'none',
  });
});

test('controls the markup hides, and inputs that are not filled in, are left out and counted', () => {
  const record = read([
    '<input type="hidden" name="token"><input type="submit"><input type="button" value="x"><input type="reset"><input type="image" src="go.png">',
    '<div style="position:absolute; left:-5000px" aria-hidden="true"><input name="mailchimp_trap" tabindex="-1"></div>',
    '<input name="a" hidden><input name="b" style="display: none"><input name="c" style="visibility:hidden">',
    '<div hidden><input name="d"></div><div hidden="until-found"><input name="shown"></div>',
    '<template><input name="inert"></template>',
  ].join(''));
  assert.deepEqual(record.controls.map((control) => control.name), ['shown']);
  assert.equal(record.hidden_controls, 5, 'the trap, three hidden by themselves and one in a hidden block; a template is never read');
});

test('a field and a button are judged when a visitor sees them, whatever way the style says it (rule set 0.3.10)', () => {
  const [seen, hidden] = [[1, 0, 1], [0, 1, 0]];
  const rows = {
    'margin:0 0 0 -4000px': hidden, 'position:absolute;inset:0 auto auto -4000px': hidden, 'display:none!important;display:block': hidden,
    'display:block!important;display:none': seen, 'margin-left:-4000px;padding-left:4000px': seen, 'position:absolute;top:0;bottom:1200px': seen,
    'position:absolute;inset:0 auto auto -100%': seen, 'font:0/0 a': seen,
  };
  for (const [style, expected] of Object.entries(rows)) {
    const record = read(`<form><p style="${style}"><input name="q"><button></button></p></form>`);
    assert.deepEqual([record.controls.length, record.hidden_controls, record.buttons?.unnamed], expected, style);
  }
  assert.deepEqual(names([
    '<label for="a"><span style="display:none!important;display:block">E-mail</span></label><input id="a" name="a">',
    // Text off the page is read by screen readers.
    '<label for="b"><span style="margin:0 0 0 -4000px">E-mail</span></label><input id="b" name="b">',
  ].join('')), { a: 'none', b: 'label' });
});

test('a control belongs to the form around it or to the form its form attribute names, and forms count their fields', () => {
  const record = read([
    '<form id="f1" action="/send" method="POST"><input name="a"><input name="b"></form>',
    '<input name="c" form="f1"><input name="d" form="unknown"><input name="e">',
    '<form role="search" action="https://example.test/search"><input name="q"></form>',
    '<search><form><input name="q2"></form></search>',
    '<form><input type="search" name="q3"></form>',
    '<form action="http://example.test/old"><input name="x"></form><form action=""><input name="y"></form><form action="javascript:void(0)"></form>',
  ].join(''));
  assert.deepEqual(record.controls.map((control) => [control.name, control.form]), [['a', 0], ['b', 0], ['c', 0], ['d', null], ['e', null], ['q', 1], ['q2', 2], ['q3', 3], ['x', 4], ['y', 5]]);
  assert.deepEqual(record.forms.map((form) => [form.fields, form.search, form.method, form.action]), [
    [3, false, 'post', 'https://example.test/send'], [1, true, 'get', 'https://example.test/search'], [1, true, 'get', null], [1, true, 'get', null],
    [1, false, 'get', 'http://example.test/old'], [1, false, 'get', null], [0, false, 'get', null],
  ]);
});

test('types, autocomplete and a paste handler that blocks are recorded', () => {
  const [email, plain, password, area] = read([
    '<input type="EMAIL" name="mail" autocomplete=" shipping\n email ">',
    '<input name="phone" type="">',
    '<input type="password" name="pw" onpaste="event.preventDefault();">',
    '<textarea name="note" onpaste="return  false"></textarea>',
  ].join('')).controls;
  assert.deepEqual([email.type, email.autocomplete, email.paste_blocked], ['email', 'shipping email', false]);
  assert.deepEqual([plain.type, plain.autocomplete], ['text', null]);
  assert.equal(password.paste_blocked, true);
  assert.deepEqual([area.tag, area.type, area.paste_blocked], ['textarea', 'textarea', true]);
});

test('the IAB TCF consent API is seen in an inline script or a frame named for it', () => {
  assert.equal(read('<script>window.__tcfapi = function () {};</script>').tcf_stub, true);
  assert.equal(read('<iframe name="__tcfapiLocator" style="display:none"></iframe>').tcf_stub, true);
  assert.equal(read('<script src="https://cdn.example/__tcfapi.js"></script><p>__tcfapi</p>').tcf_stub, false, 'a script file and plain text do not count');
});

test('the first action element is the first button or submit control in the main element, with the words and elements before it', () => {
  const inMain = read('<header><button>Menu</button></header><main><h1>Three little words</h1><p>and two</p><form><input type="submit" value="Go"></form><button>Later</button></main>');
  assert.deepEqual(inMain.first_action, { in_main: true, tag: 'input', words_before: 5, elements_before: 3, line: 1 });
  assert.equal(read('<header><button>Menu</button></header><main><p>No action here</p></main>').first_action, null, 'one in the header does not count when the page has a main element');
  assert.deepEqual(read('<p>Hello there</p><button>Buy</button>').first_action, { in_main: false, tag: 'button', words_before: 2, elements_before: 1, line: 1 });
  assert.deepEqual(read('<div role="main"><button>Go</button></div>').first_action?.in_main, true);
});

test('the words before the first action are words in a text without spaces too', () => {
  const words = read(`<p>${JAPANESE.slice(0, 80)}</p><button>予約</button>`).first_action?.words_before ?? 0;
  assert.ok(words > 25, `${words} words in 80 characters`);
});

test('names a page gives as ids and form names are kept apart from object properties', () => {
  const record = read('<form id="constructor"><label for="__proto__">Name</label><input id="__proto__" name="toString" form="constructor"></form><input form="hasOwnProperty" name="x">');
  assert.deepEqual(record.controls.map((control) => [control.name, control.form, control.named_by]), [['toString', 0, 'label'], ['x', null, 'none']]);
});

test('more forms than the cap are counted in limits_reached, and a page without HTML has an empty reading', () => {
  const html = `<html><body>${'<form><input name="a"></form>'.repeat(MAX_FORMS + 1)}</body></html>`;
  const fields = extractHtml(html, { responseUrl: 'https://example.test/', siteHost: 'example.test', includeSubdomains: false });
  assert.equal(fields.forms?.forms.length, MAX_FORMS);
  assert.ok(fields.limits_reached?.includes('forms'));
  assert.equal(fields.forms?.controls.at(-1)?.form, null, 'a control of a form past the cap belongs to none');
  const pdf = extractPage(makeInput(makeFetch({ body: Buffer.from('%PDF-1.7'), headers: { 'content-type': 'application/pdf' } })));
  assert.deepEqual(pdf.forms, emptyForms());
  assert.equal(extractPage(makeInput(makeFetch({ url: PAGE_URL }))).forms?.failed, undefined);
});

test('an error while reading forms marks the reading failed and never stops the extraction', () => {
  const state = formsState('https://example.test/');
  const hostile = { nodeName: 'input', tagName: 'input', get attrs() { throw new Error('boom'); } };
  visitForms(/** @type {any} */ (hostile), /** @type {any} */ ({ body: true }), state, 0);
  assert.equal(state.failed, true);
  assert.deepEqual(formsRecord(state, []), { ...emptyForms(), failed: true });
});

test('ids, for and form match exactly as written, and only the first element with an id is the target', () => {
  const long = 'a'.repeat(150);
  assert.deepEqual(names(`<label for="${long}">Name</label><input id="${long}" name="long">`), { long: 'label' }, 'an id longer than the kept 100 characters still matches');
  const record = read('<form id="F"><input name="a"></form><input name="b" form=" F "><input name="c" form="F">');
  assert.deepEqual(record.controls.map((control) => [control.name, control.form]), [['a', 0], ['b', null], ['c', 0]], 'a form attribute with spaces names no form');
  assert.deepEqual(names('<label for="dup">Email</label><input id="dup" name="first"><input id="dup" name="second">'), { first: 'label', second: 'none' });
  assert.deepEqual(names('<label for="zz">Foo <input name="w"></label><input id="zz" name="z">'), { w: 'none', z: 'label' }, 'a label whose for points elsewhere does not name what it wraps');
  assert.deepEqual(names('<label>Both <input name="one"><input name="two"></label>'), { one: 'wrapping_label', two: 'none' }, 'a label names its first labelable element only');
  assert.deepEqual(names('<label>Go <button>B</button><input name="after"></label>'), { after: 'none' }, 'a button is labelable too');
});

test('aria-labelledby naming the control itself or an empty element gives no name, and hidden label text is no name', () => {
  assert.deepEqual(names('<input name="self" id="me" aria-labelledby="me"><div id="e"></div><input name="empty" aria-labelledby="e"><span id="t">Topic</span><input name="ok" aria-labelledby="e t">'), { self: 'none', empty: 'none', ok: 'labelledby' });
  assert.deepEqual(names('<label for="q"><span hidden>Email</span></label><input id="q" name="q"><label for="r"><span style="position:absolute;left:-10000px">Phone</span></label><input id="r" name="r">'), { q: 'none', r: 'label' }, 'text moved off-screen is read by screen readers');
});

test('past the ids the reading keeps, a name such an id could give is unknown and the limit is recorded', () => {
  const ids = Array.from({ length: MAX_IDS + 5 }, (_, i) => `<i id="i${i}"></i>`).join('');
  const fields = extractHtml(`<html><body>${ids}<form><span id="late">Name</span><input name="q" aria-labelledby="late"></form></body></html>`, { responseUrl: 'https://example.test/', siteHost: 'example.test', includeSubdomains: false });
  assert.equal(fields.forms?.controls[0].named_by, 'unknown');
  assert.ok(fields.limits_reached?.includes('forms.ids'));
});

test('a control nested deeper than the reading looks is not judged, and controls past those looked at are counted', () => {
  const deep = read(`<div hidden>${'<div>'.repeat(250)}<input name="trap">${'</div>'.repeat(250)}</div>`);
  assert.deepEqual([deep.controls.length, deep.hidden_controls, deep.unjudged_controls], [0, 0, 1], 'a honeypot hidden higher up is not taken for a visible field');
  const many = read(`<form>${'<input name="x">'.repeat(MAX_SEEN_CONTROLS + 30)}</form>`);
  assert.deepEqual([many.controls.length, many.visible_controls, many.unread_controls], [MAX_CONTROLS, MAX_SEEN_CONTROLS, 30]);
});

test('the whole autocomplete value is judged before it is clipped, and the grammar compares ASCII only', () => {
  const [long, nbsp, kelvin] = read(`<input name="a" autocomplete="section-${'x'.repeat(110)} email"><input name="b" autocomplete="shipping email"><input name="c" autocomplete="Kanji">`).controls;
  assert.equal(long.autocomplete?.length, 100);
  assert.equal(long.autocomplete_valid, true);
  assert.equal(nbsp.autocomplete_valid, false, 'a non-ASCII space does not split tokens');
  assert.equal(kelvin.autocomplete_valid, false);
});

test('aria-labelledby to an image, an element named by aria-label or title, or an SVG title gives a name; nested labels and an empty for follow HTML', () => {
  assert.deepEqual(names([
    '<img id="i" alt="Email"><input name="img" aria-labelledby="i">',
    '<span id="t" title="Phone"></span><input name="title" aria-labelledby="t">',
    '<span id="a" aria-label="City"></span><input name="aria" aria-labelledby="a">',
    '<svg><title id="s">Country</title></svg><input name="svg" aria-labelledby="s">',
    '<label>Outer <label><input name="nested"></label></label>',
    '<label for="">Name <input id="" name="emptyfor"></label>',
  ].join('')), { img: 'labelledby', title: 'labelledby', aria: 'labelledby', svg: 'labelledby', nested: 'wrapping_label', emptyfor: 'none' });
});

test('naming many controls by one large element, and deeply nested labels, cost about what the page costs without them', () => {
  const time = (/** @type {string} */ body) => cpuMs(() => read(body));
  const big = `<div id="big">${'<b></b>'.repeat(60000)}</div>`;
  const baseline = time(`${big}<form>${'<input name="x" aria-label="y">'.repeat(2000)}</form>`);
  const referenced = time(`${big}<form>${'<input name="x" aria-labelledby="big big big big big">'.repeat(2000)}</form>`);
  assertWithin(referenced, baseline * 6 + 300, `naming 2000 controls by one large element (${Math.round(baseline)} ms without)`);
  // The words of a label are kept since rule set 0.3.11: read for each control instead of once, those of this one took 3.6 seconds.
  const labelled = time(`<label for="x" aria-label="${'ab '.repeat(200_000)}">${'<input id="x">'.repeat(200)}</label>`);
  assertWithin(labelled, 600, 'a label with a long aria-label around 200 controls that it names');
  const divs = time('<div>t'.repeat(60000));
  const labels = time('<label>t'.repeat(60000));
  assertWithin(labels, divs * 6 + 300, `60,000 nested labels (${Math.round(divs)} ms as divs)`);
});

test('a control keeps the words that name it, from the source its record gives (rule set 0.3.11)', () => {
  const FOR = '<input id="n" name="n">';
  /** The markup and the words. @type {[string, string|undefined][]} */
  const rows = [
    [`<label for="n">Phone\n  <b>number</b></label>${FOR}`, 'Phone number'],
    [`<label for="n"></label><label for="n">First</label><label for="n">Second</label>${FOR}`, 'First'],
    // A field inside, a line break, a block and a side comment each start a new line, so that a hint stays apart from the question.
    ['<label>How often? <select name="n"><option>Every week</option></select> a month</label>', 'How often?\na month'],
    ['<label>Note <textarea name="n">What was written</textarea></label>', 'Note'],
    ['<label>Phone <input name="n"> <i>digits  only</i></label>', 'Phone\ndigits only'],
    [`<label for="n">Phone<br>10 digits<div>or more</div>please</label>${FOR}`, 'Phone\n10 digits\nor more\nplease'],
    [`<label for="n">Phone <small>digits only</small></label>${FOR}`, 'Phone\ndigits only'],
    [`<label for="n">Phone <select aria-label="Code"></select><datalist><option>1</option></datalist></label>${FOR}`, 'Phone'],
    [`<label for="n">Phone <button aria-label="Type of number we need">?</button></label>${FOR}`, 'Phone'],
    // So does a text with a capital at its start that belongs to another element than the words before it.
    [`<label for="n">Phone <i>Type digits only</i></label>${FOR}`, 'Phone\nType digits only'], [`<label for="n"><b>Phone</b><i> Type digits only</i></label>${FOR}`, 'Phone\nType digits only'],
    [`<label for="n"><b>Telefon</b> İsteğe bağlı</label>${FOR}`, 'Telefon\nİsteğe bağlı'],
    [`<label for="n">Phone <i aria-label="Type digits only"></i></label>${FOR}`, 'Phone\nType digits only'], [`<label for="n">Phone <img src="x.png" alt="Type digits only"></label>${FOR}`, 'Phone\nType digits only'],
    [`<label for="n">Phone <i>*</i> Number<!-- --> Here</label>${FOR}`, 'Phone * Number Here'],
    ['<label>Outer <label>Inner <input name="n"></label></label>', 'Inner'],
    [`<label for="n">By its id</label><label>Around ${FOR}</label>`, 'By its id'],
    [`<label for="n" aria-label="Phone">Model</label>${FOR}`, 'Phone'],
    [`<label for="n" aria-label=" ">Phone</label>${FOR}`, 'Phone'],
    [`<label for="n"><img src="x.png" alt="Phone"> <i aria-label="number"></i><script>x()</script></label>${FOR}`, 'Phone number'],
    [`<label for="n">E-mail<img src="x.png" alt="required"></label>${FOR}`, 'E-mail required'],
    [`<label for="n">Phone <i alt="model">number</i></label>${FOR}`, 'Phone number'],
    // The title of an image names the control, but the words are read without it.
    [`<label for="n"><img src="x.png" title="Phone"></label>${FOR}`, undefined],
    // Hidden parts of a label are not read, unless the label is hidden as a whole, by itself or by an element around it.
    [`<label for="n">Phone <i hidden>model</i><i style="display:none">model</i><i aria-hidden="true">*</i></label>${FOR}`, 'Phone'],
    [`<label for="n">Email <i hidden>(required)</i> or phone</label>${FOR}`, 'Email or phone'],
    [`<label for="n" hidden>Phone <i hidden>number</i></label>${FOR}`, 'Phone number'],
    [`<div hidden><label for="n">Phone <i hidden>number</i></label></div>${FOR}`, 'Phone number'],
    ['<b id="a">Phone</b><b id="b">number</b><input name="n" aria-labelledby="b a" title="Not this">', 'number\nPhone'],
    ['<b id="a">Phone <i hidden>model</i></b><input name="n" aria-labelledby="a">', 'Phone'], ['<b id="a" hidden>Phone <i hidden>number</i></b><input name="n" aria-labelledby="a">', 'Phone number'],
    ['<img id="a" alt="Phone"><input name="n" aria-labelledby="a">', 'Phone'], ['<i id="a" title="Phone"></i><input name="n" aria-labelledby="a">', 'Phone'],
    ['<input name="n" aria-label="Phone" title="Not this">', 'Phone'], ['<input name="n" title="Phone" placeholder="Not this">', 'Phone'], ['<input name="n" placeholder=" Your  phone ">', 'Your phone'],
    ['<input name="n" :aria-label="t(1)" placeholder="Not this">', undefined], ['<input name="n" [placeholder]="hint">', undefined], ['<input name="n">', undefined],
    [`<label for="n">${'Long '.repeat(40)}</label>${FOR}`, `${'Long '.repeat(20).slice(0, 99)}…`],
  ];
  for (const [body, words] of rows) {
    const control = read(body).controls.find(({ name }) => name === 'n');
    assert.ok(control, body);
    assert.equal(control.label, words, body);
    assert.equal('label' in control, words !== undefined, body);
  }
});

test('an input has the type a browser gives it, and the written one is kept when HTML does not define it (rule set 0.3.9)', () => {
  /** The attribute, the type and the written type. Rule set 0.3.8 kept the attribute as the type, trimmed and in lower case. @type {[string, string, string?][]} */
  const rows = [
    ['type="phone"', 'text', 'phone'], ['type="Mail"', 'text', 'Mail'], ['type="datetime"', 'text', 'datetime'], [`type="${'x'.repeat(50)}"`, 'text', `${'x'.repeat(29)}…`],
    // HTML trims nothing, so with a space beside it a type is another word, and the field is a text field that visitors see.
    ['type="email "', 'text', 'email '], ['type="hidden "', 'text', 'hidden '], ['type="submit "', 'text', 'submit '],
    ['type="EMAIL"', 'email'], ['type="datetime-local"', 'datetime-local'], ['type="tel"', 'tel'], ['type=""', 'text'], ['', 'text'],
    // A template puts another type in the place of these.
    ['type="{{f.type}}"', '{{f.type}}'], ['type="[[type]]"', '[[type]]'], ['type="{%type%}"', '{%type%}'], ['type="<%= t %>"', '<%= t %>'], ['type="${type}"', '${type}'],
  ];
  for (const [attribute, type, written] of rows) {
    const [control] = read(`<input ${attribute} name="n">`).controls;
    assert.deepEqual([control.type, control.type_written], [type, written], attribute);
    assert.equal('type_written' in control, written !== undefined, attribute);
  }
  assert.deepEqual(read('<input type="hidden" name="n"><input type="submit" name="n">').controls, []);
  assert.deepEqual(read('<select type="phone" name="s"></select><textarea type="phone" name="a"></textarea>').controls.map((control) => [control.type, control.type_written]), [['select', undefined], ['textarea', undefined]]);
});

test('hidden content, invisible characters and the title of an icon name no control (rule set 0.3.9)', () => {
  const empty = (/** @type {number} */ count) => '<i></i>'.repeat(count);
  // The name source, and the one of rule set 0.3.8 where that was another.
  for (const [body, source] of /** @type {[string, string, string?][]} */ ([
    ['<input name="n" aria-label="&#8203;">', 'none', 'aria_label'],
    ['<label for="n">&#8203;</label><input id="n" name="n">', 'none', 'label'],
    ['<b id="b"><i aria-hidden="true">Email</i></b><input name="n" aria-labelledby="b">', 'none', 'labelledby'],
    ['<img id="b" alt="" title="Email"><input name="n" aria-labelledby="b">', 'none', 'labelledby'],
    ['<label for="n"><img src="x.png" title="Email"></label><input id="n" name="n">', 'label', 'none'], ['<label for="n"><i title="Email"></i></label><input id="n" name="n">', 'none'], ['<label for="n"><i role="img" title="Email"></i></label><input id="n" name="n">', 'label', 'none'],
    ['<label for="n" hidden><i hidden>Email</i></label><input id="n" name="n">', 'label', 'none'],
    [`<label for="n">${empty(700)}Email</label><input id="n" name="n">`, 'label', 'none'],
    ['<b id="b" hidden>Email</b><input name="n" aria-labelledby="b">', 'labelledby'], ['<div hidden><b id="b"><i aria-hidden="true">Email</i></b></div><input name="n" aria-labelledby="b">', 'labelledby'],
    [`<b id="b">${empty(700)}Email</b><input name="n" aria-labelledby="b">`, 'labelledby'],
    [`<b id="b">${empty(801)}Email</b><input name="n" aria-labelledby="b">`, 'none'],
    ['<label><input name="n" title="City"></label>', 'title'],
  ])) assert.equal(names(body).n, source, body.replaceAll('<i></i>', ''));
});
