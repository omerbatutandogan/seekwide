// What the canonical checks share: the selector of their findings and the
// canonicals that count.

/** @import { CanonicalRef, PageRecord } from '../../types.js' */

import { clip } from '../../util/strings.js';

export const SELECTOR = 'link[rel=canonical]';
/** Canonicals quoted in evidence. */
export const MAX_LISTED = 5;

/**
 * The canonicals search engines read: in `<head>` or a header, with a valid URL.
 * @param {PageRecord} page
 * @returns {CanonicalRef[]}
 */
export function effectiveRefs(page) {
  return page.canonicals.filter((canonical) => canonical.in_head && canonical.url !== null);
}

/**
 * How a canonical is declared, for evidence.
 * @param {CanonicalRef} canonical
 * @returns {string}
 */
export function describeRef(canonical) {
  return canonical.source === 'header' ? `Link header: ${clip(canonical.href)}` : `<link> href: ${clip(canonical.href)}`;
}

/**
 * Why the canonicals about a variant of the page do not count, with the first of them, for evidence.
 * @param {CanonicalRef[]} variants  One or more.
 * @returns {string}
 */
export function describeVariants(variants) {
  const listed = variants.slice(0, MAX_LISTED).map((ref) => `${describeRef(ref)} (has ${ref.variant?.join(', ')})`);
  return `Google does not use a canonical that has hreflang, lang, media or type. Not counted here: ${listed.join('; ')}.`;
}

/**
 * True for a link element that Next.js streamed into the body with the page's metadata.
 * @param {CanonicalRef} canonical
 */
export const isStreamed = (canonical) => canonical.streamed === true;
