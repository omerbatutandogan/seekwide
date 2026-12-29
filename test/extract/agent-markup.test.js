// What the ai module's agent readiness checks read from a page's markup (rule set 0.2.2): the WebMCP attributes of each
// form and the visible buttons without a name, as a browser names them (rule set 0.3.9).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractHtml } from '../../plugin/server/src/extract/html.js';
import { assertWithin, cpuMs } from '../helpers/timing.js';
import { MAX_BUTTON_EXAMPLES, MAX_IDS, emptyForms } from '../../plugin/server/src/extract/forms.js';

/** @param {string} body */
const read = (body) => /** @type {import('../../plugin/server/src/types.js').FormsRecord} */ (
  extractHtml(`<html><head><title>T</title></head><body>${body}</body></html>`, { responseUrl: 'https://example.test/c', siteHost: 'example.test', includeSubdomains: false }).forms);

test('a form records its WebMCP toolname and tooldescription', () => {
  const { forms } = read('<form toolname=" book_table " tooldescription="Book a table   for dinner"></form><form toolname=""></form><form></form>');
  assert.deepEqual(forms.map((form) => [form.tool_name, form.tool_description]), [['book_table', 'Book a table for dinner'], [null, null], [null, null]]);
});

test('visible buttons and those without a name', () => {
  const record = read([
    '<button>Send</button>',
    '<button aria-label="Close"><svg></svg></button>',
    '<button><img src="x.png" alt="Search"></button>',
    '<button><svg><title>Menu</title></svg></button>',
    '<button title="More"></button>',
    '<button :aria-label="label"></button>',
    '<button aria-labelledby="cap"></button><span id="cap">Next</span>',
    '<button type="button"><svg></svg></button>',
    '<button><img src="x.png" alt=""></button>',
    '<button aria-labelledby="nowhere"></button>',
    '<input type="button" value="Go"><input type="button"><input type="image" src="go.png"><input type="image" src="go.png" alt="Go">',
    '<input type="submit"><input type="reset">',
    '<button hidden></button><div style="display:none"><button></button></div><button aria-hidden="true"></button>',
  ].join(''));
  assert.deepEqual(record.buttons, {
    visible: 14, unnamed: 5,
    examples: [
      { tag: 'button', type: 'button', line: 1 }, { tag: 'button', type: 'submit', line: 1 }, { tag: 'button', type: 'submit', line: 1 },
      { tag: 'input', type: 'button', line: 1 }, { tag: 'input', type: 'image', line: 1 },
    ],
  }, 'hidden ones are not read; submit and reset inputs are named by the browser');
});

test('the examples of unnamed buttons are capped, the count is not', () => {
  const record = read('<button></button>'.repeat(MAX_BUTTON_EXAMPLES + 5));
  assert.equal(record.buttons?.unnamed, MAX_BUTTON_EXAMPLES + 5);
  assert.equal(record.buttons?.examples.length, MAX_BUTTON_EXAMPLES);
  assert.deepEqual(emptyForms().buttons, { visible: 0, unnamed: 0, examples: [] });
});

