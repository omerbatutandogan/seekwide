// The Wilson interval of a rate, and the cost of answers.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ANSWER_LIMITS, ASSUMPTIONS, OPENAI_PRICES, answerCost, estimateRun, worstAnswerCost } from '../../plugin/server/src/visibility/prices.js';
import { wilson } from '../../plugin/server/src/visibility/stats.js';

const round = (/** @type {number} */ value) => Math.round(value * 1000) / 10;

test('wilson gives the design note\'s examples', () => {
  assert.deepEqual([round(wilson(30, 100).low), round(wilson(30, 100).high)], [21.9, 39.6]);
  assert.deepEqual([round(wilson(2, 5).low), round(wilson(2, 5).high)], [11.8, 76.9]);
  assert.deepEqual([round(wilson(0, 100).low), round(wilson(0, 100).high)], [0, 3.7]);
  assert.deepEqual([wilson(5, 5).high, wilson(5, 5).p], [1, 1]);
});

test('wilson stays inside 0 to 1 around p, and refuses counts that are not counts', () => {
  for (let n = 1; n <= 60; n += 7) {
    for (let x = 0; x <= n; x += 1) {
      const r = wilson(x, n);
      assert.ok(r.low >= 0 && r.low <= r.p && r.p <= r.high && r.high <= 1, `${x} of ${n}`);
    }
  }
  assert.deepEqual(wilson(0, 0), { x: 0, n: 0, p: 0, low: 0, high: 1 });
  for (const [x, n] of [[3, 2], [-1, 2], [1.5, 3], [1, Number.NaN]]) assert.throws(() => wilson(x, n), TypeError);
});

test('the price table carries the date it was read and the model the requests name', () => {
  assert.equal(OPENAI_PRICES.last_verified, '2026-12-06');
  assert.deepEqual([OPENAI_PRICES.model, OPENAI_PRICES.input_per_mtok, OPENAI_PRICES.output_per_mtok, OPENAI_PRICES.search_per_call], ['gpt-6.2-sol', 2, 10, 0.01]);
  assert.equal(ASSUMPTIONS.worst.searches, ANSWER_LIMITS.maxToolCalls);
  assert.equal(ASSUMPTIONS.worst.output_tokens, ANSWER_LIMITS.maxOutputTokens);
});

test('an answer costs its tokens at the model rates plus a cent per search call; no usage is no known cost', () => {
  assert.equal(answerCost({ input_tokens: 15_000, output_tokens: 800 }, 2), 0.058);
  assert.equal(answerCost({ input_tokens: 0, output_tokens: 0 }, 0), 0);
  for (const usage of [null, undefined, {}, { input_tokens: -1, output_tokens: 3 }, { input_tokens: 1.5, output_tokens: 3 }, { input_tokens: '10', output_tokens: 3 }]) {
    assert.equal(answerCost(usage, 1), null, JSON.stringify(usage));
  }
});

test('the estimate multiplies a typical and a worst answer by the number of answers', () => {
  const estimate = estimateRun(100);
  assert.equal(estimate.per_answer, 0.058);
  assert.equal(estimate.worst_per_answer, worstAnswerCost());
  assert.equal(estimate.worst_per_answer, 0.15);
  assert.equal(estimate.total, 5.8);
  assert.equal(estimate.worst_total, 15);
});
