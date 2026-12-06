// The stored form of an AI answer sample, and the check that a file read back
// from .seekwide/ai-visibility/ still has it. A stored file is untrusted: a
// repository can bring one along, edited. Pure.

import { PROMPT_LIMITS, SAMPLES } from './prompts.js';

export const VISIBILITY_SCHEMA_VERSION = 1;

/** Why a run ended before every planned answer was asked. */
export const STOP_REASONS = Object.freeze(['cap', 'key_invalid', 'permission', 'quota', 'bad_request', 'repeated_failures', 'cancelled', 'save_failed']);
const FAILURE_KINDS = new Set(['key_invalid', 'permission', 'quota', 'rate_limit', 'bad_request', 'server_error', 'timeout', 'network', 'bad_response', 'incomplete']);

/**
 * @typedef {Object} VisibilityAnswer
 * @property {number} prompt_index
 * @property {number} sample
 * @property {'ok'|'failed'} status
 * @property {{kind: string, status: number, code: string|null}|null} failure
 * @property {string|null} model
 * @property {boolean} searched
 * @property {number} searches
 * @property {boolean} branded
 * @property {boolean|null} mentioned     Null for a failed answer.
 * @property {boolean|null} cited_site    Null for a failed answer.
 * @property {string[]} citations         The cited URLs, at most 50.
 * @property {{input_tokens: number, output_tokens: number}|null} usage
 * @property {number|null} cost_usd       Null when the cost is not known (no usage, or a request that may have run).
 * @property {string|null} mention_window Only when answers are kept.
 * @property {Record<string, unknown>|null} raw  Only when answers are kept.
 * @property {boolean} raw_reduced
 */

/**
 * @typedef {Object} VisibilityRun
 * @property {1} schema_version
 * @property {string} run_id
 * @property {'openai'} provider
 * @property {'responses'} api
 * @property {'web_search'} tool
 * @property {'auto'} tool_choice
 * @property {string} model_requested
 * @property {string[]} models_returned
 * @property {string|null} country
 * @property {string} prompt_set_id
 * @property {string[]} prompts
 * @property {string} site_url
 * @property {string[]} brand_names
 * @property {number} samples
 * @property {number} seed
 * @property {number} cap_usd
 * @property {number} spent_usd            The known cost of the answers.
 * @property {string} prices_verified
 * @property {string} matcher_version
 * @property {boolean} keep_answers
 * @property {string} started_at
 * @property {string|null} finished_at
 * @property {'running'|'complete'|'incomplete'} status
 * @property {string|null} stop_reason
 * @property {number} answers_planned
 * @property {VisibilityAnswer[]} answers
 */

const RUN_KEYS = ['schema_version', 'run_id', 'provider', 'api', 'tool', 'tool_choice', 'model_requested', 'models_returned', 'country', 'prompt_set_id', 'prompts', 'site_url', 'brand_names',
  'samples', 'seed', 'cap_usd', 'spent_usd', 'prices_verified', 'matcher_version', 'keep_answers', 'started_at', 'finished_at', 'status', 'stop_reason', 'answers_planned', 'answers'];
