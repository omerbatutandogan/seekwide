// Canonicals about one variant of a page: a language, a medium, a format.
// Google does not use them (Consolidate duplicate URLs, read 2026-12-25):
// 'rel="canonical" annotations with hreflang, lang, media, and type attributes
// are not used for canonicalization'. Pure.

/** @import { CanonicalRef } from '../types.js' */

const VARIANT_ATTRIBUTES = ['hreflang', 'lang', 'media', 'type'];

/**
 * `{variant}` with the attributes that make a canonical one about a variant of
 * the page, or `{}` for an ordinary canonical. An attribute with an empty value
 * names no variant.
 * @param {(name: string) => string|null|undefined} valueOf  An attribute of the element, or a parameter of the Link header entry.
 * @returns {{variant?: string[]}}
 */
export function variantOf(valueOf) {
  const variant = VARIANT_ATTRIBUTES.filter((name) => (valueOf(name) ?? '').trim() !== '');
  return variant.length > 0 ? { variant } : {};
}

/**
 * A page's canonicals: the ordinary ones, and apart from them those about a
 * variant, so that no reader of `canonicals` takes one for the page's canonical.
 * @param {CanonicalRef[]} refs
 * @param {number} max  Most entries kept in each list.
 * @returns {{canonicals: CanonicalRef[], canonical_variants?: CanonicalRef[]}}
 */
export function splitCanonicals(refs, max) {
  const canonicals = refs.filter((ref) => ref.variant === undefined).slice(0, max);
  const variants = refs.filter((ref) => ref.variant !== undefined).slice(0, max);
  return variants.length > 0 ? { canonicals, canonical_variants: variants } : { canonicals };
}
