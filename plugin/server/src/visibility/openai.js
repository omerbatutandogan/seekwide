// One answer from OpenAI's Responses API with the web search tool: the request
// body, the reading of the answer, and the request itself. The key travels
// only in the Authorization header of a POST to one fixed address, so it is
// never part of a URL, a log line, a stored file or a tool result.

import { safeFetch } from '../net/safe-fetch.js';
import { ANSWER_LIMITS, OPENAI_PRICES } from './prices.js';

/** @import { SafeFetchOptions } from '../net/safe-fetch.js' */

/** The only address the OpenAI key is ever sent to. */
export const OPENAI_ENDPOINT = 'https://api.openai.com/v1/responses';

/** Each answer may take this long; a web search answer takes many seconds. */
const TIMEOUT_MS = 180_000;
/** A response with its source list stays far below this. */
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_CITATIONS = 50;
const MAX_URL = 2048;
/** OpenAI's machine-readable codes: lower-case words joined by underscores. */
const CODE = /^[a-z][a-z0-9_]{1,63}$/;
/** 429 codes that mean money or a spending limit, not a pace: asking again does not help. */
const BILLING_CODES = new Set(['credit_balance_exhausted', 'organization_spend_limit_exceeded', 'project_spend_limit_exceeded', 'api_key_spend_limit_exceeded', 'organization_usage_limit_exceeded', 'insufficient_quota']);

/**
 * @typedef {'key_invalid'|'permission'|'quota'|'rate_limit'|'bad_request'|'server_error'|'timeout'|'network'|'bad_response'|'not_sent'} OpenAiFailureKind  `not_sent`: the signal was aborted before the request left; nothing was sent or billed.
 */

/**
 * Why a request gave no answer. Never carries text OpenAI wrote.
 * @typedef {Object} OpenAiFailure
 * @property {OpenAiFailureKind} kind
 * @property {number} status          HTTP status; 0 without a response.
 * @property {string|null} code       OpenAI's `error.code` (or a network error code) when it is a machine word.
 * @property {number|null} retry_after  Seconds from `retry-after`, for `rate_limit`.
 */

/**
 * @typedef {Object} OpenAiAnswer
 * @property {string} text            Every `output_text` of the message items, joined by a blank line.
 * @property {{url: string, title: string|null}[]} citations  The `url_citation` URLs, first occurrence of each, at most 50.
 * @property {number} searches        `web_search_call` items: each is billed as a call.
 * @property {boolean} searched       At least one `web_search_call` with a `search` action.
 * @property {string|null} model      The model OpenAI says answered.
 * @property {{input_tokens: number, output_tokens: number}|null} usage
 * @property {string|null} status     The response's `status`.
 */

/**
 * The request body for one prompt. Pure.
 * @param {string} prompt
 * @param {{model?: string, country?: string|null}} [options]  `country`: ISO 3166-1 alpha-2, from the profile's first market.
 * @returns {Record<string, unknown>}
 */
export function responseRequest(prompt, { model = OPENAI_PRICES.model, country = null } = {}) {
  /** @type {Record<string, unknown>} */
  const tool = { type: 'web_search' };
  if (country !== null) tool.user_location = { type: 'approximate', country };
  return {
    model,
    input: prompt,
    tools: [tool],
    tool_choice: 'auto',
    include: ['web_search_call.action.sources'],
    store: false,
    max_output_tokens: ANSWER_LIMITS.maxOutputTokens,
    max_tool_calls: ANSWER_LIMITS.maxToolCalls,
  };
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
const asObject = (value) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? /** @type {Record<string, unknown>} */ (value) : {});
/** @param {unknown} value */
const list = (value) => (Array.isArray(value) ? value : []);
/** @param {unknown} value */
const count = (value) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null);

/**
 * @param {unknown} value
 * @returns {string|null}  An http(s) URL of at most 2,048 characters, as given.
 */
function httpUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_URL) return null;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

/**
 * What one response says. Pure; never throws, whatever the shape: a field that
 * is missing or of the wrong type reads as absent.
 * @param {unknown} data  The parsed response.
 * @returns {OpenAiAnswer}
 */