const ANSWER_KEYS = ['prompt_index', 'sample', 'status', 'failure', 'model', 'searched', 'searches', 'branded', 'mentioned', 'cited_site', 'citations', 'usage', 'cost_usd', 'mention_window', 'raw', 'raw_reduced'];
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const ID = /^[0-9A-Za-z._-]{1,128}$/;

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** @param {unknown} v @param {number} [max] */
const isCount = (v, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
/** @param {unknown} v */
const isMoney = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1_000_000;
/** @param {unknown} v @param {number} max */
const isText = (v, max) => typeof v === 'string' && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
/** @param {Record<string, unknown>} v @param {string[]} keys */
const exactKeys = (v, keys) => Object.keys(v).length === keys.length && keys.every((key) => Object.hasOwn(v, key));

/**
 * @param {unknown} v
 * @returns {boolean}  An http(s) URL of at most 2,048 characters.
 */
export function isHttpUrl(v) {
  if (!isText(v, 2048)) return false;
  try {
    const { protocol } = new URL(/** @type {string} */ (v));
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * The first problem of one answer of a run, as a field name, or null.
 * @param {unknown} a
 * @param {number} prompts
 * @param {number} samples
 * @returns {string|null}
 */
export function answerProblem(a, prompts, samples) {
  if (!isObject(a) || !exactKeys(a, ANSWER_KEYS)) return 'fields';
  if (!isCount(a.prompt_index, prompts - 1) || !isCount(a.sample, samples) || a.sample === 0) return 'prompt_index';
  if (a.status !== 'ok' && a.status !== 'failed') return 'status';
  const failed = a.status === 'failed';
  if (failed !== (a.failure !== null)) return 'failure';
  if (a.failure !== null) {
    const f = a.failure;
    if (!isObject(f) || !exactKeys(f, ['kind', 'status', 'code']) || typeof f.kind !== 'string' || !FAILURE_KINDS.has(f.kind) || !isCount(f.status, 999) || !(f.code === null || isText(f.code, 64))) return 'failure';
  }
  if (!(a.model === null || isText(a.model, 100))) return 'model';
  if (typeof a.searched !== 'boolean' || !isCount(a.searches, 1000) || typeof a.branded !== 'boolean') return 'searched';
  if (failed ? a.mentioned !== null || a.cited_site !== null : typeof a.mentioned !== 'boolean' || typeof a.cited_site !== 'boolean') return 'mentioned';
  if (!Array.isArray(a.citations) || a.citations.length > 50 || !a.citations.every(isHttpUrl)) return 'citations';
  if (a.usage !== null && (!isObject(a.usage) || !exactKeys(a.usage, ['input_tokens', 'output_tokens']) || !isCount(a.usage.input_tokens) || !isCount(a.usage.output_tokens))) return 'usage';
  if (!(a.cost_usd === null || isMoney(a.cost_usd))) return 'cost_usd';
  if (!(a.mention_window === null || isText(a.mention_window, 200)) || !(a.raw === null || isObject(a.raw)) || typeof a.raw_reduced !== 'boolean') return 'raw';
  return null;
}

/**
 * The first problem of a stored AI answer sample, as a field name, or null
 * when it has exactly the form this version writes, with counts that agree.
 * @param {unknown} v
 * @returns {string|null}
 */
export function visibilityRunProblem(v) {
  if (!isObject(v) || !exactKeys(v, RUN_KEYS)) return 'fields';
  if (v.schema_version !== VISIBILITY_SCHEMA_VERSION) return 'schema_version';
  if (!isText(v.run_id, 128) || !ID.test(/** @type {string} */ (v.run_id))) return 'run_id';
  if (v.provider !== 'openai' || v.api !== 'responses' || v.tool !== 'web_search' || v.tool_choice !== 'auto') return 'provider';
  if (!isText(v.model_requested, 100) || !Array.isArray(v.models_returned) || v.models_returned.length > 20 || !v.models_returned.every((m) => isText(m, 100))) return 'models_returned';
  if (!(v.country === null || (typeof v.country === 'string' && /^[A-Z]{2}$/.test(v.country)))) return 'country';
  if (!isText(v.prompt_set_id, 16) || !/^[0-9a-f]{16}$/.test(/** @type {string} */ (v.prompt_set_id))) return 'prompt_set_id';
  const prompts = v.prompts;
  if (!Array.isArray(prompts) || prompts.length === 0 || prompts.length > PROMPT_LIMITS.maxPrompts || !prompts.every((p) => isText(p, PROMPT_LIMITS.maxChars))) return 'prompts';
  if (!isHttpUrl(v.site_url)) return 'site_url';
  if (!Array.isArray(v.brand_names) || v.brand_names.length === 0 || v.brand_names.length > 21 || !v.brand_names.every((n) => isText(n, 300))) return 'brand_names';
  if (v.samples !== SAMPLES) return 'samples';
  if (!isCount(v.seed, 0xffffffff)) return 'seed';
  if (!isMoney(v.cap_usd) || !isMoney(v.spent_usd)) return 'cap_usd';
  if (!isText(v.prices_verified, 10) || !/^\d{4}-\d{2}-\d{2}$/.test(/** @type {string} */ (v.prices_verified)) || !isText(v.matcher_version, 20)) return 'prices_verified';
  if (typeof v.keep_answers !== 'boolean') return 'keep_answers';
  if (!isText(v.started_at, 30) || !ISO.test(/** @type {string} */ (v.started_at)) || !(v.finished_at === null || (isText(v.finished_at, 30) && ISO.test(/** @type {string} */ (v.finished_at))))) return 'started_at';
  if (v.status !== 'running' && v.status !== 'complete' && v.status !== 'incomplete') return 'status';
  if (!(v.stop_reason === null || (typeof v.stop_reason === 'string' && STOP_REASONS.includes(v.stop_reason)))) return 'stop_reason';
  if (!isCount(v.answers_planned) || v.answers_planned !== prompts.length * SAMPLES) return 'answers_planned';
  const answers = v.answers;
  if (!Array.isArray(answers) || answers.length > v.answers_planned) return 'answers';
  if (v.status === 'complete' && (answers.length !== v.answers_planned || v.stop_reason !== null)) return 'status';
  const seen = new Set();
  for (const [index, answer] of answers.entries()) {
    const problem = answerProblem(answer, prompts.length, SAMPLES);
    if (problem !== null) return `answers[${index}].${problem}`;
    const key = `${answer.prompt_index}:${answer.sample}`;
    if (seen.has(key)) return `answers[${index}].sample`;
    seen.add(key);
    if (!v.keep_answers && (answer.raw !== null || answer.mention_window !== null)) return `answers[${index}].raw`;
  }
  const known = answers.reduce((sum, answer) => sum + (answer.cost_usd ?? 0), 0);
  if (Math.abs(known - /** @type {number} */ (v.spent_usd)) > 0.001) return 'spent_usd';
  return null;
}
