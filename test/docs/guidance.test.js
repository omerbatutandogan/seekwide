// The guided flow's references and skills say what the server accepts: the import sources, the profile's guidance fields
// and the tools a skill may call.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { GOALS, GUIDANCE_LEVELS, PLATFORMS, RELATIONSHIPS } from '../../plugin/server/src/store/profile-validate.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { makeDeps } from '../tools/fakes.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (/** @type {string} */ file) => readFileSync(path.join(ROOT, file), 'utf8');
const tools = createTools(makeDeps().deps);
const AUDIT_SKILLS = ['basic', 'all', 'seo', 'links', 'security', 'media', 'smo', 'aso', 'ai', 'cro', 'sxo'];

test('imports.md has one section for every source search_data_import accepts, and no other', () => {
  const tool = tools.find((t) => t.name === 'search_data_import');
  const accepted = /** @type {any} */ (tool?.inputSchema).properties.source.enum;
  const listed = [...read('plugin/references/imports.md').matchAll(/^- \*\*Source\*\*: `([a-z_]+)`$/gm)].map((match) => match[1]);
  assert.ok(accepted.length >= 10);
  assert.deepEqual([...listed].sort(), [...accepted].sort());
});

test('guidance.md names every value of the four guidance fields the profile accepts', () => {
  const text = read('plugin/references/guidance.md');
  const row = (/** @type {string} */ field) => text.split('\n').find((line) => line.startsWith(`| \`${field}\` |`)) ?? '';
  for (const [field, values] of /** @type {[string, readonly string[]][]} */ ([
    ['relationship', RELATIONSHIPS], ['goals', GOALS], ['platform', PLATFORMS], ['guidance', GUIDANCE_LEVELS],
  ])) {
    const named = [...row(field).split('|')[2].matchAll(/`([a-z_]+)`/g)].map((match) => match[1]);
    assert.deepEqual(named, [...values], field);
  }
  for (const goal of GOALS) assert.match(text, new RegExp(`^\\| \`${goal}\` \\| `, 'm'), `${goal} has a row in the goal table`);
});

test('every audit skill ends with next steps from guidance.md, and setup and start point to the references', () => {
  for (const skill of AUDIT_SKILLS) {
    assert.match(read(`plugin/skills/${skill}/SKILL.md`), /- \*\*Next steps\*\*: follow `\$\{CLAUDE_PLUGIN_ROOT\}\/references\/guidance\.md`/, skill);
  }
  for (const skill of ['setup', 'start']) {
    const text = read(`plugin/skills/${skill}/SKILL.md`);
    assert.match(text, /\$\{CLAUDE_PLUGIN_ROOT\}\/references\/guidance\.md/, skill);
    assert.match(text, /\$\{CLAUDE_PLUGIN_ROOT\}\/references\/imports\.md/, skill);
  }
});

test('every Seekwide tool a skill lists in allowed-tools exists', () => {
  const names = new Set(tools.map((t) => `mcp__plugin_seekwide_seekwide__${t.name}`));
  for (const skill of readdirSync(path.join(ROOT, 'plugin', 'skills'))) {
    const line = read(`plugin/skills/${skill}/SKILL.md`).split('\n').find((l) => l.startsWith('allowed-tools:')) ?? '';
    const listed = line.slice('allowed-tools:'.length).split(',').map((name) => name.trim()).filter((name) => name.startsWith('mcp__plugin_seekwide'));
    assert.ok(listed.length > 0, skill);
    for (const name of listed) assert.ok(names.has(name), `${skill}: ${name}`);
  }
});

test('the files and references a skill names exist in the plugin', () => {
  for (const skill of readdirSync(path.join(ROOT, 'plugin', 'skills'))) {
    const text = read(`plugin/skills/${skill}/SKILL.md`);
    for (const [, file] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/((?:references|skills)\/[A-Za-z0-9_./-]+\.md)/g)) {
      assert.doesNotThrow(() => read(`plugin/${file}`), `${skill}: ${file}`);
    }
  }
});

test('every skill that can change the work plan or explain a check follows guidance.md, which says status is the user\'s word', () => {
  const guidance = read('plugin/references/guidance.md');
  assert.match(guidance, /Status is the user's word/);
  assert.match(guidance, /Call an item fixed only when `measured` is `closed`/);
  for (const skill of readdirSync(path.join(ROOT, 'plugin', 'skills'))) {
    const text = read(`plugin/skills/${skill}/SKILL.md`);
    const line = text.split('\n').find((l) => l.startsWith('allowed-tools:')) ?? '';
    if (/__plan_update\b|__check_info\b/.test(line)) assert.match(text, /\$\{CLAUDE_PLUGIN_ROOT\}\/references\/guidance\.md/, skill);
  }
  for (const skill of ['start', 'plan', 'explain', 'fix']) assert.match(read(`plugin/skills/${skill}/SKILL.md`), /plan_get/, skill);
});

test('the findings_query orders the guidance names exist', async () => {
  const { FINDING_ORDERS } = await import('../../plugin/server/src/tools/runs.js');
  const text = read('plugin/references/guidance.md');
  for (const order of ['priority', 'quick_wins']) {
    assert.ok(FINDING_ORDERS.includes(order));
    assert.match(text, new RegExp(`order: "${order}"`));
  }
});

test('the guidance and the plan skill ask for the progress section by the argument report_render accepts', () => {
  const tool = tools.find((t) => t.name === 'report_render');
  assert.equal(/** @type {any} */ (tool?.inputSchema).properties.progress.type, 'boolean');
  for (const file of ['plugin/references/guidance.md', 'plugin/skills/plan/SKILL.md', 'plugin/skills/start/SKILL.md']) assert.match(read(file), /`progress: true`/, file);
  const plan = read('plugin/skills/plan/SKILL.md');
  assert.match(plan, /allowed-tools:.*__report_render/);
  assert.match(read('plugin/references/guidance.md'), /^## Walking through a fix$/m);
});

test('every playbook is for a goal the profile accepts, names only checks that exist and says what it does not measure', async () => {
  const { allChecks } = await import('../../plugin/server/src/checks/registry.js');
  const ids = new Set(allChecks().map((check) => check.id));
  const text = read('plugin/references/playbooks.md');
  const sections = text.split(/^## /m).slice(1);
  assert.equal(sections.length, 4);
  for (const section of sections) {
    const goal = section.split('\n')[0].match(/\(`([a-z_]+)`\)$/)?.[1];
    assert.ok(goal && GOALS.includes(/** @type {any} */ (goal)), section.split('\n')[0]);
    assert.match(section, /^\*\*Not measured, suggestions only\*\*: /m, goal);
    const named = [...section.matchAll(/`((?:seo|links|ai|cro|sxo|smo|media|security|aso)\.[a-z_.]+)`/g)].map((match) => match[1]);
    assert.ok(named.length >= 5, goal);
    for (const id of named) assert.ok(ids.has(id), `${goal}: ${id}`);
  }
  assert.match(read('plugin/references/guidance.md'), /\$\{CLAUDE_PLUGIN_ROOT\}\/references\/playbooks\.md/);
  assert.match(read('plugin/skills/start/SKILL.md'), /\$\{CLAUDE_PLUGIN_ROOT\}\/references\/playbooks\.md/);
  const runsCompare = tools.find((t) => t.name === 'runs_compare');
  assert.equal(/** @type {any} */ (runsCompare?.inputSchema).properties.pages.type, 'boolean');
  assert.match(text, /`runs_compare` with `pages: true`/);
});
