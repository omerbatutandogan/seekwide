// One audit of the site in site.js, in a process of its own so that speed.js
// can count its instructions. It goes through the product's own tools: a crawl,
// which extracts every page, audit_run with every module, and report_render,
// which writes the Markdown and the HTML report. The site is served from here
// too. Nothing waits between requests and nothing leaves this machine.
//
// Usage: node bench/speed-worker.js <empty folder for the crawl file and the run>

import path from 'node:path';

import { createCrawlManager } from '../plugin/server/src/crawl/manager.js';
import { createToolDeps } from '../plugin/server/src/deps.js';
import { createTools } from '../plugin/server/src/tools/index.js';
import { startServer } from './server.js';
import { buildSite } from './site.js';

const dir = process.argv[2];
const noWait = async () => {};
// Only the data folder is set: no API key, so no request to Google or Wordfence.
const deps = createToolDeps({ SEEKWIDE_DATA_DIR: path.join(dir, 'data') });
const tools = new Map(createTools({
  ...deps,
  crawlManager: createCrawlManager({ dataDir: path.join(dir, 'data'), sleep: noWait }),
  checkImageFiles: (urls, options) => deps.checkImageFiles(urls, { ...options, sleep: noWait }),
  fetchLlmsTxt: (origin, options) => deps.fetchLlmsTxt(origin, { ...options, sleep: noWait }),
  now: () => new Date('2026-12-01T09:00:00.000Z'),
  defaultProjectDir: () => dir,
}).map((tool) => [tool.name, tool.handler]));

/** @param {string} name @param {Record<string, unknown>} args @returns {Promise<any>} */
const call = async (name, args) => /** @type {(args: object) => unknown} */ (tools.get(name))(args);

let last = process.cpuUsage();
/** CPU seconds since the last call. */
function lap() {
  const { user, system } = process.cpuUsage(last);
  last = process.cpuUsage();
  return (user + system) / 1e6;
}

const site = buildSite();
const server = await startServer(site.routes);
lap();

const { job_id } = await call('crawl_start', { url: `${server.origin}/`, allow_localhost: true, max_pages: 300 });
let crawl;
do crawl = await call('crawl_status', { job_id, wait_seconds: 25 }); while (crawl.status === 'running');
// Less work done is not the same work done faster.
if (crawl.status !== 'done' || crawl.summary.truncated || crawl.summary.html_pages !== site.pages) {
  throw new Error(`The crawl of the ${site.pages} pages ended as ${JSON.stringify({ status: crawl.status, error: crawl.error, ...crawl.summary })}`);
}
const cpu_seconds = { crawl: lap(), checks: 0, report: 0 };

const audit = await call('audit_run', { job_id, check_outbound_links: false, check_core_web_vitals: false });
if (audit.totals.checks_failed_to_run > 0) throw new Error(`${audit.totals.checks_failed_to_run} checks failed to run: ${JSON.stringify(audit.skipped_checks.filter((/** @type {any} */ check) => check.status === 'error'))}`);
cpu_seconds.checks = lap();

const report = await call('report_render', {});
if (!(report.bytes.markdown > 0 && report.bytes.html > 0)) throw new Error('report_render did not write both reports');
cpu_seconds.report = lap();

await server.close();
process.stdout.write(`${JSON.stringify({ cpu_seconds, origin: server.origin, findings_file: audit.files.findings, checks_run: audit.totals.checks_run, report_bytes: report.bytes })}\n`);
