// The report's "AI answers (API sample)" section (4.22): how often OpenAI's
// API answers, with web search, mentioned the brand and cited the site, for
// prompts the user chose. Built from a saved run record alone; it changes no
// score, finding or severity. No answer text is shown, only cited addresses.

/** @import { VisibilityRun } from '../visibility/record.js' */
/** @import { Rate } from '../visibility/stats.js' */

import { MIN_ANSWERS } from '../visibility/prompts.js';
import { summarizeRun } from '../visibility/summary.js';

export const AI_ANSWERS_LABEL = 'A measurement of a sample of API answers on these dates, not what users see.';
export const AI_ANSWERS_LIMITS = 'The prompts were chosen by the user, so the rates say nothing about how often people ask them. ' +
  'OpenAI does not say its API answers match what ChatGPT users see: ChatGPT adds memory, personalisation, location and its own instructions. Not a score: no score, finding or severity uses these figures.';
export const AI_ANSWERS_INTERVAL = 'Intervals are 95 % Wilson score intervals. The answers to one prompt are not independent of each other, so the true uncertainty can be larger than shown.';

const STOPS = /** @type {Record<string, string>} */ ({
  cap: 'it reached the cost cap', key_invalid: 'OpenAI refused the key', permission: 'OpenAI refused access', quota: 'OpenAI refused for billing or a spending limit',
  bad_request: 'OpenAI refused the request as invalid', repeated_failures: 'five answers in a row failed', cancelled: 'it was cancelled', save_failed: 'the run file could not be saved',
});

/**
 * @typedef {Object} AiAnswersView
 * @property {string} label
 * @property {string} limits
 * @property {{label: string, value: string}[]} meta
 * @property {{label: string, answers: string, rate: string, interval: string}[]} rates  Only rates over at least 50 answers.
 * @property {string[]} hidden   Why a rate is not shown.
 * @property {{prompt: string, branded: string, searched: string, mentioned: string, cited: string}[]} prompts
 * @property {{url: string, count: string}[]} sitePages
 * @property {{url: string, count: string}[]} topCited
 * @property {string[]} notes
 */

const pct = (/** @type {number} */ value) => `${(Math.round(value * 1000) / 10).toFixed(1)} %`;
const date = (/** @type {string|null} */ iso) => (iso === null ? null : iso.slice(0, 10));
const answers = (/** @type {number} */ n) => `${n} answer${n === 1 ? '' : 's'}`;

/**
 * The section, or null without a run.
 * @param {VisibilityRun|null} record  A record `visibilityRunProblem` accepts.
 * @returns {AiAnswersView|null}
 */
export function viewAiAnswers(record) {
  if (record === null) return null;
  const s = summarizeRun(record);
  const from = date(record.started_at);
  const to = date(record.finished_at) ?? from;
  const done = record.answers.length;
  const unknown = s.unknown_cost > 0 ? `, and ${answers(s.unknown_cost)} whose cost is not known` : '';
  /** @type {[string, Rate & {shown: boolean}, string][]} */
  const measures = [
    ['Answers that searched the web', s.searched, 'answers'],
    ['Answers that mention the brand (prompts that do not name it)', s.mentioned, 'answers to prompts that do not name the brand'],
    ['Answers that cite the site', s.cited, 'answers'],
  ];
  const notes = [];
  if (record.status !== 'complete') notes.push(`Incomplete: the run stopped after ${done} of ${record.answers_planned} planned answers because ${STOPS[record.stop_reason ?? ''] ?? 'it did not finish'}. It is not compared with other runs.`);
  if (s.answers_failed > 0) notes.push(`${answers(s.answers_failed)} failed and ${s.answers_failed === 1 ? 'is' : 'are'} left out of every figure.`);
  if (record.models_returned.length > 1) notes.push(`OpenAI answered with more than one model: ${record.models_returned.join(', ')}.`);
  if (record.country === null) notes.push('No country was sent, so OpenAI assumed the United States.');
  notes.push(AI_ANSWERS_INTERVAL);
  return {
    label: AI_ANSWERS_LABEL,
    limits: AI_ANSWERS_LIMITS,
    meta: [
      { label: 'Provider', value: 'OpenAI, Responses API with the web_search tool (the model decides whether to search)' },
      { label: 'Model', value: record.models_returned.length > 0 ? record.models_returned.join(', ') : `${record.model_requested} (asked for)` },
      { label: 'Country', value: record.country ?? 'None sent' },
      { label: 'Prompts', value: `${record.prompts.length} (set ${record.prompt_set_id}), ${record.samples} answers each` },
      { label: 'Dates', value: from === to ? String(from) : `${from} to ${to}` },
      { label: 'Answers', value: `${s.answers_ok} answered of ${record.answers_planned} planned` },
      { label: 'Cost', value: `$${record.spent_usd.toFixed(2)}${unknown}, from the usage OpenAI reported, at prices verified ${record.prices_verified}` },
    ],
    rates: measures.filter(([, rate]) => rate.shown).map(([label, rate, of]) => ({ label, answers: `${rate.x} of ${rate.n} ${of}`, rate: pct(rate.p), interval: `${pct(rate.low)} to ${pct(rate.high)}` })),
    hidden: measures.filter(([, rate]) => !rate.shown).map(([label, rate]) => `${label}: not shown, ${answers(rate.n)} counted and at least ${MIN_ANSWERS} are needed for a figure across prompts. The table per prompt has the counts.`),
    prompts: s.prompts.map((row) => ({
      prompt: row.prompt, branded: row.branded ? 'Yes' : 'No', searched: `${row.searched} of ${row.n}`,
      mentioned: row.branded ? '—' : `${row.mentioned} of ${row.n}`, cited: `${row.cited} of ${row.n}`,
    })),
    sitePages: s.site_pages.map((page) => ({ url: page.url, count: String(page.count) })),
    topCited: s.top_cited.map((page) => ({ url: page.url, count: String(page.count) })),
    notes,
  };
}
