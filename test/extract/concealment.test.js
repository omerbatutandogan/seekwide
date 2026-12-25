import assert from 'node:assert/strict';
import { test } from 'node:test';

import { VISIBLE, concealments, enterElement, tinyFrame } from '../../plugin/server/src/extract/concealment.js';
import { MAX_STYLE_CHARS, lengthPx, parseStyle } from '../../plugin/server/src/extract/inline-style.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';

/**
 * How a chain of elements, outermost first, hides the innermost one; null when it does not.
 * @param {{tag?: string, hidden?: string|null, style?: string|null, id?: string|null, revealable?: boolean, classed?: boolean}[]} chain
 */
function hiddenBy(chain) {
  let state = VISIBLE;
  for (const element of chain) {
    state = enterElement(state, {
      tag: element.tag ?? 'div', hidden: element.hidden ?? null, style: element.style ?? null, line: 3,
      id: element.id ?? null, revealable: element.revealable ?? false, classed: element.classed ?? false,
    });
  }
  return concealments(state)[0] ?? null;
}

/**
 * Fails with every style of a table that hides an element in another way than it says; null stands for a visible one.
 * @param {Record<string, string|null>} table
 */
const assertHiding = (table) => assert.deepEqual(Object.fromEntries(Object.keys(table).map((style) => [style, hiddenBy([{ style }])?.how ?? null])), table);

test('inline styles are parsed like CSS: names in any case, the last declaration wins, !important and comments dropped', () => {
  assert.deepEqual([...parseStyle(' DISPLAY : Block ; display:none !important; /* x; y */ color:red;;bad')], [['display', 'none'], ['color', 'red']]);
  assert.deepEqual([...parseStyle('display:none; /* never closed')], [['display', 'none']]);
  assert.deepEqual([...parseStyle('display:none/* never closed')], [['display', 'none']]);
  assert.equal(parseStyle(null).size, 0);
});

test('lengths convert to pixels; a bare 0 is 0 and other bare numbers are not lengths', () => {
  assert.equal(lengthPx('0'), 0);
  assert.equal(lengthPx('-9999px'), -9999);
  assert.equal(lengthPx('-100em'), -1600);
  assert.equal(lengthPx('-.5rem'), -8);
  assert.equal(lengthPx('12'), null);
  assert.equal(lengthPx('auto'), null);
  assert.equal(lengthPx(undefined), null);
  assert.equal(lengthPx(`${'1'.repeat(41)}px`), null, 'too long to be a length');
  assert.equal(lengthPx('-100%'), null, 'a percentage has no size of its own');
  assert.equal(lengthPx('-100vw'), null);
  assert.equal(lengthPx('0%'), 0);
});

test('each way of hiding that the markup can state is recognised', () => {
  assert.equal(hiddenBy([{ style: 'display:none' }])?.how, 'display:none');
  assert.equal(hiddenBy([{ hidden: '' }])?.how, 'hidden attribute');
  assert.equal(hiddenBy([{ style: 'visibility: hidden' }])?.how, 'visibility:hidden');
  assert.equal(hiddenBy([{ style: 'visibility:collapse' }])?.how, 'visibility:hidden');
  assert.equal(hiddenBy([{ style: 'font-size:0px' }])?.how, 'font-size:0');
  assert.equal(hiddenBy([{ style: 'font-size:1px' }])?.how, 'font-size:0');
  assert.equal(hiddenBy([{ style: 'position:absolute; left:-9999px' }])?.how, 'off-screen');
  assert.equal(hiddenBy([{ style: 'position:relative; left:-9999px' }])?.how, 'off-screen');
  assert.equal(hiddenBy([{ style: 'position:fixed; top:-1000px' }])?.how, 'off-screen');
  assert.equal(hiddenBy([{ style: 'margin-left:-5000px' }])?.how, 'off-screen');
  assert.equal(hiddenBy([{ style: 'transform: translateX(-9999px)' }])?.how, 'off-screen');
  assert.equal(hiddenBy([{ style: 'transform: translate3d(0, -2000px, 0)' }])?.how, 'off-screen');
  assert.equal(hiddenBy([{ style: 'height:0;overflow:hidden' }])?.how, 'zero size');
  assert.equal(hiddenBy([{ style: 'height:1px;overflow:hidden' }])?.how, 'zero size');
  assert.equal(hiddenBy([{ style: 'max-width:0; overflow:clip' }])?.how, 'zero size');
  assert.equal(hiddenBy([{ style: 'position:absolute; right:9999px' }])?.how, 'off-screen', 'right pushes the box to the left');
  assert.equal(hiddenBy([{ style: 'position:absolute; bottom:9999px' }])?.how, 'off-screen');
  assert.equal(hiddenBy([{ style: 'height:0;overflow:hidden;padding:0 10px' }])?.how, 'zero size', 'padding on the other axis only');
});

