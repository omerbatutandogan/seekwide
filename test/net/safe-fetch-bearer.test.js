import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { gzipSync } from 'node:zlib';

import { safeFetch } from '../../plugin/server/src/net/safe-fetch.js';
import { startServer } from '../helpers/http-server.js';

/** A body of about 2 MiB that compresses well, with multi-byte characters. */
const BIG = `{${Array.from({ length: 20_000 }, (_, i) => `"r${i}": {"t": "écrit — ${'x'.repeat(80)}"}`).join(',')}}`;

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
before(async () => {
  server = await startServer({
    '/feed': { body: '{}' }, '/moved': { status: 302, redirect: '{origin}/feed' },
    '/big.gz': { headers: { 'content-encoding': 'gzip', 'content-type': 'application/json' }, body: gzipSync(Buffer.from(BIG)) },
  });
});
after(() => server.close());

test('a bearer key is sent in the Authorization header of that one request, and an Authorization header is still never passed on', async () => {
  await safeFetch(`${server.origin}/feed`, { allowLoopback: true, maxRedirects: 0, bearer: 'k-123' });
  await safeFetch(`${server.origin}/feed`, { allowLoopback: true, headers: { Authorization: 'Bearer smuggled' } });
  assert.deepEqual(server.requests.map((request) => request.headers.authorization), ['Bearer k-123', undefined]);
});

test('a bearer key needs maxRedirects 0 and https, and must fit in a header', async () => {
  await assert.rejects(safeFetch(`${server.origin}/moved`, { allowLoopback: true, bearer: 'k-123' }), /maxRedirects: 0/);
  await assert.rejects(safeFetch('http://feed.example/feed', { maxRedirects: 0, bearer: 'k-123' }), /only sent over https/);
  await assert.rejects(safeFetch(`${server.origin}/feed`, { allowLoopback: true, maxRedirects: 0, bearer: 'two words' }), /printable ASCII/);
  const moved = await safeFetch(`${server.origin}/moved`, { allowLoopback: true, maxRedirects: 0, bearer: 'k-123' });
  assert.equal(moved.status, 302, 'a redirect is returned, not followed, so the key reaches no other address');
});

test('a signal that fired ends the request as a cancelled connection_error, without throwing', async () => {
  const controller = new AbortController();
  controller.abort();
  const before = server.requests.length;
  const result = await safeFetch(`${server.origin}/feed`, { allowLoopback: true, signal: controller.signal });
  assert.equal(result.status, 0);
  assert.deepEqual(result.error, { code: 'connection_error', message: 'The request was cancelled' });
  assert.equal(server.requests.length, before, 'nothing was sent');
  await assert.rejects(safeFetch(`${server.origin}/feed`, { allowLoopback: true, signal: /** @type {any} */ ('no') }), /AbortSignal/);
});

test('onChunk streams the decompressed body: nothing is kept, and maxBytes caps what is passed on', async () => {
  /** @type {number[]} */
  const sizes = [];
  /** @type {Buffer[]} */
  const parts = [];
  const result = await safeFetch(`${server.origin}/big.gz`, {
    allowLoopback: true, maxBytes: 10 * 1024 * 1024,
    onChunk: (chunk, status) => {
      assert.equal(status, 200);
      sizes.push(chunk.length);
      parts.push(Buffer.from(chunk));
    },
  });
  assert.equal(result.error, null);
  assert.equal(result.body?.length, 0, 'the body is not kept');
  assert.equal(result.bytes, Buffer.byteLength(BIG));
  assert.ok(sizes.length > 10, 'many chunks');
  assert.ok(Math.max(...sizes) < 1024 * 1024, 'no chunk is the whole body');
  assert.equal(Buffer.concat(parts).toString('utf8'), BIG, 'decompressed, with multi-byte characters intact across chunks');

  let passed = 0;
  const capped = await safeFetch(`${server.origin}/big.gz`, { allowLoopback: true, maxBytes: 100_000, onChunk: (chunk) => { passed += chunk.length; } });
  assert.equal(capped.truncated, true);
  assert.equal(passed, 100_000);
  assert.equal(capped.bytes, 100_000);

  const stopped = await safeFetch(`${server.origin}/big.gz`, { allowLoopback: true, onChunk: () => { throw new Error('enough'); } });
  assert.equal(stopped.error?.code, 'body_error');
  assert.match(String(stopped.error?.message), /enough/);
  const plain = await safeFetch(`${server.origin}/big.gz`, { allowLoopback: true, maxBytes: 10 * 1024 * 1024 });
  assert.equal(plain.body?.toString('utf8'), BIG, 'without onChunk the body is kept as before');
});
