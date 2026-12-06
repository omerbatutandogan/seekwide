// What an answer of the AI answer sample costs: the price table of the one
// model this version asks, the cost of an answer from the usage OpenAI
// reports, and the estimate a dry run shows. Pure.

/**
 * OpenAI's prices for the sampled model and the web search tool, read on the
 * pricing page on `last_verified`. OpenAI says a price change takes effect 14
 * days after it is posted, so the date is shown wherever a cost is.
 */
export const OPENAI_PRICES = Object.freeze({
  model: 'gpt-6.2-sol',
  input_per_mtok: 2,
  output_per_mtok: 10,
  search_per_call: 0.01,
  last_verified: '2026-12-06',
  source: 'https://developers.openai.com/api/docs/pricing',
});

/** @typedef {typeof OPENAI_PRICES} Prices */

/** The most output tokens (reasoning included) and built-in tool calls one answer may use; sent with every request. */
export const ANSWER_LIMITS = Object.freeze({ maxOutputTokens: 4000, maxToolCalls: 5 });

/** Seekwide's assumptions, not vendor figures: a typical answer, and the worst one the request limits allow. */
export const ASSUMPTIONS = Object.freeze({
  typical: Object.freeze({ searches: 2, input_tokens: 15_000, output_tokens: 800 }),
  worst: Object.freeze({ searches: ANSWER_LIMITS.maxToolCalls, input_tokens: 30_000, output_tokens: ANSWER_LIMITS.maxOutputTokens }),
});

/**
 * Dollars rounded to a hundredth of a cent, so sums stay readable and stable.
 * @param {number} value
 */
const dollars = (value) => Math.round(value * 10_000) / 10_000;

/**
 * @param {{input_tokens: number, output_tokens: number}} tokens
 * @param {number} searches
 * @param {Prices} prices
 */
const priced = (tokens, searches, prices) =>
  dollars((tokens.input_tokens * prices.input_per_mtok + tokens.output_tokens * prices.output_per_mtok) / 1_000_000 + searches * prices.search_per_call);

/** The worst case of one answer, in dollars. @param {Prices} [prices] */
export function worstAnswerCost(prices = OPENAI_PRICES) {
  return priced(ASSUMPTIONS.worst, ASSUMPTIONS.worst.searches, prices);
}

/**
 * The cost of one answer from the usage OpenAI reported and the number of
 * search calls in it. Guarantees a finite number of dollars, or null when the
 * usage is missing or not a pair of non-negative counts.
 * @param {unknown} usage  `usage` of the response.
 * @param {number} searches
 * @param {Prices} [prices]
 * @returns {number|null}
 */
export function answerCost(usage, searches, prices = OPENAI_PRICES) {
  const u = /** @type {{input_tokens?: unknown, output_tokens?: unknown}} */ (usage ?? {});
  const count = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isInteger(v) && v >= 0;
  if (typeof usage !== 'object' || usage === null || !count(u.input_tokens) || !count(u.output_tokens)) return null;
  return priced({ input_tokens: /** @type {number} */ (u.input_tokens), output_tokens: /** @type {number} */ (u.output_tokens) }, searches, prices);
}

/**
 * What a run of `answers` answers is expected to cost, and at worst.
 * @param {number} answers
 * @param {Prices} [prices]
 * @returns {{per_answer: number, worst_per_answer: number, total: number, worst_total: number, assumptions: typeof ASSUMPTIONS}}
 */
export function estimateRun(answers, prices = OPENAI_PRICES) {
  const perAnswer = priced(ASSUMPTIONS.typical, ASSUMPTIONS.typical.searches, prices);
  const worst = worstAnswerCost(prices);
  return { per_answer: perAnswer, worst_per_answer: worst, total: dollars(perAnswer * answers), worst_total: dollars(worst * answers), assumptions: ASSUMPTIONS };
}