test('markup that does not hide content is not mistaken for hiding', () => {
  assert.equal(hiddenBy([{ style: 'display:block' }]), null);
  assert.equal(hiddenBy([{ hidden: 'until-found' }]), null, 'found by searching the page');
  assert.equal(hiddenBy([{ hidden: '', style: 'display:flex' }]), null, 'an inline display overrides the attribute');
  assert.equal(hiddenBy([{ style: 'left:-9999px' }]), null, 'an offset without positioning does nothing');
  assert.equal(hiddenBy([{ style: 'position:sticky; left:-9999px' }]), null, 'a sticky offset is a threshold, not a move');
  assert.equal(hiddenBy([{ style: 'position:absolute; left:-999px' }]), null, 'less than 1000 px');
  assert.equal(hiddenBy([{ style: 'height:0' }]), null, 'content overflows a zero box that does not clip');
  assert.equal(hiddenBy([{ style: 'opacity:0;transform:translateY(20px)' }]), null, 'an animation start state');
  assert.equal(hiddenBy([{ style: 'opacity:0' }]), null, 'opacity is not read');
  assert.equal(hiddenBy([{ style: 'display:block;text-indent:-9999px;background:url(/logo.png)' }]), null, 'a logo drawn as a background image');
  assert.equal(hiddenBy([{ style: 'position:absolute; clip:rect(0 0 0 0); width:1px; height:1px; overflow:hidden' }]), null, 'text for screen readers');
  assert.equal(hiddenBy([{ style: 'position:relative;width:100%;height:0;padding-top:56.25%;overflow:hidden' }]), null, 'a responsive embed');
  assert.equal(hiddenBy([{ style: 'overflow:hidden;padding-bottom:56.25%;position:relative;height:0;' }]), null, 'a responsive map');
  assert.equal(hiddenBy([{ style: 'height:0;padding:0 0 75% 0;overflow:hidden' }]), null, 'padding shorthand');
  assert.equal(hiddenBy([{ style: 'height:0;overflow:hidden;padding-block-end:56%' }]), null, 'logical padding');
  assert.equal(hiddenBy([{ style: 'transform:translateX(-100%)' }]), null, 'an off-canvas menu');
  assert.equal(hiddenBy([{ style: 'position:absolute;left:-100vw' }]), null);
  assert.equal(hiddenBy([{ style: 'transform:translate(-50%,-50%)' }]), null, 'centring');
  assert.equal(hiddenBy([{ style: 'transform:translate3d(0,0,-9999px)' }]), null, 'depth moves nothing on screen');
  assert.equal(hiddenBy([{ style: 'position:absolute; right:-9999px' }]), null, 'pushed right, the page scrolls to it');
});

test('a descendant can undo visibility and an absolute font size, but not display or an off-screen parent', () => {
  assert.equal(hiddenBy([{ style: 'visibility:hidden' }, { style: 'visibility:visible' }]), null);
  assert.equal(hiddenBy([{ style: 'font-size:0' }, { style: 'font-size:16px' }]), null);
  assert.equal(hiddenBy([{ style: 'font-size:0' }, { style: 'font-size:medium' }]), null);
  assert.equal(hiddenBy([{ style: 'font-size:0' }, { classed: true }]), null, 'a class can give it a size');
  assert.equal(hiddenBy([{ style: 'font-size:0' }, { style: 'font-size:1.2em' }])?.how, 'font-size:0', 'em of 0 is 0');
  assert.equal(hiddenBy([{ style: 'font-size:0' }, { style: 'font-size:inherit' }])?.how, 'font-size:0');
  assert.equal(hiddenBy([{ style: 'display:none' }, { style: 'display:block' }])?.how, 'display:none');
  assert.equal(hiddenBy([{ style: 'position:absolute;left:-9999px' }, { style: 'position:static' }])?.how, 'off-screen');
});

