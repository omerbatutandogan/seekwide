// PageRecord builders. The crawler follows redirects itself, one hop at a time,
// and composes the records of one URL from these three functions.
// All pure: no I/O, no clock, no randomness.

/** @import { FetchResult, PageRecord, RedirectHop } from '../types.js' */
/** @import { HtmlFields } from './html.js' */

import { normalizeUrl } from '../util/url.js';
import { byteOffset, decodeBody, isHtmlResponse, mediaTypeOf } from './decode.js';
import { MAX_BING_TOKENS, emptyAi } from './ai.js';
import { splitCanonicals } from './canonical-variant.js';
import { headerValues, parseBingRobots, parseLinkHeaders, parseXRobots, selectHeaders, unclearXRobots } from './headers.js';
import { extractHtml } from './html.js';
import { CAPS, upgradesInsecureRequests } from './html-elements.js';
import { indexabilityOf } from './indexability.js';
import { securityHeaders } from './security-headers.js';
import { emptySecurity } from './security.js';
import { emptySocial } from './social.js';
import { emptyForms } from './forms.js';
import { emptyWordpress } from './wordpress.js';

/**
 * @typedef {Object} RecordBase
 * @property {string} url
 * @property {number|null} depth
 * @property {PageRecord['discovered_via']} discoveredVia
 */

/** @returns {HtmlFields} */
function emptyContent() {
  return {
    html_lang: null, titles: [], meta_descriptions: [], meta_robots: [], canonicals: [], hreflang: [],
    headings: [], viewport: null, og: {}, twitter: {}, links: [], images: [], jsonld: [], mixed_content: [],
    word_count: 0, text_hash: '', text_excerpt: '', body_text: '', security: emptySecurity(), videos: [], video_embeds: [], video_markup: false,
    social: emptySocial(), ai: emptyAi(), forms: emptyForms(), wordpress: emptyWordpress(),
  };
}

/**
 * @param {string} raw
 * @returns {string}
 */
function recordUrl(raw) {
  return normalizeUrl(raw) ?? raw;
}

/**
 * A record with every field in contract order and no content.
 * @param {RecordBase & {status: number, fetchError: string|null}} base
 * @param {Partial<PageRecord>} fields
 * @returns {PageRecord}
 */
function buildRecord(base, fields) {
  const url = recordUrl(base.url);
  /** @type {Omit<PageRecord, 'indexability'>} */
  const record = {
    url,
    status: base.status,
    final_url: url,
    final_status: base.status,
    final_external: false,
    redirect_chain: [],
    depth: base.depth,
    discovered_via: [...base.discoveredVia],
    content_type: null,
    headers: {},
    is_html: false,
    bytes: 0,
    fetch_ms: 0,
    fetch_error: base.fetchError,
    x_robots: [],
    ...emptyContent(),
    ...fields,
  };
  return { ...record, indexability: indexabilityOf(record) };
}

/**
 * The record for one response of any status, as answered by `url` itself
 * (`redirect_chain` is empty; the crawler builds redirect records with
 * `redirectRecord`).
 *
 * Guarantees: when `result.error` is set (or no response arrived) the record
 * has status 0, `fetch_error`, no headers and no content, whatever the result
 * carries. Otherwise HTML is extracted for every HTML response whatever its
 * status; a non-HTML response gets empty content fields but its
 * `X-Robots-Tag` and `Link` headers still apply. Strings are clipped and lists
 * capped as ARCHITECTURE.md 4.6 describes.
 * `deployedOrigin`, for a crawl of a local server, is where the project is
 * deployed: links to it are the site's own (share links that name it too).
 * @param {{url: string, result: FetchResult, depth: number|null, discoveredVia: PageRecord['discovered_via'],
 *          siteHost: string, includeSubdomains?: boolean, deployedOrigin?: string|null}} input
 * @returns {PageRecord}
 */
