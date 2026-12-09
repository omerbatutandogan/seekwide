// The printed report leaves no finding out. A browser cannot run in `npm test`, so these tests read the report's HTML
// and its style sheet: every finding row is open or opened by a print rule, no rule that holds on paper hides more
// than what is on a short list, and what is hidden holds no finding. They do not replace a look at the print preview
// before a release.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SEVERITIES } from '../../plugin/server/src/config.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { makeFinding, makeRun } from '../helpers/run-factory.js';
import { parseHtml } from './safety.js';

const SITE = 'https://example.test';

/**
 * What the @media print block may hide: the contents list, the chevron icon of a row and the pictures in the method
 * section. Anything else it hides could be a finding. A selector joins this list only with a reason that is not a finding.
 */
const ALLOWED_HIDDEN_IN_PRINT = ['.idx', '.chev', '.method svg'];

/**
 * What a rule outside the print block may hide, where it holds on paper too (a rule for screens only does not count):
 * the note for browsers that cannot open an Info row on paper (hidden on screen, shown by the print block, hidden again
 * where ::details-content works) and the browser's own triangle in a row's summary. The same rule applies: no finding.
 */
const ALLOWED_HIDDEN_ELSEWHERE = ['.pnote', '.f summary::-webkit-details-marker'];

/** The condition of the rule that hides the .pnote note where a browser opens the rows on paper itself. */
const SUPPORTS_DETAILS_CONTENT = /^@supports\s*\(?\s*selector\(\s*(?:details\s*)?::details-content\s*\)\s*\)?$/i;

/**
 * One row per check: its id, the severity of its findings and the pages it is found on. Three modules, each with
 * all five severities. The severity is set here and not read from the check's definition: the report prints what a
 * finding says, so the table does not claim these are the severities the checks have. A check on several pages
 * shows a table of them (the same evidence) or a box per page (different evidence).
 * @type {[string, string, string[]][]}
 */
const CHECKS = [
  ['seo.robots.disallow_all', 'critical', ['/robots.txt']],
  ['seo.canonical.multiple', 'high', ['/products/shoes']],
  ['seo.canonical.cross_host', 'medium', ['/blog/syndicated']],
  ['seo.canonical.missing', 'low', ['/about', '/contact', '/pricing']],
  ['seo.content.thin', 'info', ['/thanks']],
  ['links.orphan.sitemap_only', 'critical', ['/old/landing']],
  ['links.internal.broken', 'high', ['/blog', '/blog/post-1']],
  ['links.anchor.empty', 'medium', ['/team']],
  ['links.internal.nofollow', 'low', ['/careers']],
  ['links.depth.deep', 'info', ['/archive/2019/04/old-post']],
  ['security.wordpress.core_vulnerable', 'critical', ['/wp-includes/version.php']],
  ['security.embeds.hidden_frame', 'high', ['/offers']],
  ['security.content.foreign_script', 'medium', ['/guestbook']],
  ['security.headers.hsts_missing', 'low', ['/']],
  ['security.headers.csp_missing', 'info', ['/']],
];

const FINDINGS = CHECKS.flatMap(([checkId, severity, paths]) =>
  paths.map((path, i) =>
    makeFinding({
      check_id: checkId,
      severity: /** @type {any} */ (severity),
      title: `Finding of ${checkId}`,
      url: `${SITE}${path}`,
      // The pages of links.internal.broken differ in the evidence, the selector and the line: too much for a table, so each gets its own box.
      selector: checkId === 'links.internal.broken' ? `a[href="/gone-${i}"]` : 'head > title',
      line: checkId === 'links.internal.broken' ? 40 + i : null,
      evidence: checkId === 'links.internal.broken' ? { observed: { target: `${SITE}/gone-${i}`, status: 404 + i }, expected: 'A link to a page that answers 200' } : { observed: 'Observed value', expected: 'Expected value' },
    }),
  ),
);