test('a shorthand moves a box off the page as the offsets and margins it sets do (rule set 0.3.10)', () => {
  assertHiding({
    'margin:0 0 0 -3000px': 'off-screen', 'margin:-3000px 0 0': 'off-screen', 'margin:-3000px': 'off-screen', 'margin:0 0 0 -200em': 'off-screen',
    'MARGIN: 0\t0  0   -3000PX': 'off-screen', 'margin:0 0 0 -3000px !important;margin:0': 'off-screen',
    'margin-inline-start:-3000px': 'off-screen', 'margin-inline:-3000px 0': 'off-screen', 'margin-block:-3000px 0': 'off-screen',
    'position:absolute;inset:0 auto auto -3000px': 'off-screen', 'position:fixed;inset:-3000px auto auto 0': 'off-screen',
    'position:relative;inset:0 0 0 -3000px': 'off-screen', 'position:absolute;inset:0 3000px auto auto': 'off-screen',
    'position:absolute;inset-inline-start:-3000px': 'off-screen', 'position:absolute;inset-block-start:-3000px': 'off-screen',
    'position:absolute;inset-inline-end:3000px': 'off-screen', 'position:absolute;left:-3000px!important;left:auto': 'off-screen',
    'margin:0 0 0 -1000px': 'off-screen', 'margin:0 0 0 -999px': null,
    'position:absolute;inset:0 auto auto -1000px': 'off-screen', 'position:absolute;inset:0 auto auto -999px': null,
    'margin:0 auto': null, 'margin:-1px': null, 'position:absolute;inset:0': null, 'position:absolute;left:-3000px;left:auto': null,
    'inset:0 auto auto -3000px': null, 'position:sticky;inset:0 auto auto -3000px': null,
    // Off-canvas menus.
    'margin:0 0 0 -100%': null, 'margin:0 -100vw': null, 'position:absolute;inset:0 0 0 -100%': null, 'position:fixed;inset:0 auto 0 -100vw': null,
    // What cannot be read hides nothing.
    'margin:calc(-3000px + 3000px)': null, 'margin:calc(1px - 2px) -3000px': null, 'position:absolute;inset:auto auto auto var(--x)': null,
    'margin:-3000px 0 0 0 0': null, 'margin:-3000px 5 0 0': null, 'margin:-3000px foo': null, 'margin:-3000px, 0': null, 'margin:-3000 0 0': null,
  });
});

test('offset, margin and padding of a side are added up, where the markup says where the box starts', () => {
  assertHiding({
    'position:absolute;left:20px;margin-left:-3000px': 'off-screen', 'position:absolute;left:0;margin:0 0 0 -3000px': 'off-screen',
    'position:absolute;left:-600px;margin-left:-600px': 'off-screen', 'position:absolute;top:-600px;margin-top:-600px': 'off-screen',
    'position:absolute;left:-3000px;margin:auto': 'off-screen', 'position:absolute;margin-left:-3000px': 'off-screen',
    'position:absolute;left:unset;margin-left:-3000px': 'off-screen', 'margin:0 0 0 -3000px;padding-left:20px': 'off-screen',
    'position:absolute;left:-3000px;margin-left:3000px': null, 'margin-left:-3000px;padding-left:3000px': null, 'margin-top:-3000px;padding-top:3000px': null,
    'padding-left:-3000px': null, 'margin:-900px;padding:-900px': null,
    // A wide box in the middle, by its longhands and by a shorthand, and one that starts far enough to the right.
    'position:absolute;left:50%;margin-left:-1000px': null, 'position:absolute;left:50%;margin:0 0 0 -1000px;width:2000px': null,
    'position:absolute;inset:0 auto auto 50%;margin:0 0 0 -1280px;width:2560px': null, 'position:absolute;top:100%;margin:-1200px 0 0': null,
    'position:absolute;left:500px;margin:0 0 0 -1000px;width:1000px': null, 'position:absolute;left:calc(100% - 20px);margin-left:-1000px': null,
    // Without a position an offset says nothing.
    'left:50%;margin:0 0 0 -3000px': 'off-screen',
    // A box that hangs on the right or the bottom is not moved by its left or top margin; under `relative` it is.
    'position:absolute;right:0;margin:0 0 0 -1000px;width:400px': null, 'position:fixed;bottom:0;margin-top:-3000px': null,
    'position:relative;right:0;margin:0 0 0 -3000px': 'off-screen', 'position:relative;bottom:0;margin-top:-3000px': 'off-screen',
    // An offset from the right or the bottom pushes a box out when the other side does not hold it.
    'position:absolute;right:1000px': 'off-screen', 'position:absolute;right:999px': null,
    'position:absolute;right:3000px;left:auto': 'off-screen', 'position:absolute;inset:0 0 1200px 0': null, 'position:absolute;top:0;bottom:1200px': null,
    'position:relative;left:0;right:3000px': null, 'right:3000px;bottom:3000px': null,
  });
});

