import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRecordSplitter } from '../../plugin/server/src/util/json-records.js';

/**
 * Split a document given in chunks; the records come back parsed.
 * @param {Buffer[]} chunks
 */
function split(chunks, maxRecordBytes = 1024 * 1024) {
  /** @type {unknown[]} */
  const records = [];
  const splitter = createRecordSplitter({ maxRecordBytes, onRecord: (bytes) => records.push(JSON.parse(bytes.toString('utf8'))) });
  for (const chunk of chunks) splitter.write(chunk);
  splitter.end();
  return { records, error: splitter.error, stats: splitter.stats };
}

/** Every way of cutting the document in two, three pieces at a time. @param {string} text */
function everySplit(text) {
  const bytes = Buffer.from(text, 'utf8');
  const results = [];
  for (let a = 0; a <= bytes.length; a += 1) {
    for (let b = a; b <= bytes.length; b += Math.max(1, Math.floor(bytes.length / 7))) {
      results.push(split([bytes.subarray(0, a), bytes.subarray(a, b), bytes.subarray(b)]));
    }
  }
  return results;
}

const FEED = {
  'id-1': { id: 'id-1', title: 'Braces } { ] [ and "quotes" and \\ in a string', software: [{ slug: 'a', ranges: { x: { from: '*' } } }] },
  'id-2': { id: 'id-2', title: 'Ünïcödé — 漏洞 🛡️ split across chunks', nested: [[{ deep: { deeper: [1, 2, { x: '}' }] } }]] },
  'id-3': { id: 'id-3', title: 'Escaped \u0000 control and   separator', empty: {} },
};
const TEXT = `﻿  ${JSON.stringify(FEED, null, 1)}\n`;

test('every cut of a small feed, through strings, escapes, braces in strings and multi-byte characters, gives the same records', () => {
  const expected = Object.values(FEED);
  for (const result of everySplit(TEXT)) {
    assert.equal(result.error, null);
    assert.deepEqual(result.records, expected);
  }
  // One byte at a time, too.
  const bytes = Buffer.from(TEXT, 'utf8');
  const single = split([...bytes].map((byte) => Buffer.from([byte])));
  assert.deepEqual(single.records, expected);
});

test('plain values between records are passed over; arrays count as records for the consumer to judge', () => {
  const result = split([Buffer.from('{"count": 3, "name": "x", "ok": true, "none": null, "a": {"id": "a"}, "list": [1]}')]);
  assert.equal(result.error, null);
  assert.deepEqual(result.records, [{ id: 'a' }, [1]]);
});

test('a document that is not one object, or has anything after it, is not the feed', () => {
  assert.equal(split([Buffer.from('[{"id": "a"}]')]).error, 'not_object');
  assert.equal(split([Buffer.from('<html>')]).error, 'not_object');
  assert.equal(split([Buffer.from('')]).error, 'not_object');
  assert.equal(split([Buffer.from('{"a": {"id": "a"}} trailing')]).error, 'malformed');
  assert.equal(split([Buffer.from('{"a": <b>}')]).error, 'malformed');
  assert.equal(split([Buffer.from('{"a": {"id": "a"}]')]).error, 'malformed', 'the object closed by a bracket');
});

test('a stream that ends inside the object is truncated, never a partial feed', () => {
  const cut = split([Buffer.from('{"a": {"id": "a"}, "b": {"id": ')]);
  assert.equal(cut.error, 'truncated');
  assert.equal(split([Buffer.from('{"a": "unterminated')]).error, 'truncated');
});

test('a record larger than the limit is skipped and counted; only one record is held, never the document', () => {
  const big = { id: 'big', text: 'x'.repeat(5000) };
  const small = Array.from({ length: 50 }, (_, i) => [`s${i}`, { id: `s${i}`, text: 'y'.repeat(200) }]);
  const document = Buffer.from(JSON.stringify({ ...Object.fromEntries(small.slice(0, 25)), big, ...Object.fromEntries(small.slice(25)) }));
  const chunks = [];
  for (let at = 0; at < document.length; at += 97) chunks.push(document.subarray(at, at + 97));
  const result = split(chunks, 1024);
  assert.equal(result.error, null);
  assert.equal(result.records.length, 50);
  assert.equal(result.stats.skipped, 1);
  assert.equal(result.stats.records, 50);
  assert.ok(result.stats.maxHeld <= 1024, `held at most one record's bytes (${result.stats.maxHeld})`);
  assert.ok(result.stats.maxHeld < document.length / 10, 'far less than the document');
});