const OUT = renderHtml(
  makeRun({
    findings: FINDINGS,
    modules_requested: ['seo', 'links', 'security'],
    modules: {
      seo: { score: 78, coverage: 0.94, checks_total: 34, checks_run: 32, checks_skipped: 2, note: null },
      links: { score: 88, coverage: 0.8, checks_total: 10, checks_run: 8, checks_skipped: 2, note: null },
      security: { score: 61, coverage: 0.9, checks_total: 12, checks_run: 11, checks_skipped: 1, note: null },
    },
  }),
);
const CSS = parseHtml(OUT).css;

// ---- A style sheet as rules, and what it hides on paper.
// Hiding means what the issue says: display:none, visibility:hidden (or collapse) and content-visibility:hidden. Other
// ways to take a finding off the page (opacity:0, a height of 0 with overflow:hidden, clip, a position off the page,
// text the colour of the background) are not looked for, and no rule of this report uses them.
// The reader below knows plain rules, nesting and the at-rules a print block may hold. Anything else it meets stops
// the test with a message, so a construct it cannot read is never read as "hides nothing".

/**
 * @param {string} text
 * @param {number} start The index of an opening quote.
 * @returns {number} The index after the closing quote.
 */
function endOfString(text, start) {
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === text[start]) return i + 1;
  }
  return assert.fail(`print.test.js: a string that starts at "${text.slice(start, start + 20)}" in the style sheet never ends`);
}

/** @param {string} sheet @returns {string} The sheet without its comments (a "}" or ";" in one is not CSS), strings kept whole. */
function withoutComments(sheet) {
  let out = '';
  for (let i = 0; i < sheet.length; i += 1) {
    if (sheet[i] === '"' || sheet[i] === "'") {
      const end = endOfString(sheet, i);
      out += sheet.slice(i, end);
      i = end - 1;
    } else if (sheet[i] === '\\') {
      out += sheet.slice(i, i + 2);
      i += 1;
    } else if (sheet.startsWith('/*', i)) {
      const end = sheet.indexOf('*/', i + 2);
      assert.notEqual(end, -1, 'print.test.js: a comment in the style sheet never ends');
      out += ' ';
      i = end + 1;
    } else {
      out += sheet[i];
    }
  }
  return out;
}

/**
 * @param {string} text Rules, or the inside of one.
 * @returns {({declaration: string}|{prelude: string, body: string})[]} Its statements: "name:value" ended by ";" or the end, and blocks "prelude{body}".
 */
function statements(text) {
  /** @type {({declaration: string}|{prelude: string, body: string})[]} */
  const found = [];
  let start = 0;
  let parens = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = endOfString(text, i) - 1;
    } else if (c === '\\') {
      i += 1;
    } else if (c === '(' || c === ')') {
      parens += c === '(' ? 1 : -1;
    } else if (c === ';' && parens === 0) {
      if (text.slice(start, i).trim() !== '') found.push({ declaration: text.slice(start, i).trim() });
      start = i + 1;
    } else if (c === '}') {
      assert.fail(`print.test.js: a "}" closes nothing near "${text.slice(Math.max(0, i - 30), i + 1)}" in the style sheet`);
    } else if (c === '{') {
      let depth = 1;
      let close = i + 1;
      while (close < text.length && depth > 0) {
        const d = text[close];
        if (d === '"' || d === "'") {
          close = endOfString(text, close);
        } else if (d === '\\') {
          close += 2;
        } else {
          depth += d === '{' ? 1 : d === '}' ? -1 : 0;
          close += 1;
        }
      }
      assert.equal(depth, 0, `print.test.js: the block "${text.slice(start, i).trim()}" in the style sheet is never closed`);
      found.push({ prelude: text.slice(start, i).trim().replace(/\s+/g, ' '), body: text.slice(i + 1, close - 1) });
      start = close;
      i = close - 1;
    }
  }
  if (text.slice(start).trim() !== '') found.push({ declaration: text.slice(start).trim() });
  return found;
}

