// The prompt set of an AI answer sample: cleaned, identified by its content,
// and the order in which its answers are asked. Pure.

import { sha1Hex } from '../util/hash.js';
import { collapseWhitespace } from '../util/strings.js';
import { InputError } from '../util/errors.js';

export const PROMPT_LIMITS = Object.freeze({ maxPrompts: 50, minChars: 3, maxChars: 500 });

/** Answers per prompt (the maintainer's decision of 2026-12-06). */
export const SAMPLES = 5;

/** No provider-level figure below this many answers (the same decision). */
export const MIN_ANSWERS = 50;

/**
 * The prompts as they are sent: hidden characters removed, white space
 * collapsed. Throws InputError, naming the first problem, when the list is
 * empty or longer than 50, a prompt is shorter than 3 or longer than 500
 * characters, or two prompts are the same ignoring case.
 * @param {unknown} list
 * @returns {string[]}
 */
export function cleanPrompts(list) {
  if (!Array.isArray(list) || list.length === 0) throw new InputError('Give at least one prompt.');
  if (list.length > PROMPT_LIMITS.maxPrompts) throw new InputError(`Give at most ${PROMPT_LIMITS.maxPrompts} prompts (got ${list.length}).`);
  const seen = new Set();
  return list.map((item, index) => {
    const prompt = typeof item === 'string' ? collapseWhitespace(item) : '';
    if (prompt.length < PROMPT_LIMITS.minChars || prompt.length > PROMPT_LIMITS.maxChars) {
      throw new InputError(`Prompt ${index + 1} must have ${PROMPT_LIMITS.minChars} to ${PROMPT_LIMITS.maxChars} characters.`);
    }
    const key = prompt.toLowerCase();
    if (seen.has(key)) throw new InputError(`Prompt ${index + 1} repeats an earlier prompt. Give each prompt once.`);
    seen.add(key);
    return prompt;
  });
}

/**
 * The id of a prompt set: 16 hex digits of the SHA-1 of the prompts' JSON.
 * The same list in the same order always has the same id.
 * @param {string[]} prompts  Cleaned prompts.
 * @returns {string}
 */
export function promptSetId(prompts) {
  return sha1Hex(JSON.stringify(prompts)).slice(0, 16);
}

/**
 * mulberry32: a small seeded generator, so the same seed gives the same order.
 * @param {number} seed
 * @returns {() => number}  Numbers in [0, 1).
 */
function generator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The order of the answers: `samples` rounds, each a shuffle of every prompt
 * (Fisher–Yates with the seeded generator), so the repeats of one prompt are
 * spread over the run. Guarantees each prompt index appears exactly `samples`
 * times, with samples numbered 1 to `samples` in the order they are asked.
 * @param {number} count    Number of prompts.
 * @param {number} samples
 * @param {number} seed     A 32-bit unsigned integer, recorded with the run.
 * @returns {{prompt_index: number, sample: number}[]}
 */
export function samplePlan(count, samples, seed) {
  const next = generator(seed);
  /** @type {{prompt_index: number, sample: number}[]} */
  const plan = [];
  for (let round = 1; round <= samples; round += 1) {
    const order = Array.from({ length: count }, (_, index) => index);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const index of order) plan.push({ prompt_index: index, sample: round });
  }
  return plan;
}
