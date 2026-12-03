// Whether a URL path names a sign-on page, read from the words of the path.
// Shared by the sxo module (a sign-on page is not a consent wall) and the
// links module (a temporary redirect to a sign-on page is meant). Pure.

/**
 * Words of a path that name a sign-on page, compared lower-cased.
 */
const SIGN_ON = new Set([
  'login', 'signin', 'signon', 'sso', 'saml', 'saml2', 'oauth', 'oauth2', 'openid', 'idp', 'auth', 'authorize', 'authentication', 'account',
  'accounts', 'myaccount', 'password', 'giris', 'anmelden', 'connexion', 'accedi',
]);
/** Pairs of words that name a sign-on page. */
const SIGN_ON_PAIRS = ['sign in', 'log in', 'wp login', 'my account', 'iniciar sesion', 'uye girisi'];

/**
 * The words of a path, percent-decoded where possible, split at every character
 * that is not a letter or digit and at a change from lower to upper case, and
 * lower-cased: `/customerAuthentication/Login` reads "customer authentication login".
 * @param {string} pathname
 * @returns {string[]}
 */
export function pathWords(pathname) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // Read as written.
  }
  return decoded.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/**
 * True when a word list names a sign-on page: one of its words is a sign-on
 * word (`login`, `account`, `sso` ...) or two neighbouring words are a sign-on
 * pair (`sign in`, `my account` ...).
 * @param {string[]} words  As `pathWords` gives them.
 * @returns {boolean}
 */
export function wordsNameSignOn(words) {
  const text = ` ${words.join(' ')} `;
  return words.some((word) => SIGN_ON.has(word)) || SIGN_ON_PAIRS.some((pair) => text.includes(` ${pair} `));
}

/**
 * True when a path names a sign-on page.
 * @param {string} pathname
 * @returns {boolean}
 */
export function namesSignOn(pathname) {
  return wordsNameSignOn(pathWords(pathname));
}