/** @param {string} list @returns {string[]} The items of a comma list ("a, b"), commas in brackets, parentheses and strings kept. */
function splitList(list) {
  /** @type {string[]} */
  const items = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === '"' || list[i] === "'") i = endOfString(list, i) - 1;
    else if (list[i] === '(' || list[i] === '[') depth += 1;
    else if (list[i] === ')' || list[i] === ']') depth -= 1;
    else if (list[i] === ',' && depth === 0) {
      items.push(list.slice(start, i));
      start = i + 1;
    }
  }
  items.push(list.slice(start));
  return items.map((item) => item.trim().replace(/\s+/g, ' ')).filter(Boolean);
}

/** The at-rules whose block holds rules, or declarations for the rule around them: the print block may use any of them. */
const GROUP = /^@(?:media|supports|layer|container|scope|starting-style)\b/;
/** The at-rules whose block holds declarations of its own. */
const LEAF = /^@(?:page|font-face)\b/;

/** @param {string} text A declaration, "display: none !important". @returns {[string, string]} */
function declarationOf(text) {
  const colon = text.indexOf(':');
  assert.ok(colon > 0, `print.test.js cannot read "${text}" in the style sheet as a declaration`);
  return [text.slice(0, colon).trim().toLowerCase(), text.slice(colon + 1).replace(/!\s*important/i, '').trim().toLowerCase()];
}

/**
 * @param {string} text Rules without comments.
 * @param {string[]} [around] The conditions ("@media print") around these rules.
 * @param {string[]|null} [parents] The selectors of the rule these are nested in, or null at the top.
 * @returns {{around: string[], selectors: string[], declarations: [string, string][]}[]} Every rule with its declarations. A rule nested in another has the selectors of both ("&" replaced by its parent, else a descendant); the conditions around it are all in `around`.
 */
function rulesOf(text, around = [], parents = null) {
  /** @type {{around: string[], selectors: string[], declarations: [string, string][]}[]} */
  const found = [];
  /** @type {[string, string][]} */
  const own = [];
  for (const statement of statements(text)) {
    if ('declaration' in statement) {
      if (parents === null) assert.match(statement.declaration, /^@layer\b[^{}]*$/, `print.test.js cannot read "${statement.declaration}" at the top of the style sheet`);
      else own.push(declarationOf(statement.declaration));
    } else if (GROUP.test(statement.prelude)) {
      found.push(...rulesOf(statement.body, [...around, statement.prelude], parents));
    } else if (LEAF.test(statement.prelude)) {
      found.push(...rulesOf(statement.body, around, [statement.prelude]));
    } else {
      assert.ok(!statement.prelude.startsWith('@'), `print.test.js cannot read the at-rule "${statement.prelude}" in the style sheet; teach rulesOf() to read it`);
      const selectors = splitList(statement.prelude).flatMap((selector) => (parents === null ? [selector] : parents.map((parent) => (selector.includes('&') ? selector.replaceAll('&', parent) : `${parent} ${selector}`))));
      found.push(...rulesOf(statement.body, around, selectors));
    }
  }
  return own.length > 0 && parents !== null ? [{ around, selectors: parents, declarations: own }, ...found] : found;
}

/** @param {[string, string]} declaration */
const hides = ([property, value]) => (property === 'display' && value === 'none') || (property === 'visibility' && (value === 'hidden' || value === 'collapse')) || (property === 'content-visibility' && value === 'hidden');

/** @param {string} condition One condition around a rule. @returns {boolean} Whether it holds on paper. A @media query that is neither a media type (with features) nor features alone stops the test. */
function holdsOnPaper(condition) {
  const media = /^@media\b(.*)$/.exec(condition);
  if (media === null) return true; // @supports, @layer, @container, @scope and @starting-style: taken to hold, the stricter reading
  const queries = splitList(media[1].toLowerCase());
  const holds = (queries.length > 0 ? queries : ['all']).map((query) => {
    const typed = /^(?:(not|only)\s+)?(all|print|screen|speech)(\s+and\s+.+)?$/.exec(query);
    if (typed === null) {
      assert.ok(query.startsWith('('), `print.test.js cannot tell whether "${condition}" holds on paper; teach holdsOnPaper() to read it`);
      return true; // features alone: every media type, paper too
    }
    assert.ok(typed[1] !== 'not' || typed[3] === undefined, `print.test.js cannot tell whether "${condition}" holds on paper; teach holdsOnPaper() to read it`);
    return (typed[2] === 'print' || typed[2] === 'all') !== (typed[1] === 'not');
  });
  return holds.some(Boolean);
}