export function extractPage(input) {
  const { result } = input;
  if (result.error || result.status === 0) {
    return buildRecord(
      { ...input, status: 0, fetchError: result.error?.code ?? null },
      { fetch_ms: result.elapsedMs },
    );
  }

  const url = recordUrl(input.url);
  const responseUrl = normalizeUrl(result.finalUrl) === null ? url : result.finalUrl.trim();
  const contentType = result.headers?.['content-type'];
  const mediaType = mediaTypeOf(contentType);
  const isHtml = isHtmlResponse(mediaType, result.body);
  const upgradeInsecure = headerValues(result, 'content-security-policy').some(upgradesInsecureRequests);

  const body = result.body;
  const decoded = isHtml && body && body.length > 0 ? decodeBody(body, contentType) : null;
  const content = body && decoded
    ? extractHtml(decoded.text, {
      responseUrl, siteHost: input.siteHost, includeSubdomains: input.includeSubdomains ?? false, deployedOrigin: input.deployedOrigin ?? null, upgradeInsecure,
      byteOffset: (chars) => byteOffset(body, decoded.encoding, decoded.text, chars),
    })
    : emptyContent();
  const fromHeaders = parseLinkHeaders(headerValues(result, 'link'), responseUrl);
  const robotsLines = headerValues(result, 'x-robots-tag');
  const unclear = unclearXRobots(robotsLines);

  return buildRecord({ ...input, status: result.status, fetchError: null }, {
    content_type: mediaType,
    headers: selectHeaders(result.headers),
    is_html: isHtml,
    bytes: result.bytes,
    fetch_ms: result.elapsedMs,
    ...content,
    x_robots: parseXRobots(headerValues(result, 'x-robots-tag')),
    ...(unclear.length > 0 ? { x_robots_unclear: unclear } : {}),
    // Bing reads the robots and bingbot meta tags and the X-Robots-Tag lines for every crawler or for bingbot (ai module).
    ai: { ...(content.ai ?? emptyAi()), bingbot: [...(content.ai?.bingbot ?? []), ...parseBingRobots(headerValues(result, 'x-robots-tag'))].slice(0, MAX_BING_TOKENS) },
    ...splitCanonicals([...content.canonicals, ...fromHeaders.canonicals], CAPS.canonicals),
    hreflang: [...content.hreflang, ...fromHeaders.hreflang].slice(0, CAPS.hreflang),
    // The document's own CSP and referrer meta tags, combined with the response headers.
    security: {
      ...content.security,
      headers: securityHeaders(result, { metaCsp: content.security.headers.csp === 'meta', metaReferrer: content.security.headers.referrer_policy }),
    },
  });
}

/**
 * The record for a URL that answered with a redirect: the first hop's 3xx
 * status, the whole chain, where it ended, and no content. `fetchError` is set
 * when the chain did not end in a usable response; `finalStatus` is then 0.
 * @param {{url: string, hops: RedirectHop[], finalUrl: string, finalStatus: number, finalExternal: boolean,
 *          fetchError: string|null, depth: number|null, discoveredVia: PageRecord['discovered_via']}} input
 * @returns {PageRecord}
 * @throws {TypeError} when `hops` is empty.
 */
export function redirectRecord(input) {
  if (!Array.isArray(input.hops) || input.hops.length === 0) {
    throw new TypeError('redirectRecord needs at least one redirect hop.');
  }
  return buildRecord({ ...input, status: input.hops[0].status, fetchError: input.fetchError }, {
    final_url: recordUrl(input.finalUrl),
    final_status: input.finalStatus,
    final_external: input.finalExternal,
    redirect_chain: input.hops.map((hop) => ({ url: hop.url, status: hop.status, location: hop.location })),
  });
}

/**
 * A record with no content for a URL the crawler could not read (a bot
 * challenge, persistent rate limiting): the response's status, `fetchError`,
 * the kept response headers when they are given (they name the CDN that
 * refused), and `indexability` `{indexable: false, reasons: ['fetch_error']}`.
 * @param {{url: string, status: number, fetchError: string, depth: number|null,
 *          discoveredVia: PageRecord['discovered_via'], headers?: Record<string, string>}} input
 * @returns {PageRecord}
 */
export function unreadableRecord(input) {
  return buildRecord(input, input.headers ? { headers: selectHeaders(input.headers) } : {});
}
