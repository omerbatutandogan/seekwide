// What the declarations of an inline style come to (rule set 0.3.10). How they hide an element is tested in concealment.test.js.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_STYLE_CHARS, parseStyle } from '../../plugin/server/src/extract/inline-style.js';
import { assertWithin, cpuMs } from '../helpers/timing.js';

/** Fails with every style of a table that is read as other declarations than it says. @param {Record<string, Record<string, string>>} table */
const assertRead = (table) => assert.deepEqual(Object.fromEntries(Object.keys(table).map((style) => [style, Object.fromEntries(parseStyle(style))])), table);

/** The four longhands of a shorthand. @param {string} prefix @param {string[]} values  Top, right, bottom and left. */
const sides = (prefix, [top, right, bottom, left]) => ({ [`${prefix}top`]: top, [`${prefix}right`]: right, [`${prefix}bottom`]: bottom, [`${prefix}left`]: left });

/** @param {string} text  Given to every side of a margin that cannot be taken apart. */
const whole = (text) => sides('margin-', [text, text, text, text]);

test('a shorthand is read as the longhands it sets, a side left out as the opposite one', () => {
  assertRead({
    'margin:1px': whole('1px'),
    'margin:1px 2%': sides('margin-', ['1px', '2%', '1px', '2%']),
    'margin:1px auto 3px': sides('margin-', ['1px', 'auto', '3px', 'auto']),
    'margin:-1px 0 .5em -4vw': sides('margin-', ['-1px', '0', '.5em', '-4vw']),
    'padding:0 0 56.25%': sides('padding-', ['0', '0', '56.25%', '0']),
    'inset:1px 2px 3px 4px': sides('', ['1px', '2px', '3px', '4px']),
    'margin-block:1px 2px': { 'margin-top': '1px', 'margin-bottom': '2px' },
    'margin-inline:3px': { 'margin-left': '3px', 'margin-right': '3px' },
    'inset-inline:1px 2px': { left: '1px', right: '2px' },
    'padding-block-start:1px;padding-block-end:2px': { 'padding-top': '1px', 'padding-bottom': '2px' },
    'inset-inline-start:1px;inset-inline-end:2px': { left: '1px', right: '2px' },
  });
});

test('a shorthand that cannot be read whole gives each longhand all of it, which is no length', () => {
  assertRead({
    'margin:var(--gap)': whole('var(--gap)'), 'margin:calc(1px - 2px) -3px': whole('calc(1px - 2px) -3px'), 'margin:inherit': whole('inherit'),
    'margin:-1px 0 0 0 0': whole('-1px 0 0 0 0'), 'margin:-1px 5': whole('-1px 5'), 'margin:-1px, 0': whole('-1px, 0'), 'margin:-1px none': whole('-1px none'),
    'margin-inline-start:-1px 0': { 'margin-left': '-1px 0' },
  });
});

test('the last declaration of a longhand wins, and an important one over any that is not', () => {
  assertRead({
    'margin-left:-5px;margin:0': whole('0'),
    'margin:0;margin-left:-5px': sides('margin-', ['0', '0', '0', '-5px']),
    'margin:0!important;margin-left:-5px': whole('0'),
    'margin-left:-5px ! IMPORTANT;margin:0': sides('margin-', ['0', '0', '0', '-5px']),
    'margin-left:-5px;margin:var(--gap)': whole('var(--gap)'),
    'display:none!important;display:block': { display: 'none' },
    'display:none!important;display:block!important': { display: 'block' },
    'display:none/*!important*/;display:block': { display: 'block' },
    'display:none;display:!important': { display: 'none' },
  });
});

test('font sets the font size when it names one above 0 that can be read, and medium when it does not', () => {
  const sizes = {
    'font:1px/1px Arial': '1px', 'font:italic bold .8em/1.2 Arial': '.8em', 'font:700 14px Arial': '14px', 'font:16px/0 Arial': '16px',
    'font:12px / 1px "Open Sans",serif': '12px', 'font:1px var(--family)': '1px', 'font:80% Arial': '80%',
    'font:inherit': 'inherit', 'font:unset': 'unset',
    'font:0/0 a': 'medium', 'font:0 / 1px a': 'medium', 'font:0px/1px Arial': 'medium', 'font:italic bold 0 Arial': 'medium',
    'font:menu': 'medium', 'font:small serif': 'medium', 'font:var(--text)': 'medium', 'font:calc( 1px * 16 ) Arial': 'medium',
    // Without a font family CSS refuses them.
    'font:0': 'medium', 'font:1px': 'medium', 'font:1px/1px': 'medium',
    'font-size:0;font:16px Arial': '16px', 'font:16px Arial;font-size:0': '0', 'font-size:0!important;font:16px Arial': '0',
  };
  assertRead(Object.fromEntries(Object.entries(sizes).map(([style, size]) => [style, { 'font-size': size }])));
});

test('a style is read in linear time, however it is built, and only its first 20,000 characters', () => {
  const zeros = '0'.repeat(6000);
  const styles = [
    'margin:0;'.repeat(11_000), 'margin:0!important;'.repeat(5200), `padding:${'0 '.repeat(50_000)}`, `font:${'0/0 '.repeat(25_000)}a`, '/**/'.repeat(25_000),
    // Short enough for the end, where a pattern fails, to be read.
    `margin:${'0'.repeat(19_900)}!`, `margin:${zeros} ${zeros} ${zeros} !`, `margin:0${' '.repeat(19_900)}x`, `margin:${'.'.repeat(19_900)}`,
    `font:${'1'.repeat(19_900)}!`, `font:${zeros} ${zeros} ${zeros} !`, `font:1${'a'.repeat(19_900)}!`, `font:a${' '.repeat(19_900)}!`, `font:1px/${'1'.repeat(19_900)}`,
    `font:${'1px '.repeat(4900)}(`, `color:${'! '.repeat(9900)}important`, `color:!${' '.repeat(19_900)}ximportant`,
  ];
  const spent = cpuMs(() => {
    for (const style of styles) for (let i = 0; i < 10; i += 1) parseStyle(style);
  });
  assertWithin(spent, 1000, 'reading each of the styles ten times');
  const last = 'display:none';
  assert.equal(parseStyle(`${' '.repeat(MAX_STYLE_CHARS - last.length)}${last}`).get('display'), 'none');
  assert.equal(parseStyle(`${' '.repeat(MAX_STYLE_CHARS)}${last}`).size, 0);
});
