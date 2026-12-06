// The interval a rate of the AI answer sample is shown with. Pure.

/** z for a two-sided 95 % interval. */
const Z = 1.959963984540054;

/**
 * @typedef {Object} Rate
 * @property {number} x     Answers that had the property.
 * @property {number} n     Answers counted.
 * @property {number} p     x / n, 0 when n is 0.
 * @property {number} low   Lower end of the 95 % Wilson score interval.
 * @property {number} high  Upper end.
 */

/**
 * The share `x` of `n` with its 95 % Wilson score interval, which stays inside
 * 0 to 1 and is meaningful for small n and for 0 or n successes.
 * Guarantees 0 ≤ low ≤ p ≤ high ≤ 1; n = 0 gives the whole range.
 * Throws TypeError unless x and n are integers with 0 ≤ x ≤ n.
 * @param {number} x
 * @param {number} n
 * @returns {Rate}
 */
export function wilson(x, n) {
  if (!Number.isInteger(x) || !Number.isInteger(n) || x < 0 || n < 0 || x > n) throw new TypeError('wilson needs integers with 0 <= x <= n.');
  if (n === 0) return { x, n, p: 0, low: 0, high: 1 };
  const p = x / n;
  const z2 = Z * Z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { x, n, p, low: x === 0 ? 0 : Math.max(0, centre - half), high: x === n ? 1 : Math.min(1, centre + half) };
}
