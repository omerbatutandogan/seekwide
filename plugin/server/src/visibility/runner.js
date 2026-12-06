// Asks every planned answer of an AI answer sample, within the money cap, and
// keeps the run record up to date: matched, priced and saved after every
// answer, so a run that stops keeps what it paid for.

import { readResponse, responseRequest } from './openai.js';
import { answerCost, worstAnswerCost } from './prices.js';
import { answerProblem, isHttpUrl } from './record.js';

/** @import { OpenAiFailure } from './openai.js' */
/** @import { Prices } from './prices.js' */
/** @import { VisibilityAnswer, VisibilityRun } from './record.js' */

/** Requests under way at once. */
export const CONCURRENCY = 3;
/** Failures after which asking again cannot help: every further request would fail the same way. */
const STOPPING = new Set(['key_invalid', 'permission', 'quota', 'bad_request']);
/** Failures after which the request may have run and been billed. */
const MAYBE_BILLED = new Set(['timeout', 'network', 'bad_response']);
/**
 * Whether a failure may have been billed: those of `MAYBE_BILLED`, and a server
 * error other than 503 (OpenAI's "server is overloaded", sent before any work),
 * since a 500, or a 502 or 504 from a gateway, can come after the model ran.
 * @param {{kind: string, status: number}} failure
 */
const maybeBilled = (failure) => MAYBE_BILLED.has(failure.kind) || (failure.kind === 'server_error' && failure.status !== 503);
const RATE_LIMIT_RETRIES = 2;
const RETRY_MAX_SEC = 20;
const RETRY_DEFAULT_SEC = 5;
const FAILURES_IN_A_ROW = 5;
/** The most bytes of one kept response. */
const RAW_MAX_BYTES = 64 * 1024;
/** The bytes all kept responses of a run share, so the run file stays well within the store's 20 MB. */
const RAW_RUN_BYTES = 12 * 1024 * 1024;

/**
 * @typedef {Object} RunOptions
 * @property {VisibilityRun} record     The new record (status `running`, no answers); updated in place.
 * @property {{prompt_index: number, sample: number}[]} plan
 * @property {(body: Record<string, unknown>) => Promise<{ok: true, data: Record<string, unknown>} | {ok: false, failure: OpenAiFailure}>} ask
 * @property {(text: string) => {matched: boolean, window: string|null}} matchBrand
 * @property {(url: string) => boolean} matchSite
 * @property {boolean[]} branded        Per prompt.
 * @property {(record: VisibilityRun) => Promise<void>} save
 * @property {(ms: number, signal?: AbortSignal) => Promise<void>} sleep  Ends early, without throwing, when `signal` aborts.
 * @property {() => Date} now
 * @property {AbortSignal} [signal]
 * @property {Prices} prices
 * @property {(answer: VisibilityAnswer) => void} [onAnswer]
 */

/**
 * Dollars rounded to a hundredth of a cent.
 * @param {number} value
 */
const dollars = (value) => Math.round(value * 10_000) / 10_000;

/**
 * The response as kept with `keep_answers`: as OpenAI sent it when it is
 * within `limit` bytes as JSON, otherwise its items without the search
 * sources, or nothing when even that is larger.
 * @param {Record<string, unknown>} data
 * @param {number} limit
 * @returns {{raw: Record<string, unknown>|null, reduced: boolean}}
 */
function keptResponse(data, limit) {
  const size = (/** @type {unknown} */ value) => Buffer.byteLength(JSON.stringify(value), 'utf8');
  if (size(data) <= limit) return { raw: data, reduced: false };
  const output = Array.isArray(data.output) ? data.output : [];
  const items = output.map((item) => {
    if (item === null || typeof item !== 'object' || /** @type {any} */ (item).type !== 'web_search_call') return item;
    const action = /** @type {any} */ (item).action;
    const { sources, ...rest } = action !== null && typeof action === 'object' ? action : { sources: null };
    return { ...item, action: rest };
  });
  const reduced = { id: data.id, model: data.model, status: data.status, usage: data.usage, output: items };
  return size(reduced) <= limit ? { raw: reduced, reduced: true } : { raw: null, reduced: true };
}

