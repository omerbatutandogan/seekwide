// How much of plugin/server/src is harder to follow than it needs to be, as one
// number, `excess`: the sum of
//
// - complexity: for every function, its cyclomatic complexity above 10. That is
//   1 plus one for each if, loop, case, catch, ?:, &&, ||, ?? and logical
//   assignment. A function inside another one is counted on its own.
// - length: for every function, its code lines above 60, divided by 10. A line
//   is a code line when it holds a token, so blank lines and comments count for
//   nothing, and neither does deleting them. The lines of a function inside
//   another one count for both.
// - duplication: the tokens that lie in a run of 50 or more tokens which also
//   occurs somewhere else, divided by 50. Names of variables and values of
//   literals are ignored, so renaming a copy does not hide it; names of
//   properties are kept, because they are what the code does.
//
// Left out of the duplication are import and re-export statements, which are
// alike by nature, and literal data: arrays and objects made of literals only,
// and `key: literal` entries of other objects. The table of letter widths, the
// lists of terms and the head of all 172 check definitions repeat their shape,
// not code. Nothing is left out of the other two measures.
//
// Usage: node bench/simplicity.js [--json]

import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { ROOT } from './process.js';

// Node brings its own copy of the parser acorn, which only a process started with this flag may load.
if (!process.execArgv.includes('--expose-internals')) {
  const { status } = spawnSync(process.execPath, ['--expose-internals', import.meta.filename, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(status ?? 1);
}
const acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn');

const SOURCE = 'plugin/server/src';
const MAX_COMPLEXITY = 10;
const MAX_LINES = 60;
const WINDOW = 50;

/** A node of the syntax tree or a token, as acorn gives them. @typedef {any} Node */
/** @typedef {{file: string, line: number, name: string, complexity: number, lines: number, excess: number}} Fn */
/** @typedef {{file: string, tokens: Node[], codeLines: Set<number>, functions: Fn[]}} Source */

const BRANCHES = new Set(['IfStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement', 'CatchClause', 'ConditionalExpression', 'LogicalExpression']);
const LITERALS = new Set(['string', 'num', 'bigint', 'regexp', 'template']);

/** @param {Node} node */
const isBranch = (node) => BRANCHES.has(node.type) || (node.type === 'SwitchCase' && node.test !== null) || (node.type === 'AssignmentExpression' && ['&&=', '||=', '??='].includes(node.operator));

/** The syntax nodes directly under one. @param {Node} node @returns {Node[]} */
const childrenOf = (node) => Object.values(node).flat().filter((/** @type {any} */ value) => typeof value?.type === 'string');

/** True for a value written out as data: a literal, a constant's property, or an array or object of these. @param {Node} node @returns {boolean} */
function isData(node) {
  switch (node?.type) {
    case 'Literal': return true;
    case 'TemplateLiteral': return node.expressions.length === 0;
    case 'UnaryExpression': return isData(node.argument);
    case 'MemberExpression': return !node.computed && /^[A-Z][A-Z\d_]*$/.test(node.object.name ?? '');
    case 'ArrayExpression': return node.elements.every(isData);
    case 'ObjectExpression': return node.properties.every((/** @type {Node} */ entry) => entry.type === 'Property' && !entry.computed && isData(entry.value));
    default: return false;
  }
}

/** What a reader calls a function: its own name, or that of the variable or property it is given to. @param {Node} node @param {Node} parent */
const nameOf = (node, parent) => node.id?.name ?? parent?.id?.name ?? parent?.key?.name ?? parent?.left?.property?.name ?? '(callback)';

/** @param {string} file  Relative to the root. @returns {Source} */
function readSource(file) {
  /** @type {Node[]} */
  const all = [];
  const tree = acorn.parse(readFileSync(path.join(ROOT, file), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true, onToken: all });
  /** @type {Set<number>} */
  const codeLines = new Set();
  for (const token of all) {
    // A template can span lines; those of its lines that are blank are not code either.
    const text = token.type.label === 'template' ? String(token.value).split('\n') : [];
    for (let line = token.loc.start.line; line <= token.loc.end.line; line++) if (text[line - token.loc.start.line]?.trim() !== '' || text.length === 1) codeLines.add(line);
  }

  /** @type {Fn[]} */
  const functions = [];
  /** @type {[number, number][]} */
  const leftOut = [];
  const visit = (/** @type {Node} */ node, /** @type {Node} */ parent, /** @type {Fn|null} */ owner) => {
    if (/Function/.test(node.type)) {
      owner = { file, line: node.loc.start.line, name: nameOf(node, parent), complexity: 1, lines: 0, excess: 0 };
      for (let line = node.loc.start.line; line <= node.loc.end.line; line++) if (codeLines.has(line)) owner.lines++;
      functions.push(owner);
    } else if (owner !== null && isBranch(node)) owner.complexity++;
    if (node.type === 'ImportDeclaration' || (/^Export/.test(node.type) && node.source)) leftOut.push([node.start, node.end]);
    else if (['ArrayExpression', 'ObjectExpression'].includes(node.type) ? isData(node) : node.type === 'Property' && !node.shorthand && isData(node.value)) leftOut.push([node.start, node.end]);
    // The name of a property says what the code does; any other name is one the author chose.
    if (node.type === 'MemberExpression' && !node.computed) properties.add(node.property.start);
    if (['Property', 'PropertyDefinition', 'MethodDefinition'].includes(node.type) && !node.computed) properties.add(node.key.start);
    for (const child of childrenOf(node)) visit(child, node, owner);
  };
  /** Where the names of properties start. @type {Set<number>} */
  const properties = new Set();
  visit(tree, null, null);
  for (const fn of functions) fn.excess = Math.max(0, fn.complexity - MAX_COMPLEXITY) + Math.max(0, fn.lines - MAX_LINES) / 10;

  const tokens = [];
  let end = 0;
  leftOut.sort((a, b) => a[0] - b[0]);
  for (const token of all) {
    while (leftOut.length > 0 && leftOut[0][0] <= token.start) end = Math.max(end, /** @type {[number, number]} */ (leftOut.shift())[1]);
    if (token.start < end) continue;
    const { label, keyword } = token.type;
    token.text = LITERALS.has(label) ? 'literal' : label === 'name' || label === 'privateId' ? (properties.has(token.start) ? `.${token.value}` : 'name') : keyword ?? `${label} ${token.value ?? ''}`;
    tokens.push(token);
  }
  return { file, tokens, codeLines, functions };
}

/**
 * Find the runs of WINDOW or more tokens that occur in two places that do not overlap.
 * @param {Source[]} sources
 */
function findDuplicates(sources) {
  /** Where each window starts, as numbers of a file and a token in it. @type {Map<string, [number, number][]>} */
  const places = new Map();
  const windows = sources.map(({ tokens }, file) => Array.from({ length: Math.max(0, tokens.length - WINDOW + 1) }, (_, at) => {
    const key = tokens.slice(at, at + WINDOW).map((token) => token.text).join(' ');
    const list = places.get(key);
    if (list === undefined) places.set(key, [[file, at]]);
    else list.push([file, at]);
    return key;
  }));
  const copiesOf = (/** @type {number} */ file, /** @type {number} */ at) => /** @type {[number, number][]} */ (places.get(windows[file][at])).filter(([other, start]) => other !== file || Math.abs(start - at) >= WINDOW);

  let tokens = 0;
  const pairs = [];
  for (let file = 0; file < sources.length; file++) {
    let coveredTo = 0;
    let pairedTo = 0;
    for (let at = 0; at < windows[file].length; at++) {
      const copies = copiesOf(file, at);
      if (copies.length === 0) continue;
      tokens += at + WINDOW - Math.max(at, coveredTo);
      coveredTo = at + WINDOW;
      // For the list: the next copy after this one, as far as the two stay alike.
      const next = copies.find(([other, start]) => other > file || (other === file && start > at));
      if (next === undefined || at < pairedTo) continue;
      const [here, there] = [sources[file].tokens.slice(at, next[0] === file ? next[1] : undefined), sources[next[0]].tokens.slice(next[1])];
      const different = here.findIndex((token, i) => token.text !== there[i]?.text);
      const length = different === -1 ? here.length : different;
      pairedTo = at + length;
      const place = (/** @type {number} */ number, /** @type {Node[]} */ run) => `${sources[number].file}:${run[0].loc.start.line}-${run[length - 1].loc.end.line}`;
      pairs.push({ length, here: place(file, here), there: place(next[0], there) });
    }
  }
  return { tokens, pairs: pairs.sort((a, b) => b.length - a.length) };
}

const sources = readdirSync(path.join(ROOT, SOURCE), { recursive: true }).map(String).filter((name) => name.endsWith('.js')).sort().map((name) => readSource(path.join(SOURCE, name)));
const functions = sources.flatMap((source) => source.functions);
const duplicates = findDuplicates(sources);
const complexity = functions.reduce((total, fn) => total + Math.max(0, fn.complexity - MAX_COMPLEXITY), 0);
const length = functions.reduce((total, fn) => total + Math.max(0, fn.lines - MAX_LINES), 0) / 10;
const duplication = duplicates.tokens / WINDOW;
const round = (/** @type {number} */ value) => Math.round(value * 100) / 100;
const result = { excess: round(complexity + length + duplication), complexity, length: round(length), duplication: round(duplication), functions: functions.length };

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
} else {
  process.stdout.write(`Excess ${result.excess} = complexity ${result.complexity} + length ${result.length} + duplication ${result.duplication}, in ${functions.length} functions of ${sources.length} files\n\n`);
  process.stdout.write('The functions with the most excess:\n excess complexity lines\n');
  for (const fn of functions.sort((a, b) => b.excess - a.excess).slice(0, 20)) {
    process.stdout.write(`${fn.excess.toFixed(1).padStart(7)} ${String(fn.complexity).padStart(10)} ${String(fn.lines).padStart(5)}  ${fn.file}:${fn.line} ${fn.name}\n`);
  }
  process.stdout.write('\nThe largest duplicates:\n tokens\n');
  for (const { length: size, here, there } of duplicates.pairs.slice(0, 15)) process.stdout.write(`${String(size).padStart(7)}  ${here} is like ${there}\n`);
}
