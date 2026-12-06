// End to end for the sharing images of a local site told its deployed address:
// crawl a synthetic local site with the real crawler and site_url, audit it
// with the real check of sharing images, and see that an og:image at the
// deployed address is requested at the same path on the local server, that
// the finding names the image as the page wrote it, and that the notes and the
// report say why the other images were not checked. Nothing is sent to the
// deployed address or to any other host.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { allChecks } from '../../plugin/server/src/checks/registry.js';
import { createCrawlManager } from '../../plugin/server/src/crawl/manager.js';
import { checkImageFiles } from '../../plugin/server/src/net/image-check.js';
import { safeFetch } from '../../plugin/server/src/net/safe-fetch.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { buildReport } from '../../plugin/server/src/report/model.js';
import * as store from '../../plugin/server/src/store/index.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { startServer } from '../helpers/http-server.js';

/** @import { ToolDef } from '../../plugin/server/src/mcp/stdio.js' */

const DEPLOYED = 'https://www.deployed-cafe.example';

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
/** @type {string} */
let tmp;
/** @type {ToolDef[]} */
let tools;
/** Every URL the crawl or a check asked safeFetch for. */
const sent = /** @type {string[]} */ ([]);
/** @type {any} */
let audit;
/** @type {any} */
let saved;

/** safeFetch that records every URL and refuses any address off this machine. */
const logged = /** @type {typeof safeFetch} */ (async (url, options) => {
  sent.push(url);
  if (url.startsWith(server.origin)) return safeFetch(url, options);
  return {
    url, finalUrl: url, status: 0, headers: {}, headerLines: {}, redirectChain: [], body: null, truncated: false, bytes: 0, elapsedMs: 0,
    error: { code: 'blocked_address', message: 'Not on this machine (test guard).' },
  };
});

/** A 100 × 100 PNG: the first bytes for a ranged GET, with the total size. */
function smallPng() {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'ascii');
  head.writeUInt32BE(100, 16);
  head.writeUInt32BE(100, 20);
  return (/** @type {import('node:http').IncomingMessage} */ req, /** @type {import('node:http').ServerResponse} */ res) => {
    res.writeHead(206, { 'content-type': 'image/png', 'content-range': `bytes 0-${head.length - 1}/2000`, 'content-length': String(head.length) });
    res.end(req.method === 'HEAD' ? undefined : head);
  };
}

/** @param {string} pathname @param {string} image */
const page = (pathname, image) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Deployed cafe</title>' +
    `<link rel="canonical" href="${DEPLOYED}${pathname}"><meta property="og:title" content="A page"><meta property="og:type" content="website">` +
    `<meta property="og:url" content="${DEPLOYED}${pathname}"><meta property="og:description" content="What the page is about.">` +
    `<meta property="og:image" content="${image}"><meta property="og:image:alt" content="A drawing"></head>` +
    '<body><h1>Page</h1><p>Text.</p><a href="/">Home</a> <a href="/apex">Apex</a> <a href="/cdn">CDN</a></body></html>',
});

/** @param {string} name @param {Record<string, unknown>} [args] */
async function call(name, args = {}) {
  const tool = tools.find((t) => t.name === name);
  assert.ok(tool, `tool ${name}`);
  return /** @type {any} */ (await tool.handler(args));
}

before(async () => {
  server = await startServer({
    '/robots.txt': { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nAllow: /\n' },
    // At the deployed address the crawl was told: requested at the same path on the local server.
    '/': page('/', `${DEPLOYED}/img/share.png`),
    // On the deployed host name without www: not exactly that address, so not read as local.
    '/apex': page('/apex', 'https://deployed-cafe.example/img/apex.png'),
    // On another host: a local audit never requests it.
    '/cdn': page('/cdn', 'https://cdn.other-host.example/c.png'),
    '/img/share.png': smallPng(),
  });
  tmp = await mkdtemp(path.join(os.tmpdir(), 'seekwide-sharing-deployed-'));
  const projectDir = path.join(tmp, 'project');
  await mkdir(projectDir);
  tools = createTools({
    crawlManager: createCrawlManager({ dataDir: path.join(tmp, 'data'), sleep: async () => {}, fetch: logged }),
    checks: allChecks(),
    ...store,
    renderMarkdown,
    renderHtml,
    checkExternalLinks: async () => new Map(),
    checkImageFiles: (urls, options) => checkImageFiles(urls, { ...options, sleep: async () => {}, fetch: logged }),
    fetchAppFiles: async () => { throw new Error('not used'); },
    fetchLlmsTxt: async () => { throw new Error('not used'); },
    measureVitals: async () => { throw new Error('not used'); },
    loadProjectSources: async () => { throw new Error('not used'); },
    attachSources: async () => { throw new Error('not used'); },
    now: () => new Date('2026-12-06T10:00:00.000Z'),
    defaultProjectDir: () => projectDir,
    env: {},
  });
  const started = await call('crawl_start', { url: `${server.origin}/`, allow_localhost: true, site_url: DEPLOYED });
  let status = await call('crawl_status', { job_id: started.job_id, wait_seconds: 25 });
  while (status.status === 'running') status = await call('crawl_status', { job_id: started.job_id, wait_seconds: 25 });
  audit = await call('audit_run', { job_id: started.job_id, modules: ['smo'], check_core_web_vitals: false });
  saved = await store.loadRun(projectDir, audit.run_id);
});

after(async () => {
  await server.close();
  await rm(tmp, { recursive: true, force: true });
});

test('an og:image at the deployed address is requested at the same path on the local server, and nothing leaves this machine', () => {
  const imageHits = server.requests.filter((request) => request.url.startsWith('/img/'));
  assert.deepEqual(imageHits.map((request) => [request.method, request.url, request.headers.range]), [['GET', '/img/share.png', 'bytes=0-65535']]);
  assert.deepEqual(sent.filter((url) => !url.startsWith(server.origin)), [], 'no request to the deployed address or the other host');
  assert.deepEqual(saved.social_images, {
    images: 3, selected: 1, outcomes: { ok: 1 }, sized: 1, local: true, localized: 1, not_chosen: { deployed_unmapped: 1, not_local: 1 },
  });
});

test('the finding names the image as the page wrote it and the local address it was checked at', () => {
  const small = saved.findings.filter((/** @type {any} */ finding) => finding.check_id === 'smo.og.image_too_small');
  assert.equal(small.length, 1);
  assert.equal(small[0].url, `${server.origin}/`);
  assert.equal(small[0].evidence.observed.image, `${DEPLOYED}/img/share.png`);
  assert.equal(small[0].evidence.observed.checked_at, `${server.origin}/img/share.png`);
  assert.match(small[0].evidence.detail, /checked at the same path on the local server/);
});

test('the notes and the report say why the other sharing images were not checked', () => {
  const note = audit.notes.find((/** @type {string} */ text) => text.startsWith('Sharing images: '));
  assert.ok(note, JSON.stringify(audit.notes));
  assert.match(note, /1 image named at the deployed address was requested at the same path on the local server\./);
  assert.match(note, /Not chosen: 1 on the host name of the deployed address but not on exactly that address .*; 1 on another address than the site on this machine/);
  const row = buildReport(saved).scope.find((entry) => entry.label === 'Sharing images')?.value ?? '';
  assert.match(row, /^1 of 3 distinct sharing images checked .*; 1 answered, and the pixel size of 1 was read from the file\. 1 image named at the deployed address/);
  assert.match(row, /Not chosen: 1 on the host name of the deployed address/);
});
