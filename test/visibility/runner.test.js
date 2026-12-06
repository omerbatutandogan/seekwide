// The run: every planned answer within the cap, the stops, the retries, and
// what is kept. The request is a fake; nothing is sent.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { brandMatcher, siteMatcher } from '../../plugin/server/src/visibility/match.js';
import { OPENAI_PRICES } from '../../plugin/server/src/visibility/prices.js';
import { samplePlan } from '../../plugin/server/src/visibility/prompts.js';
import { visibilityRunProblem } from '../../plugin/server/src/visibility/record.js';
import { runSample } from '../../plugin/server/src/visibility/runner.js';
import { NOW, failedAnswer, newRecord, okAnswer, openAiResponse } from '../helpers/openai.js';

/**
 * @param {(body: any, call: number) => any} answer
 * @param {Partial<ReturnType<typeof newRecord>>} [overrides]
 * @param {{signal?: AbortSignal}} [extra]
 */
async function run(answer, overrides = {}, extra = {}) {
  const record = newRecord(overrides);
  /** @type {any[]} */
  const bodies = [];
  /** @type {number[]} */
  const sleeps = [];
  let saves = 0;
  const matchBrand = brandMatcher(record.brand_names);
  await runSample({
    record, plan: samplePlan(record.prompts.length, 5, record.seed), prices: OPENAI_PRICES,
    ask: async (body) => {
      bodies.push(body);
      return answer(body, bodies.length);
    },
    matchBrand, matchSite: siteMatcher(record.site_url), branded: record.prompts.map((prompt) => matchBrand(prompt).matched),
    save: async (saved) => {
      saves += 1;
      assert.equal(visibilityRunProblem(saved), null, 'every saved state is one the store accepts');
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => NOW,
    ...extra,
  });
  return { record, bodies, sleeps, saves };
}

test('a complete run asks every planned answer, matches it, prices it and saves after each', async () => {
  const { record, bodies, saves } = await run((body) => okAnswer({ text: body.input.includes('pricing') ? 'Acme costs less.' : 'Try Acme or Zed.', citations: ['https://www.acme.com/pricing', 'https://zed.io/'], searches: 1 }));
  assert.equal(record.status, 'complete');
  assert.equal(record.stop_reason, null);
  assert.equal(record.answers.length, 10);
  assert.equal(bodies.length, 10);
  assert.equal(saves, 11, 'after every answer and once at the end');
  assert.equal(record.finished_at, NOW.toISOString());
  assert.deepEqual(record.models_returned, ['gpt-6.2-sol-2026-11-01']);
  const first = record.answers[0];
  assert.equal(first.status, 'ok');
  assert.equal(first.cited_site, true);
  assert.deepEqual(first.citations, ['https://www.acme.com/pricing', 'https://zed.io/']);
  assert.equal(first.cost_usd, 0.035);
  assert.equal(record.spent_usd, 0.35);
  assert.equal(record.answers.filter((a) => a.branded).length, 5, 'the prompt that names the brand is branded');
  assert.ok(record.answers.every((a) => a.mentioned === true && a.raw !== null && a.mention_window !== null));
});

test('without keep_answers only the figures and cited URLs are kept', async () => {
  const { record } = await run(() => okAnswer({ text: 'Acme.', citations: ['https://acme.com/'] }), { keep_answers: false });
  assert.ok(record.answers.every((a) => a.raw === null && a.mention_window === null && a.mentioned === true && a.citations.length === 1));
});

test('a large response is kept without its search sources, marked reduced', async () => {
  const { record } = await run(() => okAnswer({ sources: 2000 }), { prompts: ['one prompt here'] });
  assert.equal(record.answers[0].raw_reduced, true);
  assert.ok(record.answers[0].raw !== null && !JSON.stringify(record.answers[0].raw).includes('source1999'));
});

test('no request starts once the cap could be passed', async () => {
  // The worst case is $0.15. With a $0.40 cap two requests start at once; the third waits for one to come back.
  const { record, bodies } = await run(() => okAnswer(), { cap_usd: 0.4 });
  assert.equal(record.status, 'incomplete');
  assert.equal(record.stop_reason, 'cap');
  assert.ok(record.spent_usd + 0.15 > 0.4 && record.spent_usd <= 0.4, String(record.spent_usd));
  assert.equal(bodies.length, record.answers.length);
  assert.ok(bodies.length > 3, 'the run goes on as answers come back cheaper than the worst case');
  const roomy = await run(() => okAnswer(), { cap_usd: 0.5 });
  assert.equal(roomy.record.status, 'complete', '$0.035 answers: the cap leaves room for every one');
});

test('a refused key, account or request stops the run; a rate limit is retried after retry-after', async () => {
  for (const kind of ['key_invalid', 'permission', 'quota', 'bad_request']) {
    const { record, bodies } = await run(() => failedAnswer(kind, 401));
    assert.equal(record.stop_reason, kind);
    assert.equal(record.status, 'incomplete');
    assert.ok(bodies.length <= 3, `${kind}: only the requests already under way`);
    assert.ok(record.answers.every((a) => a.status === 'failed' && a.cost_usd === 0 && a.mentioned === null));
  }
  const { record, sleeps } = await run((_, call) => (call === 1 ? failedAnswer('rate_limit', 429, 60) : call === 2 ? failedAnswer('rate_limit', 429) : okAnswer()), { prompts: ['one prompt here'] });
  assert.equal(record.status, 'complete');
  assert.deepEqual(sleeps.slice(0, 2), [20_000, 5_000], 'retry-after is capped at 20 s; without it 5 s');
  const gaveUp = await run(() => failedAnswer('rate_limit', 429, 1), { prompts: ['one prompt here'] });
  assert.equal(gaveUp.bodies.length, 15, 'each answer is asked at most three times');
  assert.equal(gaveUp.record.stop_reason, 'repeated_failures');
});

test('five failed answers in a row stop the run; a failure that may have been billed has no known cost', async () => {
  const { record } = await run(() => failedAnswer('timeout'));
  assert.equal(record.stop_reason, 'repeated_failures');
  assert.ok(record.answers.every((a) => a.cost_usd === null));
  const mixed = await run((_, call) => (call % 2 === 0 ? failedAnswer('server_error', 500) : okAnswer()));
  assert.equal(mixed.record.status, 'complete');
  assert.equal(mixed.record.answers.filter((a) => a.status === 'failed').length, 5);
});

test('a cancelled run keeps the answers it got', async () => {
  const controller = new AbortController();
  const { record, bodies } = await run((_, call) => {
    if (call === 4) controller.abort();
    return okAnswer();
  }, {}, { signal: controller.signal });
  assert.equal(record.stop_reason, 'cancelled');
  assert.equal(record.status, 'incomplete');
  assert.ok(bodies.length >= 4 && bodies.length < 10);
  assert.equal(record.answers.length, bodies.length);
});

test('an answer without usage costs nothing known and counts as the worst case toward the cap', async () => {
  const { record } = await run(() => ({ ok: true, data: openAiResponse({ usage: null }) }), { cap_usd: 0.5 });
  assert.equal(record.spent_usd, 0);
  assert.ok(record.answers.every((a) => a.cost_usd === null));
  assert.equal(record.stop_reason, 'cap');
  assert.ok(record.answers.length <= 3);
});

test('a response cut short or without text is a failed answer with its cost, left out of every rate', async () => {
  const cut = { ok: true, data: { ...openAiResponse({ text: 'Acme is' }), status: 'incomplete' } };
  const { record } = await run((_, call) => (call === 1 ? cut : call === 2 ? okAnswer({ text: '  ' }) : okAnswer()));
  const failed = record.answers.filter((a) => a.status === 'failed');
  assert.equal(failed.length, 2);
  assert.deepEqual(failed.map((a) => a.failure), [{ kind: 'incomplete', status: 200, code: 'incomplete' }, { kind: 'incomplete', status: 200, code: null }]);
  assert.ok(failed.every((a) => a.cost_usd === 0.035 && a.mentioned === null && a.cited_site === null), 'billed, so its cost counts');
  assert.equal(record.spent_usd, 0.35);
  assert.equal(record.status, 'complete');
});

test('a failed save stops the run before another request; the end save keeps every answer', async () => {
  let saves = 0;
  /** @type {any} */
  let last = null;
  const { record, bodies } = await run(() => okAnswer(), {}, {
    save: async (/** @type {any} */ saved) => {
      saves += 1;
      if (saves === 2) throw new Error('disk full');
      last = structuredClone(saved);
    },
  });
  assert.equal(record.stop_reason, 'save_failed');
  assert.equal(record.status, 'incomplete');
  assert.ok(bodies.length <= 4, `only the requests already under way: ${bodies.length}`);
  assert.equal(last.answers.length, bodies.length, 'the end save holds every answer paid for');
  assert.equal(last.stop_reason, 'save_failed');
});

test('when the end save fails too, the run rejects after the requests under way are back', async () => {
  let pending = 0;
  let maxPendingAtReject = -1;
  const failing = run(async () => {
    pending += 1;
    await new Promise((resolve) => setImmediate(resolve));
    pending -= 1;
    return okAnswer();
  }, {}, { save: async () => { throw new Error('disk full'); } });
  await assert.rejects(failing.finally(() => { maxPendingAtReject = pending; }), /disk full/);
  assert.equal(maxPendingAtReject, 0);
});

test('cancelling during a retry wait ends the wait and sends nothing more; a request never sent is not recorded', async () => {
  const controller = new AbortController();
  /** @type {(AbortSignal|undefined)[]} */
  const signals = [];
  const { record, bodies } = await run(() => failedAnswer('rate_limit', 429, 10), { prompts: ['one prompt here'] }, {
    signal: controller.signal,
    sleep: async (/** @type {number} */ _ms, /** @type {AbortSignal|undefined} */ signal) => {
      signals.push(signal);
      controller.abort();
    },
  });
  assert.equal(signals[0], controller.signal, 'the wait is given the signal, so it can end early');
  assert.equal(record.stop_reason, 'cancelled');
  assert.ok(bodies.length <= 3, 'no request after the cancel');
  assert.equal(record.answers.length, bodies.length);
  const notSent = await run((_, call) => (call === 1 ? failedAnswer('not_sent') : okAnswer()), { prompts: ['one prompt here'] });
  assert.ok(notSent.record.answers.every((a) => a.failure?.kind !== 'not_sent'));
  assert.equal(notSent.record.answers.length, notSent.bodies.length - 1);
  assert.equal(notSent.record.stop_reason, 'cancelled');
});

test('a kept response is measured in bytes, so a long non-Latin answer is not kept whole', async () => {
  const { record } = await run(() => okAnswer({ text: `Acme ${'é'.repeat(40_000)}` }), { prompts: ['one prompt here'] });
  assert.equal(record.answers[0].raw_reduced, true);
  assert.equal(record.answers[0].raw, null);
});

test('the first request goes alone, so answers dearer than assumed raise the worst case before three are under way', async () => {
  // 120,000 input tokens: $0.255 an answer, above the assumed $0.15.
  const dear = () => okAnswer({ usage: { input_tokens: 120_000, output_tokens: 500 } });
  for (const cap of [0.5, 1, 2]) {
    const { record, bodies } = await run(dear, { cap_usd: cap });
    assert.equal(record.stop_reason, 'cap');
    assert.ok(record.spent_usd <= cap, `cap ${cap}: spent ${record.spent_usd}`);
    assert.equal(bodies.length, record.answers.length);
  }
  const afterFailure = await run((_, call) => (call === 1 ? failedAnswer('server_error', 503) : dear()), { cap_usd: 0.5 });
  assert.ok(afterFailure.record.spent_usd <= 0.5, `a free failure first does not end the lone first request: spent ${afterFailure.record.spent_usd}`);
  // Dearer still from the second answer on: near the cap one request is under way, so the run passes it by one answer's excess at most.
  const rising = await run((_, call) => okAnswer({ usage: { input_tokens: call === 1 ? 10_000 : 300_000, output_tokens: 500 } }), { cap_usd: 1 });
  assert.ok(rising.record.spent_usd <= 1 + 3 * (0.615 - 0.15), `spent ${rising.record.spent_usd}`);
});

test('an odd citation or model name from OpenAI is cleaned, so every save still works', async () => {
  const odd = { ok: true, data: { ...openAiResponse({ text: 'Acme.', citations: ['https://acme.com/x\u0001y', 'https://zed.io/'] }), model: 'gpt\u0001x' } };
  const { record } = await run(() => odd, { prompts: ['one prompt here'] });
  assert.equal(record.status, 'complete');
  assert.deepEqual(record.answers[0].citations, ['https://acme.com/x%01y', 'https://zed.io/']);
  assert.equal(record.answers[0].cited_site, true);
  assert.equal(record.answers[0].model, null);
});

test('an answer with counts out of range fails with no known cost instead of failing every save', async () => {
  const huge = { ok: true, data: openAiResponse({ usage: { input_tokens: 9e14, output_tokens: 0 } }) };
  const { record } = await run((_, call) => (call === 1 ? huge : okAnswer()), { prompts: ['one prompt here'] });
  const failed = record.answers.filter((a) => a.status === 'failed');
  assert.equal(failed.length, 1);
  assert.deepEqual([failed[0].failure?.kind, failed[0].cost_usd, failed[0].usage], ['bad_response', null, null]);
  assert.equal(record.status, 'complete');
});

test('a server error may have been billed unless OpenAI says it is overloaded (503)', async () => {
  const gateway = await run(() => failedAnswer('server_error', 502), { prompts: ['one prompt here'] });
  assert.ok(gateway.record.answers.every((a) => a.cost_usd === null));
  const overloaded = await run(() => failedAnswer('server_error', 503), { prompts: ['one prompt here'] });
  assert.ok(overloaded.record.answers.every((a) => a.cost_usd === 0));
});