export function readResponse(data) {
  const response = asObject(data);
  /** @type {string[]} */
  const texts = [];
  /** @type {Map<string, string|null>} */
  const citations = new Map();
  let searches = 0;
  let searched = false;
  for (const item of list(response.output).map(asObject)) {
    if (item.type === 'web_search_call') {
      searches += 1;
      if (asObject(item.action).type === 'search') searched = true;
    }
    if (item.type !== 'message') continue;
    for (const part of list(item.content).map(asObject)) {
      if (part.type !== 'output_text' || typeof part.text !== 'string') continue;
      texts.push(part.text);
      for (const note of list(part.annotations).map(asObject)) {
        const url = note.type === 'url_citation' ? httpUrl(note.url) : null;
        if (url !== null && !citations.has(url) && citations.size < MAX_CITATIONS) citations.set(url, typeof note.title === 'string' ? note.title : null);
      }
    }
  }
  const usage = asObject(response.usage);
  const input = count(usage.input_tokens);
  const output = count(usage.output_tokens);
  return {
    text: texts.join('\n\n'),
    citations: [...citations].map(([url, title]) => ({ url, title })),
    searches,
    searched,
    model: typeof response.model === 'string' && response.model.length <= 100 ? response.model : null,
    usage: input === null || output === null ? null : { input_tokens: input, output_tokens: output },
    status: typeof response.status === 'string' && response.status.length <= 40 ? response.status : null,
  };
}

/**
 * @param {string|undefined} value  A `retry-after` header.
 * @returns {number|null}  Whole seconds, when the header gives them.
 */
function retryAfter(value) {
  if (value === undefined || !/^\d{1,6}$/.test(value.trim())) return null;
  return Number(value.trim());
}

/**
 * Send one request to the Responses API and read the JSON answer.
 *
 * Guarantees: the request is a POST to `OPENAI_ENDPOINT` and nowhere else,
 * through `safeFetch` with the key in its `bearer` option (never redirected);
 * a failure is returned, never thrown, as a kind, the HTTP status and at most
 * a machine-readable code; OpenAI's error message is never read into it.
 *
 * @param {Record<string, unknown>} body  From `responseRequest`.
 * @param {{apiKey: string, fetch?: typeof safeFetch, signal?: AbortSignal, fetchOptions?: SafeFetchOptions}} options
 * @returns {Promise<{ok: true, data: Record<string, unknown>} | {ok: false, failure: OpenAiFailure}>}
 */
export async function requestOpenAi(body, { apiKey, fetch = safeFetch, signal, fetchOptions = {} }) {
  /** @param {OpenAiFailureKind} kind @param {number} status @param {string|null} code @param {number|null} [after] */
  const fail = (kind, status, code, after = null) => ({ ok: /** @type {const} */ (false), failure: { kind, status, code: code !== null && CODE.test(code) ? code : null, retry_after: after } });
  if (signal?.aborted) return fail('not_sent', 0, null);
  const result = await fetch(OPENAI_ENDPOINT, {
    ...fetchOptions,
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(body),
    bearer: apiKey,
    timeoutMs: TIMEOUT_MS,
    maxBytes: MAX_BYTES,
    maxRedirects: 0,
  });
  if (result.error !== null) return fail(result.error.code === 'timeout' ? 'timeout' : 'network', 0, result.error.code);

  /** @type {unknown} */
  let payload;
  if (result.body !== null && !result.truncated) {
    try {
      payload = JSON.parse(result.body.toString('utf8'));
    } catch {
      payload = undefined;
    }
  }
  const { status } = result;
  if (status >= 200 && status < 300) {
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return fail('bad_response', status, result.truncated ? 'too_large' : null);
    return { ok: true, data: /** @type {Record<string, unknown>} */ (payload) };
  }
  const error = asObject(asObject(payload).error);
  const code = typeof error.code === 'string' ? error.code : null;
  if (status === 401) return fail('key_invalid', status, code);
  if (status === 403) return fail('permission', status, code);
  if (status === 429) {
    const billing = (code !== null && BILLING_CODES.has(code)) || error.type === 'insufficient_quota';
    return billing ? fail('quota', status, code) : fail('rate_limit', status, code, retryAfter(result.headers['retry-after']));
  }
  if (status >= 400 && status < 500) return fail('bad_request', status, code);
  if (status >= 500) return fail('server_error', status, code);
  return fail('bad_response', status, code);
}