test('a box pushed out on the other side too covers the page, where CSS uses both sides', () => {
  assertHiding({
    'margin:0 -3000px;padding:0 3000px': null, 'margin:0 -3000px;text-align:center': null, 'margin-left:-3000px;margin-right:-3000px': null,
    'position:absolute;left:0;right:0;margin:0 -3000px;text-align:center': null, 'position:absolute;inset:0 -3000px;text-align:center': null,
    'position:absolute;top:-3000px;right:-3000px;bottom:-3000px;left:-3000px;margin:auto': null, 'position:fixed;top:-3000px;bottom:-3000px': null,
    'position:absolute;left:-3000px;right:0': 'off-screen', 'position:absolute;inset:-3000px 0 0': 'off-screen',
    // A negative margin below a box moves what follows it, not the box.
    'margin:-3000px 0': 'off-screen', 'margin:0 0 -3000px;padding:0 0 3000px': null,
    // Under `relative` left wins over right and top over bottom; without a position neither is read.
    'position:relative;left:-3000px;right:-3000px': 'off-screen', 'position:relative;top:-3000px;bottom:-3000px': 'off-screen',
    'margin-left:-3000px;right:-3000px': 'off-screen',
  });
});

test('font hides by a size of 1 px or less, but not by 0, which puts a picture in the place of a text', () => {
  assertHiding({
    'font:1px/1px Arial,sans-serif': 'font-size:0', 'font:.5px Arial': 'font-size:0', 'font:2px/1 Arial': null, 'font:16px/0 Arial': null,
    'font:16px Arial;font-size:0': 'font-size:0', 'font-size:0!important;font:16px Arial': 'font-size:0',
    'font-size:0;font:16px Arial': null, 'font-size:1px;font:menu': null, 'font:1px/1px Arial;font-size:16px': null,
    'font:0/0 a': null, 'font: 0 / 0 a': null, 'font:normal normal 400 0/0 a': null, 'font:0px/1 Arial': null, 'font:0': null, 'font:var(--text)': null,
  });
  // Under an element whose font size is 0, a size given with `font` counts as one given with `font-size`.
  const within = (/** @type {string} */ style) => hiddenBy([{ style: 'font-size:0' }, { style }])?.how ?? null;
  assert.deepEqual(['font:16px Arial', 'font:var(--text)', 'font:1.2em Arial', 'font:inherit'].map(within), [null, null, 'font-size:0', 'font-size:0']);
  assert.equal(hiddenBy([{ style: 'font:1px/1px Arial' }, { style: 'font-size:16px' }]), null);
});

test('an important declaration hides or shows against a later one that is not', () => {
  assertHiding({
    'display:none!important;display:block': 'display:none', 'display:none ! IMPORTANT ;display:block': 'display:none', 'display:block!important;display:none': null,
    'display:none;display:block!important': null, 'visibility:hidden!important;visibility:visible': 'visibility:hidden',
    'height:0!important;overflow:hidden;height:auto': 'zero size', 'margin:0!important;margin-left:-3000px': null, 'margin-left:-3000px!important;margin:0': 'off-screen',
    'margin-left:-3000px;margin:0': null,
  });
});

test('a box is as large as its minimum size at least, and padding by a shorthand counts as padding', () => {
  assertHiding({
    'height:0;overflow:hidden;min-height:40px': null, 'height:0;overflow:hidden;min-height:3px': null, 'height:0;overflow:hidden;min-height:2px': 'zero size',
    'width:1px;min-width:100%;overflow:hidden': null, 'max-height:0;min-height:100px;overflow:hidden': null, 'height:0;overflow:hidden;min-height:var(--h)': null,
    'height:0;overflow:hidden;min-height:auto': 'zero size', 'height:0;overflow:hidden;min-height:initial': 'zero size', 'height:0;overflow:hidden;min-height:unset': 'zero size',
    'height:0;overflow:hidden;padding-bottom:56.25%;padding:0': 'zero size', 'height:0;overflow:hidden;padding:0 20px': 'zero size',
    'width:0;overflow:hidden;padding:20px 0': 'zero size', 'width:0;overflow:hidden;padding:0 20px': null,
    'height:0;overflow:hidden;padding:0;padding-bottom:calc(50% + 10px)': null,
    'width:0;overflow:hidden;padding-left:9px': null, 'width:0;overflow:hidden;padding-right:9px': null,
  });
});

test('the known limits of reading a style are as docs/CHECKS-SPEC.md names them', () => {
  assertHiding({
    'position:absolute;left:50%;margin-left:-9999px': null, 'position:absolute;left:-9999px;right:-9999px': null, 'position:absolute;inset:-9999px': null,
    'margin-left:-9999px;margin:undefined': null, 'margin-left:-9999px;margin:var(--x)': null, 'height:0;overflow-y:hidden': null,
  });
});

