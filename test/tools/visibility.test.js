// ai_visibility_run: a dry run sends nothing; a real run needs the dry run's
// prompt set and a key, runs as a job and saves what it got; report_render
// shows it. The request to OpenAI is a fake.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';

import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { VISIBILITY_NOTE } from '../../plugin/server/src/tools/visibility.js';
import { visibilityRunProblem } from '../../plugin/server/src/visibility/record.js';
import { failedAnswer, okAnswer } from '../helpers/openai.js';
import { makeRun } from '../helpers/run-factory.js';
import { makeDeps, toolNamed } from './fakes.js';

const QUERIES = Array.from({ length: 10 }, (_, i) => (i === 0 ? 'acme widgets review' : `best widget shop ${i}`));
const PROFILE = { schema_version: 1, site_url: 'https://www.acme.com/', brand: { name: 'Acme' }, markets: [{ country: 'de', languages: ['de'] }], target_queries: QUERIES };

/** @type {string} */
let root;
/** @type {string} */
let project;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-visibility-tool-'));
  project = path.join(root, 'project');
  await mkdir(project);
});
after(() => rm(root, { recursive: true, force: true }));

/** @param {Parameters<typeof makeDeps>[0]} [seed] */
function setup(seed = {}) {
  const fake = makeDeps({ projectDir: project, profile: PROFILE, openAiKey: 'set', askOpenAi: async () => okAnswer({ text: 'Acme is one option.', citations: ['https://acme.com/widgets'] }), ...seed });
  const tools = createTools(fake.deps);
  return { fake, tool: toolNamed(tools, 'ai_visibility_run'), report: toolNamed(tools, 'report_render') };
}

/** @param {Promise<unknown>} promise @param {RegExp} message */
const refused = (promise, message) => assert.rejects(promise, (error) => error instanceof ToolError && message.test(error.message));

describe('ai_visibility_run, dry run', () => {
  it('sends nothing, saves the prompt set and gives the estimate, the worst case, the price date and the cap', async () => {
    const { fake, tool } = setup();
    const result = /** @type {any} */ (await tool.handler({}));
    assert.equal(fake.calls.askOpenAi, undefined);
    assert.equal(result.dry_run, true);
    assert.match(result.prompt_set_id, /^[0-9a-f]{16}$/);
    assert.equal(result.answers, 50);
    assert.equal(result.samples, 5);
    assert.equal(result.country, 'DE');
    assert.deepEqual(result.prompts.slice(0, 2), [{ prompt: 'acme widgets review', branded: true }, { prompt: 'best widget shop 1', branded: false }]);
    assert.deepEqual([result.estimate.total, result.estimate.worst_total], [2.9, 7.5]);
    assert.equal(result.prices.last_verified, '2026-12-06');
    assert.equal(result.cap_usd, 10);
    assert.equal(result.key, 'set');
    assert.equal(result.keep_answers, true);
    assert.equal(result._note, VISIBILITY_NOTE);
    assert.match(result.notes[0], /Only the prompts/);
    assert.match(result.notes[1], /Only 9 prompts do not name the brand, giving 45 answers/, 'the mention rate needs 50 answers to unbranded prompts');
    assert.match(result.notes[2], /worst case is an assumption/);
    assert.equal(result.notes.length, 3);
    const saved = JSON.parse(await readFile(path.join(project, result.saved_to), 'utf8'));
    assert.deepEqual(saved.prompts, QUERIES);
  });

  it('takes the user\'s edited prompts, and says what falls short', async () => {
    const { tool } = setup({ openAiKey: 'missing', profile: { ...PROFILE, markets: undefined }, env: { SEEKWIDE_AI_KEEP_ANSWERS: 'false' } });
    const result = /** @type {any} */ (await tool.handler({ prompts: ['which widget shop ships fastest', 'acme or zed'], max_cost_usd: 0.5, project_dir: project }));
    assert.equal(result.answers, 10);
    assert.equal(result.country, null);
    assert.equal(result.keep_answers, false);
    assert.equal(result.key, 'missing');
    const notes = result.notes.join(' ');
    assert.match(notes, /fewer than 50: no provider-level figure/);
    assert.match(notes, /assumes the United States/);
    assert.match(notes, /worst case is above the cap/);
    assert.match(notes, /plugin settings; never ask for the key in chat/);
  });

  it('refuses without a profile, a site, a brand or prompts, and names the bad prompt', async () => {
    await refused(setup({ profile: null }).tool.handler({}), /no profile/);
    await refused(setup({ profile: { ...PROFILE, site_url: 'ftp://acme.com' } }).tool.handler({}), /site_url/);
    await refused(setup({ profile: { ...PROFILE, target_queries: [] } }).tool.handler({}), /no target_queries/);
    await refused(setup().tool.handler({ prompts: ['ok prompt', 'OK PROMPT'] }), /Prompt 2 repeats/);
    await refused(setup().tool.handler({ prompt_set_id: '0123456789abcdef' }), /prompt_set_id is for a real run/);
    await refused(setup().tool.handler({ wait_seconds: 3 }), /go with job_id/);
  });
});

