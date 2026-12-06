// The figures of an AI answer sample, computed from its record alone. Whether
// a prompt names the brand and whether an answer cites the site are worked out
// again from the stored prompts and citations; whether an answer mentions the
// brand is the stored result, as the answer text may not be kept. Pure.

import { brandMatcher, citationUrl, siteMatcher } from './match.js';
import { MIN_ANSWERS } from './prompts.js';
import { wilson } from './stats.js';

/** @import { Rate } from './stats.js' */
/** @import { VisibilityRun } from './record.js' */

const SITE_PAGES = 20;
const TOP_CITED = 10;

/**
 * @typedef {Object} SampleSummary
 * @property {number} answers_planned
 * @property {number} answers_ok
 * @property {number} answers_failed
 * @property {number} unknown_cost   Answers whose cost is not known (they may have been billed).
 * @property {Rate & {shown: boolean}} searched   Share of the answers that searched.
 * @property {Rate & {shown: boolean}} mentioned  Share of the answers to prompts that do not name the brand that mention it.
 * @property {Rate & {shown: boolean}} cited      Share of the answers that cite the site.
 * @property {{prompt: string, branded: boolean, n: number, searched: number, mentioned: number, cited: number}[]} prompts
 * @property {{url: string, count: number}[]} site_pages  The site's cited URLs, by the number of answers citing them.
 * @property {{url: string, count: number}[]} top_cited   Every cited URL, by the number of answers citing it.
 */

/**
 * A rate with whether it may be shown at the provider level: only from 50 answers.
 * @param {number} x
 * @param {number} n
 */
const rate = (x, n) => ({ ...wilson(x, n), shown: n >= MIN_ANSWERS });

/**
 * @param {Map<string, number>} counts
 * @param {number} limit
 */
const ranked = (counts, limit) => [...counts].map(([url, count]) => ({ url, count })).sort((a, b) => b.count - a.count || (a.url < b.url ? -1 : a.url > b.url ? 1 : 0)).slice(0, limit);

/**
 * The rates, the table per prompt and the cited URLs of a run. Failed answers
 * are left out of every n; only answers to prompts that do not name the brand
 * count toward the mention rate.
 * @param {VisibilityRun} record  A record `visibilityRunProblem` accepts.
 * @returns {SampleSummary}
 */
export function summarizeRun(record) {
  const matchSite = siteMatcher(record.site_url);
  const matchBrand = brandMatcher(record.brand_names);
  const brandedPrompt = record.prompts.map((prompt) => matchBrand(prompt).matched);
  const ok = record.answers.filter((answer) => answer.status === 'ok');
  const unbranded = ok.filter((answer) => !brandedPrompt[answer.prompt_index]);
  const citesSite = (/** @type {{citations: string[]}} */ answer) => answer.citations.some((url) => matchSite(url));
  /** @type {Map<string, number>} */
  const site = new Map();
  /** @type {Map<string, number>} */
  const all = new Map();
  for (const answer of ok) {
    for (const url of new Set(answer.citations.map((cited) => citationUrl(cited) ?? cited))) {
      all.set(url, (all.get(url) ?? 0) + 1);
      if (matchSite(url)) site.set(url, (site.get(url) ?? 0) + 1);
    }
  }
  return {
    answers_planned: record.answers_planned,
    answers_ok: ok.length,
    answers_failed: record.answers.length - ok.length,
    unknown_cost: record.answers.filter((answer) => answer.cost_usd === null).length,
    searched: rate(ok.filter((answer) => answer.searched).length, ok.length),
    mentioned: rate(unbranded.filter((answer) => answer.mentioned === true).length, unbranded.length),
    cited: rate(ok.filter(citesSite).length, ok.length),
    prompts: record.prompts.map((prompt, index) => {
      const mine = ok.filter((answer) => answer.prompt_index === index);
      return {
        prompt,
        branded: brandedPrompt[index],
        n: mine.length,
        searched: mine.filter((answer) => answer.searched).length,
        mentioned: mine.filter((answer) => answer.mentioned === true).length,
        cited: mine.filter(citesSite).length,
      };
    }),
    site_pages: ranked(site, SITE_PAGES),
    top_cited: ranked(all, TOP_CITED),
  };
}