/**
 * @param {ReturnType<typeof rulesOf>} rules
 * @returns {{selector: string, declaration: string, inPrint: boolean, where: string}[]} Each selector that a rule holding on paper hides, how, and whether the rule is in a @media print block.
 */
function hiddenOnPaper(rules) {
  return rules
    .filter((rule) => rule.around.map(holdsOnPaper).every(Boolean))
    .flatMap((rule) => {
      const inPrint = rule.around.some((condition) => /^@media\b.*\bprint\b/.test(condition));
      return rule.declarations.filter(hides).flatMap(([property, value]) => rule.selectors.map((selector) => ({ selector, declaration: `${property}:${value}`, inPrint, where: rule.around.at(-1) ?? 'no condition' })));
    });
}

const RULES = rulesOf(withoutComments(CSS));
/** The rules of the @media print block (nested at-rules, and rules nested in rules, included). */
const PRINT = RULES.filter((rule) => rule.around.some((condition) => /^@media\b.*\bprint\b/.test(condition)));
const HIDDEN_ON_PAPER = hiddenOnPaper(RULES);

// ---- The report as a tree of elements.

/** @typedef {{tag: string, attrs: Record<string, string|null>, children: Node[], parent: Node|null, text?: undefined}} Element */
/** @typedef {{text: string, parent: Node|null, tag?: undefined}} Text */
/** @typedef {Element|Text} Node */

const VOID = new Set(['meta', 'img', 'br']);
const TOKEN = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*(?:\s*=\s*"[^"]*")?)*)\s*(\/?)>/g;
const ATTRIBUTE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*"([^"]*)")?/g;

const decode = (/** @type {string} */ text) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * @param {string} markup A report whose tags are well formed, as the renderer writes them (assertSafeHtml checks that).
 * @returns {Element}
 */
function parseTree(markup) {
  const source = markup.replace(/<style>[\s\S]*?<\/style>/, '').replace(/^<!doctype html>\n/i, '');
  /** @type {Element} */
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  /** @type {Element} */
  let node = root;
  let last = 0;
  /** @param {string} text */
  const addText = (text) => {
    if (text !== '') node.children.push({ text: decode(text), parent: node });
  };
  for (const match of source.matchAll(TOKEN)) {
    addText(source.slice(last, match.index));
    last = match.index + match[0].length;
    const name = match[2].toLowerCase();
    if (match[1] === '/') {
      let open = node;
      while (open !== root && open.tag !== name) open = /** @type {Element} */ (open.parent);
      node = open === root ? root : /** @type {Element} */ (open.parent);
      continue;
    }
    /** @type {Record<string, string|null>} */
    const attrs = {};
    for (const attribute of match[3].matchAll(ATTRIBUTE)) attrs[attribute[1].toLowerCase()] = attribute[2] === undefined ? null : decode(attribute[2]);
    /** @type {Element} */
    const element = { tag: name, attrs, children: [], parent: node };
    node.children.push(element);
    if (match[4] !== '/' && !VOID.has(name)) node = element;
  }
  addText(source.slice(last));
  return root;
}

/** @param {Node} node @returns {Element[]} Every element below `node`. */
const below = (node) => (node.tag === undefined ? [] : node.children.flatMap((child) => (child.tag === undefined ? [] : [child, ...below(child)])));

/** @param {Element} node @param {string} name */
const hasClass = (node, name) => (node.attrs.class ?? '').split(/\s+/).includes(name);