test('a button is named by its label and by the content that screen readers read', () => {
  const rows = {
    'no name, although rule set 0.3.8 found one': { unnamed: true, buttons: [
      '<button><span aria-hidden="true">×</span></button>', '<button><span hidden>0</span></button>',
      '<button><span style="display:none">Close</span></button>', '<button><span style="visibility:hidden">Close</span></button>',
      '<button><svg aria-hidden="true"><title>Close</title></svg></button>', '<button><i title="Close" aria-hidden="true">&#xE5CD;</i></button>',
      '<button>&#8203;</button>', '<button aria-label="&#8203;"></button>', '<input type="button" value="&#8203;">',
      '<span id="t"><b aria-hidden="true">x</b></span><button aria-labelledby="t"></button>',
      '<img id="i" src="x.png" alt="" title="Close"><button aria-labelledby="i"></button>',
    ] },
    'a name that rule set 0.3.8 did not find': { unnamed: false, buttons: [
      '<label for="b">Play</label><button id="b"></button>', '<button id="b"></button><label for="b">Play</label>',
      '<label for="b" hidden>Play</label><button id="b"></button>', '<label for="b" hidden><b hidden>Play</b></label><button id="b"></button>',
      '<label>Play<button></button></label>', '<label for="b">Play<button id="b"></button></label>',
      '<label for="b">Send</label><input type="image" id="b" src="x.png">',
      '<button><img src="x.png" title="Close"></button>',
      '<button><span role="img" title="Close"><svg aria-hidden="true"></svg></span></button>', '<button><svg title="Close"></svg></button>',
    ] },
    'a name, as before': { unnamed: false, buttons: [
      '<button><span aria-hidden="true">×</span><span class="sr-only">Close</span></button>',
      '<button><span style="position:absolute;left:-9999px">Close</span></button>', '<button><span hidden="until-found">Close</span></button>',
      '<span id="t" hidden>Close</span><button aria-labelledby="t"></button>', '<span id="t" hidden><b hidden>Close</b></span><button aria-labelledby="t"></button>',
      // All that a hidden element holds counts when a reference leads to it, also when it is hidden by an element around it.
      '<div hidden><span id="t"><b aria-hidden="true">Close</b></span></div><button aria-labelledby="t"></button>',
      '<div style="display:none"><p><span id="t"><b hidden>Close</b></span></p></div><button aria-labelledby="t"></button>',
      `<div hidden>${'<div>'.repeat(150)}<span id="t"><b hidden>Close</b></span>${'</div>'.repeat(151)}<button aria-labelledby="t"></button>`,
      '<button>&#xE5CD;</button>', '<button><i title="Close">&#xE5CD;</i></button>', '<button><svg><title>Close</title></svg></button>',
      `<button>${'<i></i>'.repeat(700)}Close</button>`,
    ] },
    'no name, because an important display wins (rule set 0.3.10)': { unnamed: true, buttons: ['<button><span style="display:none!important;display:block">Close</span></button>'] },
    'a name that the style shows or only moves off the page (rule set 0.3.10)': { unnamed: false, buttons: [
      '<button><span style="display:block!important;display:none">Close</span></button>', '<button><span style="margin:0 0 0 -4000px">Close</span></button>',
    ] },
    'no name, as before': { unnamed: true, buttons: [
      '<button><img src="x.png" alt="" title="Close"></button>',
      // Chrome has no name for a button with a titled icon, whether a style sheet draws a sign in it or not.
      '<button><i class="fa fa-close" title="Close"></i></button>', '<button><i title="Close"></i></button>', '<i id="t"><i title="Close"></i></i><button aria-labelledby="t"></button>',
      // A label labels the first control in it, and only the first element with the id its `for` gives, letter for letter.
      '<label><input type="checkbox">Accept<button></button></label>', '<label for="b">Play</label><div id="b"></div><button id="b"></button>',
      '<label for="B">Play</label><button id="b"></button>', '<label for="b"><i></i></label><button id="b"></button>',
      `<button>${'<i></i>'.repeat(801)}Close</button>`,
    ] },
  };
  for (const [group, { unnamed, buttons }] of Object.entries(rows)) {
    for (const markup of buttons) {
      const record = read(markup).buttons;
      assert.deepEqual([record?.visible, record?.unnamed], [1, unnamed ? 1 : 0], `${group}: ${markup.slice(0, 120)}`);
    }
  }
  assert.equal(read('<button hidden><i></i></button>').buttons?.visible, 0);
});

test('a button that a label or a reference could name through an id past the remembered ones is not judged', () => {
  const ids = Array.from({ length: MAX_IDS + 5 }, (_, i) => `<i id="i${i}"></i>`).join('');
  const { buttons } = read(`${ids}<label for="late">Play</label><button id="late"></button><button aria-labelledby="gone"></button><button id="other"></button><button>Go</button>`);
  assert.deepEqual([buttons?.visible, buttons?.unnamed], [2, 1], 'an id without a label leaves nothing open, and a button with a name of its own is judged');
});

test('naming buttons, fields and links by nested elements parses the long style of each element once', () => {
  // Parsing it again for each named element around it took about 13 s of CPU, forty times the time without the references.
  const each = (/** @type {(i: number) => string} */ markup) => Array.from({ length: 800 }, (_, i) => markup(i)).join('');
  const nested = `${each((i) => `<div id="b${i}" style="${'color:red;margin:0;'.repeat(60)}">`)}${'</div>'.repeat(800)}`;
  const body = (/** @type {string} */ attribute) => `${nested}${each((i) => `<button ${attribute}="b${i}"></button><input name="n" ${attribute}="b${i}"><a href="/x" ${attribute}="b${i}"></a>`)}`;
  read(body('data-by'));
  const without = cpuMs(() => read(body('data-by')));
  assertWithin(cpuMs(() => read(body('aria-labelledby'))), 4 * without + 300, `800 nested elements that give names (${Math.round(without)} ms without the references)`);
});

test('thousands of labels with a hidden part ask each element around them once', () => {
  const page = (/** @type {string} */ tag) => `<div aria-hidden="${'A'.repeat(1_000_000)}">${`<${tag}><b hidden></b></${tag}>`.repeat(3000)}</div>`;
  read(page('span'));
  const without = cpuMs(() => read(page('span')));
  assertWithin(cpuMs(() => read(page('label'))), 4 * without + 300, `3,000 labels in one element with a long attribute (${Math.round(without)} ms as spans)`);
});
