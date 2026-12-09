// Signals the security module reads from a page (ARCHITECTURE.md 4.14). No runtime code.

export {};

/**
 * The first link of a page to one other host that visitors cannot see (`extract/security-scan.js`).
 * @typedef {Object} HiddenLinkRecord
 * @property {number} index           Position of the link in `PageRecord.links`.
 * @property {string} url             Normalized URL, clipped.
 * @property {string} host            `hostKey` of the URL's host.
 * @property {string} text            The link's text, clipped.
 * @property {string} how             'display:none', 'hidden attribute', 'visibility:hidden', 'font-size:0', 'off-screen',
 *   'zero size' or 'one-character link'.
 * @property {string|null} element    The hiding element and the attribute that hides it, for example `div[style="display:none"]`,
 *   clipped; null for a one-character link.
 * @property {number|null} element_line
 * @property {number|null} line       Line of the link.
 * @property {number} count           How many links of the page to this host visitors cannot see.
 */

/**
 * A script or frame loaded from another host.
 * @typedef {Object} EmbedRecord
 * @property {'script'|'iframe'} tag
 * @property {string} url             Normalized URL of `src`.
 * @property {string} host            `hostKey` of the URL's host.
 * @property {string|null} hidden     For a frame: how the markup hides it ('zero size' for a width or height of 2 pixels or
 *   less, or one of the `HiddenLinkRecord.how` values); null when it is not hidden, and always for a script.
 * @property {number|null} line
 */

/**
 * @typedef {Object} TermHits
 * @property {number} count           Matches in the text.
 * @property {string[]} terms         The first five distinct terms matched.
 */

/**
 * The security headers of a response, read as browsers read them (`extract/security-headers.js`).
 * @typedef {Object} SecurityHeaders
 * @property {number|null} hsts_max_age  `max-age` of the first Strict-Transport-Security header; null when absent or invalid.
 * @property {boolean} nosniff         The first X-Content-Type-Options value is `nosniff`.
 * @property {'header'|'meta'|null} csp  Where an enforced Content-Security-Policy came from.
 * @property {string[]} frame_ancestors  For each header policy with a `frame-ancestors` directive, its sources.
 * @property {string[]} x_frame_options  Distinct X-Frame-Options values, lower-cased.
 * @property {string|null} referrer_policy  The document's referrer policy from `<meta name="referrer">` or the header; null when neither sets one.
 */

/**
 * What the security module reads from one page (`extract/security.js`).
 * @typedef {Object} PageSecurity
 * @property {HiddenLinkRecord[]} hidden_links  One per host that the page does not also link to visibly, at most 200 hosts, in document order.
 * @property {string[]} visible_hosts  Hosts of the page's links to other hosts that visitors can see, at most 1000.
 * @property {EmbedRecord[]} embeds    Scripts and frames from other hosts, at most 200, in document order.
 * @property {Record<string, TermHits>} spam_terms  Per category (`pharma`, `gambling`, `counterfeit`) with one or more matches in the
 *   whole visible text and the words of external link URLs.
 * @property {Record<string, TermHits>} topic_terms  Spam terms and topic words per category in the titles, meta descriptions and headings.
 * @property {Record<string, number>} scripts  Letters per writing system in the first 50,000 characters of the visible text.
 * @property {SecurityHeaders} headers
 */

/**
 * What a page's markup says about a WordPress install (`extract/wordpress.js`). Absent in records made before rule set 0.3.0.
 * @typedef {Object} WordPressPageRecord
 * @property {string|null} generator  The version `<meta name="generator" content="WordPress x.y.z">` names; null without one.
 * @property {{origin: string, base?: string, path?: string, version: string|null}[]} core_files  Origins, install folders
 *   (`base`: "" at the root, "/tr" for WordPress in /tr/; absent before rule set 0.3.1, read as ""), paths and `ver=` values of the
 *   files the page loads from /wp-includes/, at most 20; `version` is null when `ver=` is not a WordPress release or the
 *   file is a bundled library or an editor package, whose `ver=` is not WordPress's version. `path` is absent in a crawl
 *   made before it was recorded.
 * @property {{kind: 'plugin'|'theme', slug: string, origin: string, base?: string}[]} components  Plugins and themes the
 *   page loads files from (<base>/wp-content/plugins/<slug>/, <base>/wp-content/themes/<slug>/), each slug once per origin
 *   and install folder, at most 100; `base` as in `core_files`.
 */

/**
 * A version range of Wordfence Intelligence, as its feed writes it; `*` is any version.
 * @typedef {Object} VersionRange
 * @property {string} from
 * @property {boolean} from_inclusive
 * @property {string} to
 * @property {boolean} to_inclusive
 */

/**
 * One software entry of a vulnerability record.
 * @typedef {Object} WordfenceSoftware
 * @property {'core'|'plugin'|'theme'} type
 * @property {string} slug
 * @property {VersionRange[]} ranges   The affected versions.
 * @property {string[]} patched_versions
 */

/**
 * The part of a Wordfence Intelligence record the checks use (`net/wordfence.js` keeps nothing else).
 * @typedef {Object} WordfenceRecord
 * @property {string} id
 * @property {string} title
 * @property {string|null} cve
 * @property {{score: number|null, rating: string|null}|null} cvss
 * @property {boolean} informational  Wordfence's flag for a record of "extremely limited or no real-world impact"; such a
 *   record never makes a finding.
 * @property {string} link            The record's page on wordfence.com, built from its id.
 * @property {WordfenceSoftware[]} software
 * @property {WordfenceCopyright[]} copyright  The record's copyrights, which must be reproduced with the record.
 */

/**
 * One copyright of a Wordfence record (`defiant`, `mitre`): its notice and licence, kept whole.
 * @typedef {Object} WordfenceCopyright
 * @property {string} holder          The feed's key for it.
 * @property {string} notice
 * @property {string|null} license
 * @property {string|null} license_url
 */

/**
 * The vulnerability feed as an audit uses it.
 * @typedef {Object} WordfenceFeed
 * @property {string} downloaded_at   ISO 8601.
 * @property {boolean} cached         Read from the copy in the plugin's data folder rather than downloaded for this audit.
 * @property {number} unread          Records of the feed left out: larger than the limit for one record, or not JSON.
 * @property {Map<string, WordfenceRecord[]>} index  By `<type>:<slug>`.
 */

/**
 * What was read of one plugin's readme.txt or one theme's style.css (`net/wordpress-files.js`).
 * @typedef {Object} ComponentVersion
 * @property {'plugin'|'theme'} kind
 * @property {string} slug
 * @property {string} url
 * @property {string|null} version
 * @property {'read'|'no_version'|'not_found'|'disallowed'|'unverifiable'|'not_requested'} outcome
 * @property {string|null} reason     Why no version was read, when none was.
 */

/**
 * What audit_run hands the WordPress checks (`tools/audit-wordpress.js`).
 * @typedef {Object} WordPressData
 * @property {WordfenceFeed|null} feed  Null when the site shows no WordPress: nothing was downloaded.
 * @property {Map<string, ComponentVersion>} versions  By `<kind>:<slug>`.
 * @property {string|null} versions_reason  Why no plugin or theme file was requested, when none was.
 */
