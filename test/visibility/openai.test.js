// The OpenAI client, with a fake safeFetch: what is sent, to where, and how an
// answer and a failure are read. Nothing leaves the machine.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { OPENAI_ENDPOINT, readResponse, requestOpenAi, responseRequest } from '../../plugin/server/src/visibility/openai.js';
import { fetchResult } from '../net/fake-fetch.js';
import { openAiResponse } from '../helpers/openai.js';

const KEY = 'sk-fake-ClientTestKey_0123456789';

/** @param {Partial<import('../../plugin/server/src/types.js').FetchResult> & {text?: string}} answer */
function fakeFetch(answer) {
  /** @type {{url: string, options: any}[]} */
  const calls = [];
  /** @type {any} */
  const fetch = async (/** @type {string} */ url, /** @type {any} */ options) => {
    calls.push({ url, options });
    return fetchResult(url, answer);
  };
  return { fetch, calls };
}

test('the request asks the Responses API for one answer with web search left to the model', () => {
  assert.deepEqual(responseRequest('best crm for shops', { country: 'DE' }), {
    model: 'gpt-6.2-sol', input: 'best crm for shops', tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'DE' } }], tool_choice: 'auto',
    include: ['web_search_call.action.sources'], store: false, max_output_tokens: 4000, max_tool_calls: 5,
  });
  assert.deepEqual(responseRequest('x y z').tools, [{ type: 'web_search' }], 'no country, no user_location');
});

test('the key goes only in the bearer option of a POST to the fixed endpoint, never redirected', async () => {
  const { fetch, calls } = fakeFetch({ text: JSON.stringify(openAiResponse()) });
  const result = await requestOpenAi(responseRequest('a b c'), { apiKey: KEY, fetch });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, OPENAI_ENDPOINT);
  assert.equal(OPENAI_ENDPOINT, 'https://api.openai.com/v1/responses');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.bearer, KEY);
  assert.equal(calls[0].options.maxRedirects, 0);
  assert.ok(!JSON.stringify(calls[0].options.headers).includes(KEY));
  assert.ok(!calls[0].options.body.includes(KEY));
  assert.deepEqual(JSON.parse(calls[0].options.body).input, 'a b c');
});

test('a failure is a kind, a status and a machine code, never OpenAI\'s message', async () => {
  /** @type {[number, object, Record<string, string>, string, string|null, number|null][]} */
  const cases = [
    [401, { error: { message: 'Incorrect API key provided: sk-fa****. Org acme-secret', type: 'invalid_request_error', code: 'invalid_api_key' } }, {}, 'key_invalid', 'invalid_api_key', null],
    [403, { error: { message: 'Project proj_secret may not use this', code: null } }, {}, 'permission', null, null],
    [429, { error: { message: 'You exceeded your quota', type: 'insufficient_quota', code: 'credit_balance_exhausted' } }, {}, 'quota', 'credit_balance_exhausted', null],
    [429, { error: { message: 'Check your plan and billing details', type: 'insufficient_quota', code: null } }, {}, 'quota', null, null],
    [429, { error: { message: 'Slow down', type: 'rate_limit_error', code: 'slow_down' } }, { 'retry-after': '7' }, 'rate_limit', 'slow_down', 7],
    [400, { error: { message: 'Unknown parameter', code: 'Unknown Parameter!' } }, {}, 'bad_request', null, null],
    [503, { error: { message: 'The engine is busy, try later', code: 'server_is_overloaded' } }, {}, 'server_error', 'server_is_overloaded', null],
    [302, {}, {}, 'bad_response', null, null],
  ];
  for (const [status, body, headers, kind, code, retry] of cases) {
    const { fetch } = fakeFetch({ status, headers, text: JSON.stringify(body) });
    const result = await requestOpenAi({}, { apiKey: KEY, fetch });
    assert.deepEqual(result, { ok: false, failure: { kind, status, code, retry_after: retry } }, `${status} ${kind}`);
    const message = /** @type {any} */ (body).error?.message;
    if (message !== undefined) assert.ok(!JSON.stringify(result).includes(message), `${status}: OpenAI's message is not kept`);
    assert.doesNotMatch(JSON.stringify(result), /secret/);
  }
  const timeout = await requestOpenAi({}, { apiKey: KEY, fetch: fakeFetch({ status: 0, error: { code: 'timeout', message: 'slow' } }).fetch });
  assert.deepEqual(timeout, { ok: false, failure: { kind: 'timeout', status: 0, code: 'timeout', retry_after: null } });
  const garbage = await requestOpenAi({}, { apiKey: KEY, fetch: fakeFetch({ text: 'not json' }).fetch });
  assert.equal(garbage.ok === false && garbage.failure.kind, 'bad_response');
  const aborted = new AbortController();
  aborted.abort();
  const { fetch, calls } = fakeFetch({ text: '{}' });
  const notSent = await requestOpenAi({}, { apiKey: KEY, fetch, signal: aborted.signal });
  assert.equal(notSent.ok === false && notSent.failure.kind, 'not_sent');
  assert.equal(calls.length, 0, 'nothing is sent once cancelled');
});

test('an answer gives its text, cited URLs, search calls, model and usage', () => {
  const answer = readResponse(openAiResponse({ text: 'Try Acme.', citations: ['https://acme.com/a', 'https://acme.com/a', 'javascript:alert(1)', 'https://other.org/'], searches: 2 }));
  assert.equal(answer.text, 'Try Acme.');
  assert.deepEqual(answer.citations.map((c) => c.url), ['https://acme.com/a', 'https://other.org/']);
  assert.equal(answer.searches, 2);
  assert.equal(answer.searched, true);
  assert.equal(answer.model, 'gpt-6.2-sol-2026-11-01');
  assert.deepEqual(answer.usage, { input_tokens: 10_000, output_tokens: 500 });
  const quiet = readResponse(openAiResponse({ searches: 0, usage: null }));
  assert.equal(quiet.searched, false);
  assert.equal(quiet.usage, null);
});

test('reading an answer never throws, whatever OpenAI sent', () => {
  for (const data of [null, 42, [], {}, { output: 'x' }, { output: [null, 1, { type: 'message', content: [{ type: 'output_text', text: 5, annotations: 'x' }] }] }, { usage: { input_tokens: -1 } }]) {
    const answer = readResponse(data);
    assert.equal(answer.text, '');
    assert.deepEqual(answer.citations, []);
    assert.equal(answer.usage, null);
  }
  const many = readResponse(openAiResponse({ citations: Array.from({ length: 80 }, (_, i) => `https://s${i}.example.com/`) }));
  assert.equal(many.citations.length, 50);
});
