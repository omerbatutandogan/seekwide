import assert from 'node:assert/strict';
import { test } from 'node:test';

import { WORDFENCE_ATTRIBUTION } from '../../plugin/server/src/report/copy.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { buildReport, wordfenceNotices } from '../../plugin/server/src/report/model.js';
import { makeRun } from '../helpers/run-factory.js';
import { DEFIANT_LICENSE, MITRE_LICENSE } from '../helpers/wordfence.js';

const NOTICES = [
  { notice: 'Copyright 2012-2026 Defiant Inc.', license: DEFIANT_LICENSE, license_url: 'https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/' },
  { notice: 'Copyright 1999-2026 The MITRE Corporation', license: MITRE_LICENSE, license_url: 'https://www.cve.org/Legal/TermsOfUse' },
];
const LINK = 'https://www.wordfence.com/threat-intel/vulnerabilities/id/abc-123';
/** Six records, so the evidence, clipped at 300 characters in the reports, cannot hold them all. */
const RECORDS = Array.from({ length: 6 }, (_, i) => ({
  title: `Contact Form 7 <= 5.8.3 - Record ${i} with a long title that fills the evidence`, cve: `CVE-2023-644${i}`, cvss: '9.8 (Critical)',
  affected: '<= 5.8.3', patched: '5.8.4', link: `${LINK}${i}`,
}));

/** A run with one WordPress plugin finding that shows a Wordfence record. */
function wordpressRun() {
  const run = makeRun();
  run.modules_requested = ['security'];
  const [template] = run.findings.length > 0 ? run.findings : [/** @type {any} */ ({})];
  run.findings = [{
    ...template, id: 'f-wp-1', check_id: 'security.wordpress.plugin_vulnerable', module: 'security', title: 'WordPress plugin version listed as vulnerable',
    severity: 'critical', weight: 5, impact: 3, effort: 1, confidence: 'likely', status: 'fail', url: 'https://example.test/wp-content/plugins/contact-form-7/readme.txt',
    selector: 'plugin:contact-form-7', line: null, related_urls: [], fix: null, recommendation: 'Update the plugin.', doc_ref: 'https://www.wordfence.com/help/',
    detected_at: '2026-12-08T10:00:00.000Z', engine: 'code',
    evidence: {
      observed: {
        slug: 'contact-form-7', version: '5.8.3', copyright: [...NOTICES, NOTICES[0], 42, { notice: 'x', license: null, license_url: 'javascript:alert(1)' }],
        vulnerabilities: [...RECORDS, { title: 'No valid link', link: 'https://evil.example/' }],
      },
      detail: 'Version 5.8.3 is an installed version that Wordfence lists as vulnerable.',
    },
  }];
  return run;
}

test('a report that shows Wordfence records carries the attribution and each distinct notice and licence whole, in both formats', () => {
  const run = wordpressRun();
  assert.deepEqual(wordfenceNotices(run), [...NOTICES, { notice: 'x', license: null, license_url: null }], 'distinct entries, an unsafe address dropped');
  const section = buildReport(run).method.find((entry) => entry.label === 'Vulnerability data');
  assert.ok(section);
  assert.ok(section.text.startsWith(WORDFENCE_ATTRIBUTION));
  assert.ok(section.text.includes(DEFIANT_LICENSE), 'the Defiant licence, longer than 300 characters, is whole');
  assert.ok(section.text.includes(MITRE_LICENSE));
  assert.equal(section.text.split('Copyright 2012-2026 Defiant Inc.').length, 2, 'once per distinct notice');
  const markdown = renderMarkdown(run);
  const html = renderHtml(run);
  for (const output of [markdown, html]) {
    assert.match(output, /Wordfence Intelligence/);
    assert.match(output, /Copyright 1999-2026 The MITRE Corporation/);
    assert.ok(output.includes('End of the Defiant licence.'), 'the licence is not clipped');
    assert.doesNotMatch(output, /evil\.example/, 'a record without its wordfence.com link is not shown as a record');
  }
  // Every record is listed whole with its link, past the evidence clip.
  for (const record of RECORDS) {
    assert.ok(markdown.includes(`(${record.link})`), `Markdown links ${record.link}`);
    assert.ok(html.includes(`href="${record.link}"`), `HTML links ${record.link}`);
  }
  assert.match(markdown, /Wordfence records for `plugin:contact-form-7`:/);
  assert.match(markdown, /- \[Contact Form 7 &lt;= 5\.8\.3 - Record 5 with a long title that fills the evidence\]\(https:\/\/www\.wordfence\.com\/threat-intel\/vulnerabilities\/id\/abc-1235\) · CVE-2023-6445 · CVSS 9\.8 \(Critical\) · affected &lt;= 5\.8\.3 · patched: 5\.8\.4/);
});

test('a report without such findings has no attribution section', () => {
  const run = makeRun();
  run.modules_requested = ['security'];
  assert.equal(wordfenceNotices(run), null);
  assert.ok(!buildReport(run).method.some((entry) => entry.label === 'Vulnerability data'));
  assert.ok(buildReport(run).method.some((entry) => entry.label === 'How WordPress versions are compared'));
});
