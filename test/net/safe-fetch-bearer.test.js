import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { safeFetch } from '../../plugin/server/src/net/safe-fetch.js';
import { startServer } from '../helpers/http-server.js';

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
before(async () => {
  server = await startServer({ '/feed': { body: '{}' }, '/moved': { status: 302, redirect: '{origin}/feed' } });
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
