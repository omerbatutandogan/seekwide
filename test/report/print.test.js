// The printed report leaves no finding out. A browser cannot run in `npm test`, so these tests read the report's HTML
// and its style sheet: every finding row is open or opened by a print rule, the print block hides only what is on a
// short list, and what it hides holds no finding. They do not replace a look at the print preview before a release.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SEVERITIES } from '../../plugin/server/src/config.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { makeFinding, makeRun } from '../helpers/run-factory.js';
import { parseHtml } from './safety.js';

const SITE = 'https://example.test';

/**
 * What the print block may hide: the contents list, the chevron icon of a row and the pictures in the method section.
 * Anything else it hides could be a finding. A selector joins this list only with a reason that is not a finding.
 */
const ALLOWED_HIDDEN = ['.idx', '.chev', '.method svg'];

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

// ---- A style sheet as rules. Nothing here reads more than this report's sheet needs: blocks with a prelude, no strings with braces.

/**
 * @param {string} sheet
 * @returns {{prelude: string, body: string}[]} The top-level blocks: a prelude and the text between its braces.
 */
function blocks(sheet) {
  /** @type {{prelude: string, body: string}[]} */
  const found = [];
  let at = 0;
  for (let open = sheet.indexOf('{', at); open !== -1; open = sheet.indexOf('{', at)) {
    let depth = 1;
    let close = open + 1;
    for (; close < sheet.length && depth > 0; close += 1) depth += sheet[close] === '{' ? 1 : sheet[close] === '}' ? -1 : 0;
    found.push({ prelude: sheet.slice(at, open).trim().replace(/\s+/g, ' '), body: sheet.slice(open + 1, close - 1) });
    at = close;
  }
  return found;
}

/**
 * @param {string} sheet
 * @param {string[]} [around] The conditions ("@media print") around these rules.
 * @returns {{around: string[], selectors: string[], declarations: [string, string][]}[]} Every style rule, those inside @media and @supports too.
 */
function rulesOf(sheet, around = []) {
  return blocks(sheet).flatMap(({ prelude, body }) =>
    /^@(?:media|supports)\b/.test(prelude)
      ? rulesOf(body, [...around, prelude])
      : [{
          around,
          selectors: prelude.split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
          declarations: /** @type {[string, string][]} */ (body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')).trim().toLowerCase(), d.slice(d.indexOf(':') + 1).replace(/!important/i, '').trim().toLowerCase()])),
        }],
  );
}

/** @param {[string, string]} declaration */
const hides = ([property, value]) => (property === 'display' && value === 'none') || (property === 'visibility' && (value === 'hidden' || value === 'collapse')) || (property === 'content-visibility' && value === 'hidden');

const RULES = rulesOf(CSS);
const PRINT = RULES.filter((rule) => rule.around.some((condition) => /^@media\b.*\bprint\b/.test(condition)));
/** Each selector the print block hides, and how. */
const HIDDEN_ON_PAPER = PRINT.flatMap((rule) => rule.declarations.filter(hides).flatMap(([property, value]) => rule.selectors.map((selector) => ({ selector, declaration: `${property}:${value}` }))));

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
  assert.ok(RULES.some((rule) => rule.around.includes('@supports selector(::details-content)') && rule.selectors.includes('.pnote') && rule.declarations.some(hides)), 'no @supports selector(::details-content) rule hides .pnote, so a browser that opens the rows prints a note that does not apply');
});

test('print: the @media print block hides nothing but the contents list, the chevron icon and the method pictures', () => {
  const unexpected = HIDDEN_ON_PAPER.filter(({ selector }) => !ALLOWED_HIDDEN.includes(selector));
  assert.equal(unexpected.length, 0, `the @media print block hides ${unexpected.map(({ selector, declaration }) => `"${selector}" (${declaration})`).join(', ')}; only ${ALLOWED_HIDDEN.join(', ')} may be hidden on paper, because anything else may hold a finding`);
});

test('print: the check id and the URL of every finding are on the page, outside anything the print block hides', () => {
  /** @type {string[]} */
  const missing = [];
  for (const finding of FINDINGS) {
    const who = `${finding.check_id} (${finding.severity}, ${finding.url})`;
    const row = rowOf(finding.check_id);
    if (!below(row).some((el) => el.tag === 'code' && paperText(el) === finding.check_id)) missing.push(`${who}: its check id is not on the printed page`);
    if (!below(row).some((el) => hasClass(el, 'u') && paperText(el) === finding.url)) missing.push(`${who}: its URL is not on the printed page`);
  }
  assert.equal(missing.length, 0, `${missing.join('\n')}\nThe print block hides the row, or an element that holds them.`);
});
