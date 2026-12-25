// Which addresses are pages of one paginated list (CHECKS-SPEC.md, "Pages of one list"). Pure.
//
// Only a number that the address itself calls a page's counts. The words for it are those of WordPress and Ghost
// (/page/2/), TYPO3 (/page-2, /seite-2), Jekyll (/page2/), Google's example (?page=n), WordPress without permalinks
// (?paged=2), WordPress sites that translate the word (/pagina/2/) and Turkish shops (?sayfa=2). A bare number
// (/blog/2/, ?p=12) can be the name of an article.

/**
 * The page's number at the end of a path: `/page/2`, `/seite-2`, `/page-2.html`. Only Jekyll joins it to the word, and
 * without an ending (`/page2`): `/page1.html` and `/page2.html` are names that somebody gave two pages.
 */
const IN_PATH = /\/(?:page(?=\d+$)|(?:page|seite|sayfa|pagina)[-/])(\d+)(?:\.html?)?$/;
/** A parameter that holds it; TYPO3 writes the name in brackets after that of the extension: `tx_news_pi1[currentPage]`. */
const PARAMETER = /^(?:paged?|seite|sayfa|pagina)$|\[currentPage\]$/;
/** The checksum TYPO3 adds over the other parameters, so another one for each page of a list. */
const CHECKSUM = 'cHash';

/**
 * @typedef {Object} Place
 * @property {string} list    The address without the page's number: the same for every page of one list.
 * @property {string} number  The number as written, empty when the address has none (the first page of a list, or no list).
 */

/**
 * @param {string} url  An absolute URL.
 * @returns {Place}
 */
function placeInList(url) {
  const { origin, pathname, searchParams } = new URL(url);
  const path = pathname.replace(/\/$/, '');
  const inPath = IN_PATH.exec(path);
  const numbers = inPath ? [inPath[1]] : [];
  const others = new URLSearchParams();
  for (const [name, value] of searchParams) {
    if (PARAMETER.test(name) && /^\d+$/.test(value)) numbers.push(value);
    else if (name !== CHECKSUM) others.append(name, value);
  }
  return { list: `${origin}${inPath ? path.slice(0, inPath.index) : path}?${others}`, number: numbers.join() };
}

/**
 * A function that takes a page's address and those of the pages like it, and gives the ones that count: not the other
 * pages of its own list, and one address for each other list, the one without a number when it is there. Two addresses
 * with the same number, or both without one (`/blog` and `/blog/`), are not two pages of a list and all count. Each
 * address is read once.
 * @returns {(url: string, others: string[]) => string[]}
 */
export function listsAsOnePage() {
  /** @type {Map<string, Place>} */
  const places = new Map();
  /** @param {string} url */
  const placeOf = (url) => {
    const place = places.get(url) ?? placeInList(url);
    places.set(url, place);
    return place;
  };
  return (url, others) => {
    const own = placeOf(url);
    const elsewhere = others.filter((other) => placeOf(other).list !== own.list || placeOf(other).number === own.number);
    const counted = new Set(elsewhere.map(placeOf).filter(({ number }) => number === '').map(({ list }) => list));
    return elsewhere.filter((other) => {
      const { list, number } = placeOf(other);
      if (number !== '' && counted.has(list)) return false;
      counted.add(list);
      return true;
    });
  };
}
