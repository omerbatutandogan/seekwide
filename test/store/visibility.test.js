// AI answer samples on disk: prompt sets by their content, runs by their date,
// read back only when they still have the form this version writes.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';

import { latestVisibilityRun, loadPromptSet, newVisibilityRunId, savePromptSet, saveVisibilityRun } from '../../plugin/server/src/store/visibility.js';
import { promptSetId } from '../../plugin/server/src/visibility/prompts.js';
import { finishedRecord } from '../helpers/openai.js';

/** @type {string} */
let root;
/** @type {string} */
let project;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-visibility-store-'));
  project = path.join(root, 'project');
  await mkdir(project);
});
after(() => rm(root, { recursive: true, force: true }));

const runsDir = () => path.join(project, '.seekwide', 'ai-visibility', 'runs');

describe('prompt sets', () => {
  it('are saved under their content id and read back', async () => {
    const prompts = ['best widget shop', 'acme reviews'];
    const saved = await savePromptSet(project, { prompts, source: 'profile', created_at: '2026-12-06T10:00:00.000Z' });
    assert.equal(saved.set.id, promptSetId(prompts));
    assert.equal(saved.relative, path.join('.seekwide', 'ai-visibility', 'prompt-sets', `${saved.set.id}.json`));
    assert.deepEqual(await loadPromptSet(project, saved.set.id), saved.set);
    assert.equal(await loadPromptSet(project, '0000000000000000'), null);
    assert.equal(await loadPromptSet(project, '../../etc/passwd'), null, 'an id that is not 16 hex digits names no file');
    assert.equal(await readFile(path.join(project, '.seekwide', '.gitignore'), 'utf8'), '*\n');
  });

  it('are refused when they break the rules a dry run applies, even with a matching id', async () => {
    const dir = path.join(project, '.seekwide', 'ai-visibility', 'prompt-sets');
    await savePromptSet(project, { prompts: ['best widget shop'], source: 'arguments', created_at: '2026-12-06T10:00:00.000Z' });
    for (const prompts of [['ab'], ['best widget shop', 'Best Widget Shop'], ['best\u202ewidget shop'], ['best  widget shop']]) {
      const id = promptSetId(prompts);
      await writeFile(path.join(dir, `${id}.json`), JSON.stringify({ schema_version: 1, id, prompts, source: 'arguments', created_at: '2026-12-06T10:00:00.000Z' }));
      await assert.rejects(loadPromptSet(project, id), (error) => /** @type {any} */ (error).code === 'IMPORT_CORRUPT', JSON.stringify(prompts));
    }
  });

  it('are refused when edited, so a real run never sends prompts other than the dry run showed', async () => {
    const { set } = await savePromptSet(project, { prompts: ['best widget shop'], source: 'arguments', created_at: '2026-12-06T10:00:00.000Z' });
    const file = path.join(project, '.seekwide', 'ai-visibility', 'prompt-sets', `${set.id}.json`);
    await writeFile(file, JSON.stringify({ ...set, prompts: ['something else entirely'] }));
    await assert.rejects(loadPromptSet(project, set.id), (error) => /** @type {any} */ (error).code === 'IMPORT_CORRUPT');
  });
});

describe('runs', () => {
  it('get ids from the clock, one more for the same second', async () => {
    const date = new Date('2026-12-06T10:00:00.000Z');
    const first = await newVisibilityRunId(project, date);
    assert.equal(first, '20261206-100000-openai');
    await saveVisibilityRun(project, finishedRecord(() => ({}), { run_id: first }));
    assert.equal(await newVisibilityRunId(project, date), '20261206-100000-openai-2');
  });

  it('of the same second are ordered by their counter, so the last one saved is the newest', async () => {
    for (const run_id of ['20261206-100000-openai', '20261206-100000-openai-2', '20261206-100000-openai-10', '20261205-235959-openai-3']) {
      await saveVisibilityRun(project, finishedRecord(() => ({}), { run_id }));
    }
    assert.equal((await latestVisibilityRun(project, 'https://acme.com/')).record?.run_id, '20261206-100000-openai-10');
  });

  it('are saved only in a form they can be read back in, and the newest of the site is found', async () => {
    const older = finishedRecord(() => ({}), { run_id: '20261201-090000-openai' });
    const newer = finishedRecord(() => ({ cited_site: true }), { run_id: '20261205-090000-openai' });
    const other = finishedRecord(() => ({}), { run_id: '20261206-090000-openai', site_url: 'https://other.example.org/' });
    for (const record of [older, newer, other]) await saveVisibilityRun(project, record);
    const found = await latestVisibilityRun(project, 'https://www.acme.com/start');
    assert.equal(found.record?.run_id, newer.run_id);
    assert.equal(found.unreadable, 0);
    assert.equal((await latestVisibilityRun(project, 'https://nothing.example.net/')).record, null);
    await assert.rejects(saveVisibilityRun(project, { ...older, provider: /** @type {any} */ ('gemini') }), (error) => /** @type {any} */ (error).code === 'IMPORT_INVALID');
  });

  it('skip a damaged, edited or renamed file and count it', async () => {
    const good = finishedRecord(() => ({}), { run_id: '20261201-090000-openai' });
    await saveVisibilityRun(project, good);
    await writeFile(path.join(runsDir(), '20261203-090000-openai.json'), '{not json');
    await writeFile(path.join(runsDir(), '20261204-090000-openai.json'), JSON.stringify({ ...good, run_id: '20261204-090000-openai', spent_usd: 999 }));
    await writeFile(path.join(runsDir(), '20261205-090000-openai.json'), JSON.stringify(good));
    await writeFile(path.join(runsDir(), 'notes.json'), JSON.stringify(good));
    const found = await latestVisibilityRun(project, 'https://acme.com/');
    assert.equal(found.record?.run_id, good.run_id);
    assert.equal(found.unreadable, 3);
  });

  it('never follow a link a repository brought along', async () => {
    await mkdir(path.join(root, 'elsewhere'));
    await mkdir(path.join(project, '.seekwide'));
    await symlink(path.join(root, 'elsewhere'), path.join(project, '.seekwide', 'ai-visibility'));
    await assert.rejects(savePromptSet(project, { prompts: ['best widget shop'], source: 'profile', created_at: '2026-12-06T10:00:00.000Z' }), (error) => /** @type {any} */ (error).code === 'UNSAFE_STORE');
    await assert.rejects(latestVisibilityRun(project, 'https://acme.com/'), (error) => /** @type {any} */ (error).code === 'UNSAFE_STORE');
    assert.deepEqual(await readdir(path.join(root, 'elsewhere')), []);
  });

  it('find nothing in a project without samples', async () => {
    assert.deepEqual(await latestVisibilityRun(project, 'https://acme.com/'), { record: null, unreadable: 0 });
  });
});
