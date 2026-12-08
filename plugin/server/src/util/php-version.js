// PHP's version_compare(), which WordPress and Wordfence compare versions with. Pure.

/** The special forms PHP knows, in its order of lookup: the first whose name starts the part decides. */
const FORMS = /** @type {const} */ ([['dev', 0], ['alpha', 1], ['a', 1], ['beta', 2], ['b', 2], ['RC', 3], ['rc', 3], ['#', 4], ['pl', 5], ['p', 5]]);

/**
 * The version cut into PHP's parts: `_`, `-` and `+` become separators, a
 * separator is put between digits and other characters, and empty parts are
 * dropped ("4.3.2RC1" → ["4", "3", "2", "RC", "1"]).
 * @param {string} version
 * @returns {string[]}
 */
export function versionParts(version) {
  return version
    .replace(/[-_+]/g, '.')
    .replace(/(\d)(?=[^\d.])|([^\d.])(?=\d)/g, '$1$2.')
    .split('.')
    .filter((part) => part !== '');
}

/** @param {string} part @returns {number} The rank of a special form; -6 for any other text, as in PHP. */
function formRank(part) {
  for (const [name, rank] of FORMS) if (part.startsWith(name)) return rank;
  return -6;
}

/** @param {string} part */
const isNumber = (part) => /^\d+$/.test(part);

/** @param {number} value @returns {-1|0|1} */
const sign = (value) => (value < 0 ? -1 : value > 0 ? 1 : 0);

/** @param {string} a @param {string} b @returns {-1|0|1} */
function compareParts(a, b) {
  if (isNumber(a) && isNumber(b)) {
    // Numbers of any length, without the limits of a float.
    const left = a.replace(/^0+(?=\d)/, '');
    const right = b.replace(/^0+(?=\d)/, '');
    return left.length !== right.length ? sign(left.length - right.length) : sign(left < right ? -1 : left > right ? 1 : 0);
  }
  return sign(formRank(isNumber(a) ? '#' : a) - formRank(isNumber(b) ? '#' : b));
}

/**
 * Compare two versions as PHP's `version_compare` does: -1 when `a` is older,
 * 0 when equal, 1 when newer. "1.0" < "1.0.0" < "1.0.1"; "1.0RC1" < "1.0";
 * "1.0" < "1.0pl1"; a part that is text other than a known form is older than
 * any known one.
 * @param {string} a
 * @param {string} b
 * @returns {-1|0|1}
 */
export function compareVersions(a, b) {
  const left = versionParts(a);
  const right = versionParts(b);
  const shared = Math.min(left.length, right.length);
  for (let i = 0; i < shared; i += 1) {
    const result = compareParts(left[i], right[i]);
    if (result !== 0) return result;
  }
  if (left.length > shared) return isNumber(left[shared]) ? 1 : compareParts(left[shared], '#');
  if (right.length > shared) return isNumber(right[shared]) ? -1 : compareParts('#', right[shared]);
  return 0;
}

/** A version number as WordPress components write it: digits first, at most 40 characters, no spaces. */
export const VERSION_PATTERN = /^\d+(?:[.\-+_]?[0-9A-Za-z]+){0,12}$/;

/**
 * The version, trimmed, when it looks like one; null for anything else ("trunk", text, an empty value).
 * @param {string|null|undefined} value
 * @returns {string|null}
 */
export function cleanVersion(value) {
  const version = (value ?? '').trim();
  return version.length <= 40 && VERSION_PATTERN.test(version) ? version : null;
}