/**
 * Ask every answer of `plan` in order, `CONCURRENCY` at a time.
 *
 * Guarantees: a request starts only while the known cost plus the worst case
 * of every answer whose cost is not known and of every request under way, the
 * new one included, stays within `record.cap_usd` (while requests are under
 * way, the next waits for one to come back before the run stops at the cap).
 * The worst case is assumed (`ASSUMPTIONS.worst`) and raised to the dearest
 * answer of the run once one costs more; the first request goes alone until an
 * answer with a known cost is back, and when three worst cases would pass the
 * cap only one request is under way. Input tokens cannot be limited, so a run
 * can still pass the cap by what the answers under way cost beyond the worst
 * case known when they were sent: one answer near the cap, at most three
 * otherwise. A failure that may have been billed (a time-out, a
 * network failure, an unreadable answer, a server error other than 503) has
 * no known cost and counts as the worst case. An answer with a value the
 * record refuses is cleaned (`fit`) rather than failing every save. A `rate_limit` answer is
 * asked again at most twice, after `retry-after` (at most 20 s); a failure of
 * the key, the account or the request stops the run; five failed answers in a
 * row stop it; a 2xx response that is not `completed` or has no text is a
 * failed answer (`incomplete`) with its cost; an aborted `signal` starts no
 * request and ends a retry wait, a request already sent is waited for and
 * kept, and a request never sent is not recorded; the record is saved after
 * every answer and once at the end, with `status` `complete` only when every
 * planned answer was asked and no stop reason was set. A failed save stops the
 * run (`save_failed`) once the requests under way are back; the end save is
 * tried anyway, and its error, if it fails too, is thrown. Never throws for an
 * answer.
 *
 * @param {RunOptions} options
 * @returns {Promise<VisibilityRun>}
 */
