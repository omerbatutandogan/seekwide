// Wordfence Intelligence records for tests, in the shape of the v3 production feed. Made up; no request is ever sent.

/** @import { WordfenceFeed, WordfenceRecord } from '../../plugin/server/src/types.js' */

import { indexRecords, slimRecord } from '../../plugin/server/src/net/wordfence.js';

/** A licence text longer than the reports' 300-character evidence, made up, to show it is kept whole. */
export const DEFIANT_LICENSE = `Defiant hereby grants you a perpetual licence to copy this record, provided that you include a hyperlink to this vulnerability record and reproduce Defiant's copyright designation and this license in any such copy. ${'Made-up test text. '.repeat(20)}End of the Defiant licence.`;
export const MITRE_LICENSE = "Made-up test licence: reproduce MITRE's copyright designation and this license in any copy.";

/** One record in the shape of the v3 production feed. */
export const RECORD = {
  id: 'abc-123',
  title: 'Contact Form 7 <= 5.8.3 - Unauthenticated Arbitrary File Upload',
  software: [{
    type: 'plugin', name: 'Contact Form 7', slug: 'contact-form-7',
    affected_versions: { '* - 5.8.3': { from_version: '*', from_inclusive: true, to_version: '5.8.3', to_inclusive: true } },
    patched: true, patched_versions: ['5.8.4'], remediation: 'Update to version 5.8.4, or a newer patched version',
  }],
  informational: false,
  description: 'A long description that the plugin does not keep.',
  references: ['https://nvd.nist.gov/vuln/detail/CVE-2023-6449', 'https://www.wordfence.com/threat-intel/vulnerabilities/id/abc-123?source=api-prod'],
  cwe: { id: 434, name: 'Unrestricted Upload', description: '…' },
  cvss: { vector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H', score: 9.8, rating: 'Critical' },
  cve: 'CVE-2023-6449', cve_link: 'https://www.cve.org/CVERecord?id=CVE-2023-6449', researchers: ['Someone'],
  published: '2023-12-01T00:00:00+00:00', updated: '2023-12-02T00:00:00+00:00',
  copyrights: {
    message: 'This record contains material that is subject to copyright',
    defiant: { notice: 'Copyright 2012-2026 Defiant Inc.', license: DEFIANT_LICENSE, license_url: 'https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/' },
    mitre: { notice: 'Copyright 1999-2026 The MITRE Corporation', license: MITRE_LICENSE, license_url: 'https://www.cve.org/Legal/TermsOfUse' },
  },
};

/**
 * A feed of records, as `loadWordfenceFeed` returns it.
 * @param {object[]} records  In the feed's own shape.
 * @returns {WordfenceFeed}
 */
export function feedOf(records, downloadedAt = '2026-12-08T10:00:00.000Z') {
  const slim = /** @type {WordfenceRecord[]} */ (records.map(slimRecord).filter((record) => record !== null));
  return { downloaded_at: downloadedAt, cached: false, index: indexRecords(slim) };
}

/**
 * A record of the feed for one software entry.
 * @param {{id: string, type: 'core'|'plugin'|'theme', slug: string, ranges: [string, boolean, string, boolean][], patched?: string[], cvss?: object|null, title?: string, informational?: boolean}} spec
 */
export function record({ id, type, slug, ranges, patched = [], cvss = null, title = `Vulnerability ${id}`, informational = false }) {
  return {
    ...RECORD, id, title, cvss, cve: null, informational,
    software: [{
      type, slug, name: slug, patched: patched.length > 0, patched_versions: patched, remediation: '',
      affected_versions: Object.fromEntries(ranges.map(([from, fromInclusive, to, toInclusive], i) => [String(i), { from_version: from, from_inclusive: fromInclusive, to_version: to, to_inclusive: toInclusive }])),
    }],
  };
}
