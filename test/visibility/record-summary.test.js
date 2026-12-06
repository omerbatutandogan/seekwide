// A stored sample is checked before it is used, and its figures come from it alone.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { visibilityRunProblem } from '../../plugin/server/src/visibility/record.js';
import { summarizeRun } from '../../plugin/server/src/visibility/summary.js';
import { finishedRecord, newRecord, storedAnswer } from '../helpers/openai.js';

const PROMPTS = Array.from({ length: 12 }, (_, i) => (i === 0 ? 'acme reviews' : `best widget shop number ${i}`));

test('a record this version writes passes; one with any field out of shape does not', () => {
  const good = finishedRecord(() => ({}));
  assert.equal(visibilityRunProblem(good), null);
  assert.equal(visibilityRunProblem(newRecord()), null);
  /** @type {[string, (r: any) => void][]} */
  const broken = [
    ['fields', (r) => { r.extra = 1; }],
    ['provider', (r) => { r.provider = 'perplexity'; }],
    ['country', (r) => { r.country = 'usa'; }],
    ['site_url', (r) => { r.site_url = 'javascript:alert(1)'; }],
    ['samples', (r) => { r.samples = 3; }],
    ['answers_planned', (r) => { r.answers_planned = 11; }],
    ['status', (r) => { r.answers.pop(); r.spent_usd = Math.round((r.spent_usd - 0.035) * 10000) / 10000; }],
    ['spent_usd', (r) => { r.spent_usd += 1; }],
    ['answers[0].citations', (r) => { r.answers[0].citations = ['data:text/html,x']; }],
    ['answers[0].mentioned', (r) => { r.answers[0].mentioned = null; }],
    ['answers[0].failure', (r) => { r.answers[0].status = 'failed'; }],
    ['answers[1].sample', (r) => { r.answers[1].prompt_index = r.answers[0].prompt_index; r.answers[1].sample = r.answers[0].sample; }],
    ['answers[0].raw', (r) => { r.answers[0].raw = { text: 'kept although keep_answers is off' }; }],
    ['prompts', (r) => { r.prompts = ['bad\u0007bell']; }],
  ];
  for (const [field, breakIt] of broken) {
    const copy = structuredClone(good);
    breakIt(copy);
    assert.equal(visibilityRunProblem(copy), field, field);
  }
  for (const value of [null, [], 'x', 42]) assert.equal(visibilityRunProblem(value), 'fields');
});

test('the rates leave out failed answers, and the mention rate counts only prompts that do not name the brand', () => {
  const record = finishedRecord((index, sample) => {
    if (index === 1 && sample === 1) return { status: 'failed', failure: { kind: 'server_error', status: 500, code: null }, model: null, searched: false, searches: 0, mentioned: null, cited_site: null, usage: null, cost_usd: 0 };
    return {
      branded: index === 0,
      mentioned: index === 0 || index % 3 === 0,
      searched: index !== 2,
      cited_site: index === 0 || index === 4,
      citations: index === 4 ? ['https://acme.com/a', 'https://zed.io/'] : index === 0 ? ['https://shop.acme.com/'] : ['https://zed.io/'],
    };
  }, { prompts: PROMPTS });
  const s = summarizeRun(record);
  assert.equal(s.answers_ok, 59);
  assert.equal(s.answers_failed, 1);
  assert.deepEqual([s.searched.x, s.searched.n, s.searched.shown], [54, 59, true]);
  // Unbranded prompts 1–11, 54 answers; mentioned: prompts 3, 6, 9 (15 answers).
  assert.deepEqual([s.mentioned.x, s.mentioned.n, s.mentioned.shown], [15, 54, true]);
  assert.deepEqual([s.cited.x, s.cited.n], [10, 59]);
  assert.deepEqual(s.prompts[0], { prompt: 'acme reviews', branded: true, n: 5, searched: 5, mentioned: 5, cited: 5 });
  assert.equal(s.prompts[1].n, 4);
  assert.deepEqual(s.site_pages, [{ url: 'https://acme.com/a', count: 5 }, { url: 'https://shop.acme.com/', count: 5 }]);
  assert.deepEqual(s.top_cited[0], { url: 'https://zed.io/', count: 54 });
});

test('below 50 answers no rate is shown at the provider level', () => {
  const s = summarizeRun(finishedRecord(() => ({ cited_site: true, citations: ['https://acme.com/pricing'] })));
  assert.equal(s.cited.n, 10);
  assert.equal(s.cited.shown, false);
  assert.equal(s.searched.shown, false);
});

test('an answer whose cost is not known is counted', () => {
  const record = finishedRecord((index, sample) => (sample === 1 && index === 0 ? { status: 'failed', failure: { kind: 'timeout', status: 0, code: 'timeout' }, model: null, searched: false, searches: 0, mentioned: null, cited_site: null, usage: null, cost_usd: null } : {}));
  assert.equal(visibilityRunProblem(record), null);
  assert.equal(summarizeRun(record).unknown_cost, 1);
  assert.equal(storedAnswer().cost_usd, 0.035);
});
