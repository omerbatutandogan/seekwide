// Responses API answers in the shape OpenAI's web search guide shows, for
// tests that replace the request. Nothing here sends anything.

/**
 * @param {{text?: string, citations?: string[], searches?: number, usage?: {input_tokens: number, output_tokens: number}|null, model?: string, sources?: number}} [options]
 * @returns {Record<string, unknown>}
 */
export function openAiResponse({ text = 'An answer.', citations = [], searches = 1, usage = { input_tokens: 10_000, output_tokens: 500 }, model = 'gpt-6.2-sol-2026-11-01', sources = 0 } = {}) {
  const calls = Array.from({ length: searches }, (_, index) => ({
    type: 'web_search_call', id: `ws_${index}`, status: 'completed',
    action: { type: 'search', query: 'q', sources: Array.from({ length: sources }, (__, n) => ({ type: 'url', url: `https://source${n}.example.com/page` })) },
  }));
  return {
    id: 'resp_1', object: 'response', model, status: 'completed',
    output: [
      ...calls,
      {
        id: 'msg_1', type: 'message', status: 'completed', role: 'assistant',
        content: [{ type: 'output_text', text, annotations: citations.map((url, index) => ({ type: 'url_citation', url, title: `Title ${index}`, start_index: 0, end_index: 1 })) }],
      },
    ],
    ...(usage === null ? {} : { usage: { ...usage, total_tokens: usage.input_tokens + usage.output_tokens } }),
  };
}

/** A successful answer as `requestOpenAi` returns it. @param {Parameters<typeof openAiResponse>[0]} [options] */
export const okAnswer = (options) => ({ ok: /** @type {const} */ (true), data: openAiResponse(options) });

/** A failure as `requestOpenAi` returns it. @param {string} kind @param {number} [status] @param {number|null} [retryAfter] */
export const failedAnswer = (kind, status = 0, retryAfter = null) => ({ ok: /** @type {const} */ (false), failure: { kind, status, code: null, retry_after: retryAfter } });

export const NOW = new Date('2026-12-06T10:00:00.000Z');
const PROMPTS = ['best crm for small shops', 'acme crm pricing'];

/**
 * A new run record, as the tool builds it before the first answer.
 * @param {Partial<import('../../plugin/server/src/visibility/record.js').VisibilityRun>} [overrides]
 */
export function newRecord(overrides = {}) {
  const prompts = overrides.prompts ?? PROMPTS;
  return {
    schema_version: /** @type {const} */ (1), run_id: '20261206-100000-openai', provider: /** @type {const} */ ('openai'), api: /** @type {const} */ ('responses'),
    tool: /** @type {const} */ ('web_search'), tool_choice: /** @type {const} */ ('auto'), model_requested: 'gpt-6.2-sol', models_returned: [], country: 'US',
    prompt_set_id: '0123456789abcdef', prompts, site_url: 'https://acme.com/', brand_names: ['Acme'], samples: 5, seed: 7, cap_usd: 10, spent_usd: 0,
    prices_verified: '2026-12-06', matcher_version: '1', keep_answers: true, started_at: NOW.toISOString(), finished_at: null,
    status: /** @type {const} */ ('running'), stop_reason: null, answers_planned: prompts.length * 5, answers: [], ...overrides,
  };
}

/**
 * One stored answer.
 * @param {Partial<import('../../plugin/server/src/visibility/record.js').VisibilityAnswer>} [overrides]
 * @returns {import('../../plugin/server/src/visibility/record.js').VisibilityAnswer}
 */
export function storedAnswer(overrides = {}) {
  return {
    prompt_index: 0, sample: 1, status: 'ok', failure: null, model: 'gpt-6.2-sol-2026-11-01', searched: true, searches: 1, branded: false, mentioned: false, cited_site: false,
    citations: [], usage: { input_tokens: 10_000, output_tokens: 500 }, cost_usd: 0.035, mention_window: null, raw: null, raw_reduced: false, ...overrides,
  };
}

/**
 * A finished run whose answers are made by `make` for every prompt and sample, with the money spent summed.
 * @param {(promptIndex: number, sample: number) => Partial<import('../../plugin/server/src/visibility/record.js').VisibilityAnswer>} make
 * @param {Partial<import('../../plugin/server/src/visibility/record.js').VisibilityRun>} [overrides]
 */
export function finishedRecord(make, overrides = {}) {
  const record = newRecord({ keep_answers: false, ...overrides });
  for (let sample = 1; sample <= 5; sample += 1) {
    for (let index = 0; index < record.prompts.length; index += 1) record.answers.push(storedAnswer({ prompt_index: index, sample, ...make(index, sample) }));
  }
  record.spent_usd = Math.round(record.answers.reduce((sum, a) => sum + (a.cost_usd ?? 0), 0) * 10_000) / 10_000;
  record.models_returned = ['gpt-6.2-sol-2026-11-01'];
  return { ...record, status: /** @type {const} */ ('complete'), finished_at: '2026-12-06T10:20:00.000Z', ...overrides };
}