/** @param {Node} node @returns {string} The text below a node, hidden or not. */
const rawText = (node) => (node.tag === undefined ? node.text : node.children.map(rawText).join(' ')).replace(/\s+/g, ' ').trim();

const TREE = parseTree(OUT);
const ELEMENTS = below(TREE);
const ROWS = ELEMENTS.filter((el) => el.tag === 'details' && hasClass(el, 'f'));

// ---- Selectors: the ones a print block that hides little needs, and no more. A selector this cannot read stops the test, so it never misjudges one.

/**
 * @param {Element} node
 * @param {string} compound A tag, classes and an id with no space: "svg", ".idx", "details.f".
 */
function matchesCompound(node, compound) {
  const parts = /^([a-zA-Z][a-zA-Z0-9]*)?((?:[.#][a-zA-Z_][-\w]*)*)$/.exec(compound);
  assert.ok(parts, `print.test.js cannot read the selector part "${compound}" of the print block; teach matches() to read it`);
  if (parts[1] !== undefined && parts[1].toLowerCase() !== node.tag) return false;
  return [...parts[2].matchAll(/([.#])([^.#]+)/g)].every(([, kind, name]) => (kind === '.' ? hasClass(node, name) : node.attrs.id === name));
}

/**
 * @param {Element} node
 * @param {string} selector Compounds joined by spaces (descendants).
 */
function matches(node, selector) {
  // A rule that hides the marker or the ::before box of an element hides no element and none of its text.
  if (GENERATED_CONTENT.some((pseudo) => selector.endsWith(pseudo))) return false;
  const compounds = selector.split(' ');
  const [target, ...ancestors] = compounds.reverse();
  if (!matchesCompound(node, target)) return false;
  let parent = /** @type {Element|null} */ (node.parent);
  for (const compound of ancestors) {
    while (parent !== null && !matchesCompound(parent, compound)) parent = /** @type {Element|null} */ (parent.parent);
    if (parent === null) return false;
    parent = /** @type {Element|null} */ (parent.parent);
  }
  return true;
}

/** Pseudo-elements that are boxes the browser makes, with no text of the report in them. */
const GENERATED_CONTENT = ['::-webkit-details-marker', '::marker', '::before', '::after'];

const HIDDEN_ELEMENTS = new Set(HIDDEN_ON_PAPER.flatMap(({ selector }) => ELEMENTS.filter((el) => matches(el, selector))));

/** @param {Node} node @returns {boolean} Whether the node, or an element around it, is one the print block hides. */
function isHiddenOnPaper(node) {
  for (let up = /** @type {Node|null} */ (node); up !== null; up = up.parent) if (HIDDEN_ELEMENTS.has(/** @type {Element} */ (up))) return true;
  return false;
}

/** @param {Node} node @returns {string} */
function collectPaperText(node) {
  if (node.tag === undefined) return node.text;
  return HIDDEN_ELEMENTS.has(node) ? '' : node.children.map(collectPaperText).join(' ');
}

/** @param {Node} node @returns {string} The text of the node as it prints: nothing when the node or an element around it is hidden, and nothing from a hidden element below. */
const paperText = (node) => (isHiddenOnPaper(node) ? '' : collectPaperText(node).replace(/\s+/g, ' ').trim());

// ---- What the rows say about themselves.

/** @param {Element} row @returns {string} The check id in the row's meta line. */
const checkIdOf = (row) => rawText(/** @type {Element} */ (below(row).find((el) => matches(el, '.meta code'))));

/** @param {Element} row @returns {string} The severity the row's chip names. */
const severityOf = (row) => /** @type {string} */ (/** @type {Element} */ (below(row).find((el) => hasClass(el, 'chip'))).attrs.class).match(/\bs-(\w+)/)?.[1];

/** @param {string} checkId @returns {Element} The row of a check. */
function rowOf(checkId) {
  const row = ROWS.find((r) => checkIdOf(r) === checkId);
  assert.ok(row, `${checkId}: the report has no row for this check`);
  return row;
}

test('the report under test has a row for each of 15 checks, five severities in each of three modules', () => {
  assert.equal(new Set(CHECKS.map(([, severity]) => severity)).size, SEVERITIES.length);
  for (const module of ['seo', 'links', 'security']) {
    assert.deepEqual(CHECKS.filter(([id]) => id.startsWith(`${module}.`)).map(([, severity]) => severity), [...SEVERITIES], `${module}: one check of each severity, in order`);
  }
  assert.equal(ROWS.length, CHECKS.length, 'one row per check');
  for (const [checkId, severity] of CHECKS) assert.equal(severityOf(rowOf(checkId)), severity, `${checkId}: the row names the severity of its findings`);
  assert.ok(ELEMENTS.filter((el) => hasClass(el, 'mod')).length >= 3, 'a panel for each module');
  assert.ok(PRINT.length > 0, 'the style sheet has a @media print block');
});

test('print: every row of severity low and above is open, so it prints in every browser', () => {
  const closed = FINDINGS.filter((f) => f.severity !== 'info' && !('open' in rowOf(f.check_id).attrs));
  assert.equal(closed.length, 0, closed.map((f) => `${f.check_id} (${f.severity}, ${f.url}): its <details class="f"> row has no "open" attribute, so a browser prints only its summary line`).join('\n'));
});

test('print: every Info row is covered by the details::details-content rule, and the .pnote note is there for browsers without it', () => {
  const infoRows = FINDINGS.filter((f) => f.severity === 'info').map((f) => rowOf(f.check_id));
  assert.ok(infoRows.length >= 3, 'Info rows in three modules');
  const opens = PRINT.filter((rule) => rule.declarations.some(([property, value]) => property === 'content-visibility' && value === 'visible') && rule.declarations.some(([property, value]) => property === 'display' && value === 'block'));
  const covers = (/** @type {Element} */ row) => opens.some((rule) => rule.selectors.some((selector) => selector.endsWith('::details-content') && (selector === '::details-content' || matches(row, selector.slice(0, -'::details-content'.length)))));
  const uncovered = infoRows.filter((row) => !covers(row));
  assert.equal(uncovered.length, 0, uncovered.map((row) => `${checkIdOf(row)} (info): no @media print rule with content-visibility:visible and display:block on ::details-content covers its closed row, so a browser prints only its summary line`).join('\n'));

  assert.ok(ELEMENTS.some((el) => hasClass(el, 'pnote')), 'the report has no .pnote note for browsers that cannot open an Info row on paper');
  const unannounced = infoRows.filter((row) => {
    let panel = /** @type {Element|null} */ (row.parent);
    while (panel !== null && !hasClass(panel, 'mod')) panel = /** @type {Element|null} */ (panel.parent);
    return panel === null || !below(panel).some((el) => hasClass(el, 'pnote'));
  });
  assert.equal(unannounced.length, 0, unannounced.map((row) => `${checkIdOf(row)} (info): its module has no .pnote note`).join('\n'));
  assert.ok(PRINT.some((rule) => rule.selectors.includes('.pnote') && rule.declarations.some(([property, value]) => property === 'display' && value === 'block')), 'the print block does not show .pnote, so a browser without ::details-content prints no note');
  assert.ok(RULES.some((rule) => rule.around.some((condition) => SUPPORTS_DETAILS_CONTENT.test(condition)) && rule.selectors.includes('.pnote') && rule.declarations.some(hides)), 'no @supports selector(::details-content) rule hides .pnote, so a browser that opens the rows prints a note that does not apply');
});

test('print: nothing that holds on paper is hidden but the contents list, the chevron icon, the method pictures, the note and the summary marker', () => {
  const unexpected = HIDDEN_ON_PAPER.filter(({ selector, inPrint }) => !(inPrint ? ALLOWED_HIDDEN_IN_PRINT : ALLOWED_HIDDEN_ELSEWHERE).includes(selector));
  assert.equal(unexpected.length, 0, `${unexpected.map(({ selector, declaration, where }) => `"${selector}" is hidden (${declaration}, ${where})`).join('\n')}\nOnly ${ALLOWED_HIDDEN_IN_PRINT.join(', ')} may be hidden in the @media print block, and only ${ALLOWED_HIDDEN_ELSEWHERE.join(', ')} elsewhere, because anything else may hold a finding`);
});

test('print: the style sheet reader sees a hiding rule in nesting, at-rules, comments, strings and rules for every medium', () => {
  /** @param {string} sheet @returns {string[]} The selectors that hold on paper and are hidden, "(print)" after those of a @media print block. */
  const hiddenBy = (sheet) => hiddenOnPaper(rulesOf(withoutComments(sheet))).map(({ selector, inPrint }) => `${selector}${inPrint ? ' (print)' : ''}`);
  const cases = /** @type {[string, string[]][]} */ ([
    ['@media print{.panel{.hit{display:none}}}', ['.panel .hit (print)']],
    ['@media print{.panel{&.hit{display:none}}}', ['.panel.hit (print)']],
    ['@media print{.a,.b{.hit,&:hover{display:none}}}', ['.a .hit (print)', '.b .hit (print)', '.a:hover (print)', '.b:hover (print)']],
    ['.a{@media print{display:none}}', ['.a (print)']],
    ['@media print{@layer x{.hit{display:none}}}', ['.hit (print)']],
    ['@media print{@container (min-width:1px){.hit{visibility:hidden}}}', ['.hit (print)']],
    ['@media print{@scope (.a){.hit{content-visibility:hidden}}}', ['.hit (print)']],
    ['@media print{@starting-style{.hit{display:none !important}}}', ['.hit (print)']],
    ['@media print{/* } */.hit{display:none}}', ['.hit (print)']],
    ['@media print{.a{color:red}/* { ; */.hit{display:none}}', ['.hit (print)']],
    ['@media print{.a::after{content:"}{;/*"}.hit{display:none}}', ['.hit (print)']],
    ["@media print{.a::after{content:'\\'}{'}.hit{display:none}}", ['.hit (print)']],
    ['.hit{display:none}', ['.hit']],
    ['@media all{.hit{display:none}}', ['.hit']],
    ['@media (min-width:1px){.hit{display:none}}', ['.hit']],
    ['@media not screen{.hit{display:none}}', ['.hit']],
    ['@media screen,print{.hit{display:none}}', ['.hit (print)']],
    ['@media screen{.hit{display:none}}@media screen and (prefers-color-scheme:dark){.hit{display:none}}@media not print{.hit{display:none}}', []],
    ['@media print{.a{display:block}.b{visibility:visible;content-visibility:visible}}', []],
  ]);
  for (const [sheet, hidden] of cases) assert.deepEqual(hiddenBy(sheet), hidden, sheet);
  for (const sheet of ['@media foo{.a{display:none}}', '@media not print and (color){.a{display:none}}', '@keyframes k{from{display:none}}', '@import "x.css";', '.a{display:none', '.a{display:none}}', '.a{content:"}', '/* .a{display:none}']) {
    assert.throws(() => hiddenBy(sheet), assert.AssertionError, `${sheet} is not read as a sheet that hides nothing`);
  }
});

test('print: the check id and the URL of every finding are on the page, outside anything hidden on paper', () => {
  /** @type {string[]} */
  const missing = [];
  for (const finding of FINDINGS) {
    const who = `${finding.check_id} (${finding.severity}, ${finding.url})`;
    const row = rowOf(finding.check_id);
    if (!below(row).some((el) => el.tag === 'code' && paperText(el) === finding.check_id)) missing.push(`${who}: its check id is not on the printed page`);
    if (!below(row).some((el) => hasClass(el, 'u') && paperText(el) === finding.url)) missing.push(`${who}: its URL is not on the printed page`);
  }
  assert.equal(missing.length, 0, `${missing.join('\n')}\nA rule that holds on paper hides the row, or an element that holds them.`);
});