export async function runSample(options) {
  const { record, plan, ask, matchBrand, matchSite, branded, save, sleep, now, signal, prices, onAnswer } = options;
  // The assumed worst case of an answer, raised to the dearest answer of this run when one costs more.
  let worst = worstAnswerCost(prices);
  // Whether an answer priced from its token usage came back yet.
  let priced = false;
  let next = 0;
  let inFlight = 0;
  let unknownCost = 0;
  let failedInARow = 0;
  /** @type {string|null} */
  let stop = null;
  /** @type {unknown} */
  let saveError = null;
  let saving = Promise.resolve();
  const rawLimit = Math.min(RAW_MAX_BYTES, Math.floor(RAW_RUN_BYTES / Math.max(1, plan.length)));
  // Resolved, and replaced, each time an answer comes back.
  /** @type {() => void} */
  let wake = () => {};
  /** @type {Promise<void>} */
  let settled = Promise.resolve();
  const rearm = () => {
    settled = new Promise((resolve) => {
      wake = () => {
        rearm();
        resolve();
      };
    });
  };
  rearm();
  // A failed save is remembered and stops the run; it never breaks the chain, so the end save is still tried.
  const persist = () => {
    saving = saving.then(() => save(record)).catch((error) => {
      saveError ??= error;
      stop ??= 'save_failed';
    });
    return saving;
  };

  /** @param {{prompt_index: number, sample: number}} item */
  const askOne = async (item) => {
    const body = responseRequest(record.prompts[item.prompt_index], { model: record.model_requested, country: record.country });
    let result = await ask(body);
    for (let retry = 0; retry < RATE_LIMIT_RETRIES && !result.ok && result.failure.kind === 'rate_limit'; retry += 1) {
      await sleep(Math.min(result.failure.retry_after ?? RETRY_DEFAULT_SEC, RETRY_MAX_SEC) * 1000, signal);
      // Cancelled while waiting: the rate-limited answer is the one kept, and nothing more is sent.
      if (signal?.aborted || stop !== null) break;
      result = await ask(body);
    }
    return result;
  };

  /**
   * @param {{prompt_index: number, sample: number}} item
   * @returns {Promise<VisibilityAnswer|null>}  null when the request was never sent.
   */
  const answerOf = async (item) => {
    const result = await askOne(item);
    if (!result.ok && result.failure.kind === 'not_sent') return null;
    /** @type {VisibilityAnswer} */
    const base = {
      prompt_index: item.prompt_index, sample: item.sample, status: 'failed', failure: null, model: null, searched: false, searches: 0, branded: branded[item.prompt_index],
      mentioned: null, cited_site: null, citations: [], usage: null, cost_usd: 0, mention_window: null, raw: null, raw_reduced: false,
    };
    if (!result.ok) {
      const { kind, status, code } = result.failure;
      failedInARow += 1;
      if (STOPPING.has(kind)) stop ??= kind;
      else if (failedInARow >= FAILURES_IN_A_ROW) stop ??= 'repeated_failures';
      return { ...base, failure: { kind, status, code }, cost_usd: maybeBilled(result.failure) ? null : 0 };
    }
    const answer = readResponse(result.data);
    if (answer.model !== null && !record.models_returned.includes(answer.model) && record.models_returned.length < 20) record.models_returned.push(answer.model);
    const cost = answerCost(answer.usage, answer.searches, prices);
    if ((answer.status !== null && answer.status !== 'completed') || answer.text.trim() === '') {
      // Cut short (the output limit, a failure on OpenAI's side) or empty: not an answer to count, but billed.
      failedInARow += 1;
      if (failedInARow >= FAILURES_IN_A_ROW) stop ??= 'repeated_failures';
      const code = answer.status !== null && answer.status !== 'completed' && /^[a-z][a-z0-9_]{1,63}$/.test(answer.status) ? answer.status : null;
      return { ...base, failure: { kind: 'incomplete', status: 200, code }, model: answer.model, searched: answer.searched, searches: answer.searches, usage: answer.usage, cost_usd: cost };
    }
    failedInARow = 0;
    const mention = matchBrand(answer.text);
    const citations = answer.citations.map((citation) => citation.url);
    // The cited URLs are stored too: what they take comes out of this answer's share of the run file.
    const kept = record.keep_answers ? keptResponse(result.data, Math.max(0, rawLimit - Buffer.byteLength(JSON.stringify(citations), 'utf8'))) : { raw: null, reduced: false };
    return {
      ...base, status: /** @type {const} */ ('ok'), model: answer.model, searched: answer.searched, searches: answer.searches,
      mentioned: mention.matched, cited_site: answer.citations.some((citation) => matchSite(citation.url)), citations,
      usage: answer.usage, cost_usd: cost,
      mention_window: record.keep_answers ? mention.window : null, raw: kept.raw, raw_reduced: kept.reduced,
    };
  };

  /**
   * The answer as the run record accepts it: an odd value OpenAI sent (a
   * citation, a model name, a window) is dropped rather than failing every save.
   * @param {VisibilityAnswer} answer
   * @returns {VisibilityAnswer}
   */
  const fit = (answer) => {
    if (answerProblem(answer, record.prompts.length, record.samples) === null) return answer;
    const citations = answer.citations.filter(isHttpUrl);
    /** @type {VisibilityAnswer} */
    const cleaned = {
      ...answer, model: null, citations, mention_window: null, raw: null, raw_reduced: answer.raw !== null || answer.raw_reduced,
      cited_site: answer.status === 'ok' ? citations.some((url) => matchSite(url)) : null,
    };
    if (answerProblem(cleaned, record.prompts.length, record.samples) === null) return cleaned;
    // Still refused (a count or a cost out of range): a failed answer with no known cost, which counts as the worst case.
    /** @type {VisibilityAnswer} */
    const failed = {
      ...cleaned, status: 'failed', failure: { kind: 'bad_response', status: 200, code: null }, mentioned: null, cited_site: null, citations: [],
      searches: Math.min(cleaned.searches, 1000), usage: null, cost_usd: null,
    };
    if (answerProblem(failed, record.prompts.length, record.samples) === null) return failed;
    return {
      prompt_index: answer.prompt_index, sample: answer.sample, status: 'failed', failure: { kind: 'bad_response', status: 200, code: null }, model: null, searched: false, searches: 0,
      branded: answer.branded, mentioned: null, cited_site: null, citations: [], usage: null, cost_usd: null, mention_window: null, raw: null, raw_reduced: false,
    };
  };

  const worker = async () => {
    while (next < plan.length && stop === null) {
      if (signal?.aborted) {
        stop = 'cancelled';
        break;
      }
      const over = (/** @type {number} */ answers) => record.spent_usd + answers * worst > record.cap_usd;
      if (over(unknownCost + inFlight + 1)) {
        // An answer under way may cost less than its worst case: wait for one before deciding.
        if (inFlight > 0) {
          await settled;
          continue;
        }
        stop = 'cap';
        break;
      }
      // The first request goes alone, so the worst case is checked against a real answer before three are under way;
      // near the cap, one request at a time.
      if (inFlight > 0 && (!priced || over(unknownCost + CONCURRENCY))) {
        await settled;
        continue;
      }
      const item = plan[next];
      next += 1;
      inFlight += 1;
      const asked = await answerOf(item);
      inFlight -= 1;
      const answer = asked === null ? null : fit(asked);
      if (answer === null) {
        stop ??= 'cancelled';
        wake();
        break;
      }
      record.answers.push(answer);
      if (answer.cost_usd === null) unknownCost += 1;
      else {
        record.spent_usd = dollars(record.spent_usd + answer.cost_usd);
        worst = Math.max(worst, answer.cost_usd);
        // Only a cost measured from token usage checks the worst case; a failure that cost nothing says nothing.
        if (answer.usage !== null) priced = true;
      }
      onAnswer?.(answer);
      // Saved before a worker waiting at the cap is woken, so a failed save stops it before it sends anything.
      await persist();
      wake();
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, plan.length) }, worker));
  if (stop === null && signal?.aborted && record.answers.length < plan.length) stop = 'cancelled';
  record.stop_reason = stop === null && record.answers.length < plan.length ? 'cancelled' : stop;
  record.status = record.stop_reason === null ? 'complete' : 'incomplete';
  record.finished_at = now().toISOString();
  // The end save decides: when it works, the file holds every answer and the stop reason, even after an earlier failed save.
  saveError = null;
  await persist();
  if (saveError !== null) throw saveError;
  return record;
}