describe('ai_visibility_run, real run', () => {
  it('needs the dry run\'s prompt set and a usable key, and sends nothing otherwise', async () => {
    const { fake, tool } = setup({ openAiKey: 'unusable' });
    const { prompt_set_id: id } = /** @type {any} */ (await tool.handler({}));
    await refused(tool.handler({ dry_run: false }), /needs prompt_set_id from a dry run/);
    await refused(tool.handler({ dry_run: false, prompt_set_id: id }), /cannot be used.*Nothing was sent/);
    await refused(setup().tool.handler({ dry_run: false, prompt_set_id: 'ffffffffffffffff' }), /No prompt set/);
    await refused(setup().tool.handler({ dry_run: false, prompt_set_id: id, prompts: ['x y z'] }), /takes the prompts of prompt_set_id only/);
    assert.equal(fake.calls.askOpenAi, undefined);
  });

  it('runs as a job, saves every answer and ends with the summary; report_render shows the sample', async () => {
    const { fake, tool, report } = setup({ runs: [makeRun({ run_id: 'r1', start_url: 'https://acme.com/', modules_requested: ['seo', 'ai'] })] });
    const { prompt_set_id: id } = /** @type {any} */ (await tool.handler({}));
    const started = /** @type {any} */ (await tool.handler({ dry_run: false, prompt_set_id: id }));
    assert.equal(started.status, 'running');
    assert.equal(started.job_id, '20261111-140322-openai');
    const done = /** @type {any} */ (await tool.handler({ job_id: started.job_id, wait_seconds: 5 }));
    assert.equal(done.status, 'done');
    assert.equal(done.answers_done, 50);
    assert.equal(done.spent_usd, 1.75);
    assert.equal(done.summary.cited.x, 50);
    assert.equal(done.summary.mentioned.n, 45, 'answers to the prompt that names the brand do not count');
    assert.equal(fake.calls.askOpenAi.length, 50);
    const body = /** @type {any} */ (fake.calls.askOpenAi[0][0]);
    assert.deepEqual(body.tools, [{ type: 'web_search', user_location: { type: 'approximate', country: 'DE' } }]);
    assert.ok(fake.calls.askOpenAi.every((call) => /** @type {any} */ (call[1]).signal instanceof AbortSignal));
    const stored = JSON.parse(await readFile(path.join(project, done.saved_to), 'utf8'));
    assert.equal(visibilityRunProblem(stored), null);
    assert.equal(stored.status, 'complete');
    assert.equal(stored.seed, 12345);
    assert.ok(stored.answers.every((/** @type {any} */ a) => a.raw !== null));

    const rendered = /** @type {any} */ (await report.handler({ formats: ['markdown'] }));
    assert.equal(rendered.ai_answers, started.run_id);
    assert.equal(/** @type {any} */ (fake.calls.renderMarkdown[0][1]).aiAnswers.run_id, started.run_id);
    const without = /** @type {any} */ (await report.handler({ formats: ['markdown'], ai_answers: false }));
    assert.equal(without.ai_answers, null);
    assert.equal(/** @type {any} */ (fake.calls.renderMarkdown[1][1]).aiAnswers, undefined);
  });

  it('runs with the cap and keep_answers of its dry run, and refuses other values', async () => {
    const { tool } = setup();
    const { prompt_set_id: id } = /** @type {any} */ (await tool.handler({ max_cost_usd: 2, keep_answers: false }));
    await refused(tool.handler({ dry_run: false, prompt_set_id: id, max_cost_usd: 10 }), /differs from the cap of the dry run/);
    await refused(tool.handler({ dry_run: false, prompt_set_id: id, keep_answers: true }), /keep_answers differs from the dry run/);
    const started = /** @type {any} */ (await tool.handler({ dry_run: false, prompt_set_id: id }));
    assert.equal(started.cap_usd, 2);
    const done = /** @type {any} */ (await tool.handler({ job_id: started.job_id, wait_seconds: 5 }));
    const stored = JSON.parse(await readFile(path.join(project, done.saved_to), 'utf8'));
    assert.deepEqual([stored.cap_usd, stored.keep_answers], [2, false]);
    assert.ok(stored.answers.every((/** @type {any} */ a) => a.raw === null));
  });

  it('refuses a real run of a prompt set no dry run of this server showed, such as one that came with a repository', async () => {
    const { tool, fake } = setup();
    const saved = await fake.deps.savePromptSet(project, { prompts: QUERIES, source: 'profile', created_at: '2026-12-06T10:00:00.000Z' });
    await refused(tool.handler({ dry_run: false, prompt_set_id: saved.set.id }), /No dry run of this prompt set/);
    assert.equal(fake.calls.askOpenAi, undefined);
  });

  it('says when too few prompts leave the brand out for a mention rate', async () => {
    const { tool } = setup();
    const prompts = Array.from({ length: 10 }, (_, i) => (i < 2 ? `widgets ${i}` : `acme widgets ${i}`));
    const result = /** @type {any} */ (await tool.handler({ prompts }));
    assert.ok(result.notes.some((/** @type {string} */ note) => /Only 2 prompts do not name the brand, giving 10 answers/.test(note)));
  });

  it('shows the sample only in a report of an audit with the ai module', async () => {
    const { tool, report } = setup({ runs: [makeRun({ run_id: 'r1', start_url: 'https://acme.com/' })] });
    const { prompt_set_id: id } = /** @type {any} */ (await tool.handler({}));
    const started = /** @type {any} */ (await tool.handler({ dry_run: false, prompt_set_id: id }));
    await tool.handler({ job_id: started.job_id, wait_seconds: 5 });
    const rendered = /** @type {any} */ (await report.handler({ formats: ['markdown'] }));
    assert.equal(rendered.ai_answers, null);
  });

  it('keeps metrics only when the setting says so, and stops with the reason when OpenAI refuses', async () => {
    const { tool } = setup({ env: { SEEKWIDE_AI_KEEP_ANSWERS: 'false' }, askOpenAi: async () => failedAnswer('quota', 429) });
    const { prompt_set_id: id } = /** @type {any} */ (await tool.handler({}));
    const started = /** @type {any} */ (await tool.handler({ dry_run: false, prompt_set_id: id }));
    const done = /** @type {any} */ (await tool.handler({ job_id: started.job_id, wait_seconds: 5 }));
    assert.equal(done.status, 'stopped');
    assert.equal(done.stop_reason, 'quota');
    assert.match(done.notes.join(' '), /billing or a spending limit/);
    const stored = JSON.parse(await readFile(path.join(project, done.saved_to), 'utf8'));
    assert.equal(stored.keep_answers, false);
    assert.ok(stored.answers.length <= 3);
  });

  it('runs one sample at a time, and a cancelled one keeps its answers', async () => {
    /** @type {(() => void)[]} */
    const waiting = [];
    const { tool } = setup({ askOpenAi: () => new Promise((resolve) => { waiting.push(() => resolve(okAnswer())); }) });
    const { prompt_set_id: id } = /** @type {any} */ (await tool.handler({}));
    const started = /** @type {any} */ (await tool.handler({ dry_run: false, prompt_set_id: id }));
    await refused(tool.handler({ dry_run: false, prompt_set_id: id }), /already running/);
    const running = /** @type {any} */ (await tool.handler({ job_id: started.job_id }));
    assert.equal(running.status, 'running');
    assert.equal(running.summary, undefined);
    const cancelling = tool.handler({ job_id: started.job_id, cancel: true, wait_seconds: 5 });
    for (const release of waiting.splice(0)) release();
    const cancelled = /** @type {any} */ (await cancelling);
    assert.equal(cancelled.status, 'stopped');
    assert.equal(cancelled.stop_reason, 'cancelled');
    assert.equal(cancelled.answers_done, 1, 'the first request goes alone, and nothing is sent after the cancel');
    await refused(tool.handler({ job_id: 'nope' }), /No AI answer sample with this job_id/);
  });

  it('starts one sample when two real runs are asked for at once', async () => {
    /** @type {(() => void)[]} */
    const waiting = [];
    const { tool, fake } = setup({ askOpenAi: () => new Promise((resolve) => { waiting.push(() => resolve(okAnswer())); }) });
    const { prompt_set_id: id } = /** @type {any} */ (await tool.handler({}));
    const results = await Promise.allSettled([tool.handler({ dry_run: false, prompt_set_id: id }), tool.handler({ dry_run: false, prompt_set_id: id })]);
    assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
    const rejected = /** @type {PromiseRejectedResult} */ (results.find((result) => result.status === 'rejected'));
    assert.ok(rejected.reason instanceof ToolError && /being started|already running/.test(rejected.reason.message));
    const started = /** @type {any} */ (/** @type {PromiseFulfilledResult<unknown>} */ (results.find((result) => result.status === 'fulfilled')).value);
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(/** @type {any[]} */ (fake.calls.askOpenAi).length <= 3, 'only the one job sends');
    const cancelling = tool.handler({ job_id: started.job_id, cancel: true, wait_seconds: 5 });
    for (const release of waiting.splice(0)) release();
    assert.equal(/** @type {any} */ (await cancelling).status, 'stopped');
  });
});