test('the hiding element is described with its tag, attribute, line, id and whether it is built to be opened', () => {
  assert.deepEqual(hiddenBy([{ tag: 'section', style: 'display:none', id: ' menu ', revealable: true }, { tag: 'p' }]), {
    how: 'display:none', element: 'section[style="display:none"]', line: 3, id: 'menu', revealable: true,
  });
  const long = hiddenBy([{ style: `display:none;${'x:y;'.repeat(80)}` }]);
  assert.ok((long?.element.length ?? 0) <= 120);
  assert.ok(long?.element.endsWith('…]'));
});

test('every element that hides the content is listed, by way of hiding, outermost first', () => {
  let state = enterElement(VISIBLE, { tag: 'div', hidden: null, style: 'display:none', line: 1, id: 'modal', revealable: true });
  state = enterElement(state, { tag: 'div', hidden: null, style: 'position:absolute;left:-9999px', line: 2 });
  state = enterElement(state, { tag: 'div', hidden: '', style: null, line: 3 });
  assert.deepEqual(concealments(state).map((entry) => [entry.how, entry.line, entry.revealable]), [
    ['display:none', 1, true], ['hidden attribute', 3, false], ['off-screen', 2, false],
  ]);
  // Once an element hides for certain, the elements inside it add nothing that could change the answer.
  const certain = enterElement(enterElement(state, { tag: 'p', hidden: '', style: null, line: 4 }), { tag: 'p', hidden: '', style: null, line: 5 });
  assert.equal(certain.gone.length, 2);
});

test('a frame of 2 pixels or less in either direction is tiny', () => {
  assert.equal(tinyFrame({ width: '0', height: '0', style: null }), true);
  assert.equal(tinyFrame({ width: '2', height: '2', style: null }), true);
  assert.equal(tinyFrame({ width: '600', height: '1', style: null }), true);
  assert.equal(tinyFrame({ width: null, height: null, style: 'width:1px;height:400px' }), true);
  assert.equal(tinyFrame({ width: '100%', height: '315', style: null }), false);
  assert.equal(tinyFrame({ width: null, height: null, style: null }), false);
  assert.equal(tinyFrame({ width: '560', height: '0', style: 'height:315px' }), false, 'the style wins over the attribute');
  assert.equal(tinyFrame({ width: '560', height: '315', style: 'height:0' }), true);
});

test('a frame is as large as its minimum size at least, and no larger than its maximum', () => {
  /** The `width` attribute, the style, and whether the frame is tiny. @type {[string|null, string, boolean][]} */
  const rows = [
    [null, 'width:1px;min-width:100%;height:640px', false], ['0', 'min-width:100%', false], [null, 'height:0;min-height:300px', false], [null, 'height:1px;min-height:50vh', false],
    [null, 'width:1px;min-width:3px', false], [null, 'width:1px;min-width:2px', true], ['0', 'width:0;min-width:0', true], ['1', 'height:300px', true], ['1px', 'height:300px', true],
    [null, 'max-height:0', true], [null, 'max-width:2px', true], [null, 'max-width:3px', false], [null, 'max-width:0;min-width:200px', false],
    [null, 'width:0!important;width:300px', true], [null, 'width:300px!important;width:0', false],
    ['0', 'width:auto', false], ['1', 'width:var(--w)', false], [null, 'width:calc(1px + 10%)', false],
  ];
  for (const [width, style, tiny] of rows) assert.equal(tinyFrame({ width, height: null, style }), tiny, `width=${width} style="${style}"`);
});

test('reading a style takes linear time, however the value is built', () => {
  const started = cpuNow();
  lengthPx(`${'1'.repeat(40_000)}x`);
  parseStyle('/* '.repeat(80_000));
  parseStyle(`opacity:${'1'.repeat(40_000)}x; height:${'1'.repeat(40_000)}x; left:${'1'.repeat(40_000)}x`);
  enterElement(VISIBLE, { tag: 'div', hidden: null, style: `transform:${'translate('.repeat(20_000)}; font-size:${'9'.repeat(40_000)}x`, line: 1 });
  const elapsed = cpuNow() - started;
  assertWithin(elapsed, 2000, 'reading styles built to be slow');
  assert.equal(parseStyle(`${'a:b;'.repeat(MAX_STYLE_CHARS)}display:none`).has('display'), false, 'only the start of a long style is read');
});
