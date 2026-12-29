// The host limit of `parseUrl` in the places that ask it themselves and whose other tests never reach the limit: each
// reads an address on a host of 254 letters as no address, and one of 253 as before.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checks as aiChecks } from '../../plugin/server/src/checks/ai/index.js';
import { buildContext, runChecks } from '../../plugin/server/src/checks/engine.js';
import { checks as linkChecks } from '../../plugin/server/src/checks/links/index.js';
import { placeholderReason } from '../../plugin/server/src/checks/media/alt.js';
import { checks as seoChecks } from '../../plugin/server/src/checks/seo/index.js';
import { parseJsonLd } from '../../plugin/server/src/extract/jsonld.js';
import { matchPages } from '../../plugin/server/src/imports/match.js';
import { safeHttpUrl } from '../../plugin/server/src/report/escape.js';
import { isStoredUrl } from '../../plugin/server/src/store/run-validate.js';
import { SITE, makeCrawl, makeImage, makeLink, makePage, makeRedirect } from '../helpers/factories.js';
import { makeRun } from '../helpers/run-factory.js';

/** @import { PageRecord } from '../../plugin/server/src/types.js' */

const { host } = new URL(SITE);

/** The stat of one check over these pages of a site on this origin. @param {typeof aiChecks} checks @param {string} id @param {string} origin @param {PageRecord[]} pages */
const statOf = (checks, id, origin, pages) => {
  const site = new URL(origin);
  const ctx = buildContext(makeCrawl({ pages, site_host: site.host, site_origin: site.origin }), {});
  return runChecks(checks.filter((check) => check.id === id), ctx, { detectedAt: '2026-12-29T00:00:00.000Z' }).checks[0];
};

/** Two pages that describe one entity differently. @param {Record<string, string>[]} entities */
const pagesWith = (...entities) => entities.map((entity, i) => makePage({ url: `${SITE}/${i}`, jsonld: [parseJsonLd(JSON.stringify(entity), 1)] }));

/** @type {Record<string, (origin: string) => boolean>} What each place says of an address on this origin: whether it read it. */
const PLACES = {
  'report/escape.js': (origin) => safeHttpUrl(`${origin}/`) !== null,
  'store/run-validate.js': (origin) => isStoredUrl(`${origin}/`),
  'imports/match.js': (origin) => {
    const page = { url: `${origin}/`, clicks: 1, impressions: 1 };
    const data = /** @type {Parameters<typeof matchPages>[0]} */ (/** @type {unknown} */ ({ pages: [page], totals: page }));
    return matchPages(data, makeRun({ start_url: new URL(origin).href, site_origin: SITE, findings: [] }), null).onSiteHost === 1;
  },
  'checks/media/alt.js': (origin) => placeholderReason(makeImage({ alt: 'harbour_pier', url: `${origin}/_next/image?url=%2Fharbour_pier.jpg` })) !== null,
  'checks/ai/entity.js': (origin) => {
    const id = `${origin}/#organization`;
    return statOf(aiChecks, 'ai.entity.inconsistent', origin, pagesWith({ '@type': 'Organization', '@id': id, name: 'One' }, { '@type': 'Organization', '@id': id, name: 'Two' })).failed === 1;
  },
  'checks/seo/local.js': (origin) => {
    const id = `${origin}/#branch`;
    return statOf(seoChecks, 'seo.local.inconsistent', origin, pagesWith({ '@type': 'Dentist', '@id': id, telephone: '+1 212 555 0100' }, { '@type': 'Dentist', '@id': id, telephone: '+1 212 555 0199' })).failed === 1;
  },
  'checks/links/internal.js': (origin) => {
    const account = `${new URL(origin).origin}/account`;
    const login = `${new URL(origin).origin}/login?return_to=${encodeURIComponent(`${origin}/account`)}`;
    const gate = makeRedirect(account, login, { status: 302, redirect_chain: [{ url: account, status: 302, location: login }] });
    return statOf(linkChecks, 'links.internal.redirect', origin, [makePage({ url: `${SITE}/`, links: [makeLink({ url: account, href: account, internal: true })] }), gate]).applicable === 0;
  },
};

for (const [place, reads] of Object.entries(PLACES)) {
  test(`${place} reads an address on a host of 253 letters and not one of 254`, () => {
    const origin = (/** @type {number} */ letters) => `https://${'例'.repeat(letters - host.length - 1)}.${host}`;
    assert.equal(reads(origin(253)), true);
    assert.equal(reads(origin(254)), false);
  });
}
