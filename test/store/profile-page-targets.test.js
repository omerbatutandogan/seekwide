// The profile's page_targets: the search a page is meant for (rule set 0.3.6).

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { normalizeProfile } from '../../plugin/server/src/store/profile-validate.js';
import { readProfile, writeProfile } from '../../plugin/server/src/store/profile.js';

const BASE = { site_url: 'https://example.com', brand: { name: 'Acme' } };

/** @param {unknown} pageTargets */
const fields = (pageTargets) => normalizeProfile({ ...BASE, page_targets: pageTargets }).errors.map((error) => error.field);

test('page_targets are normalized: the URL as site_url is, the query with hidden characters removed and whitespace collapsed, each once', () => {
  const { profile, errors } = normalizeProfile({
    ...BASE,
    page_targets: [
      { url: 'HTTPS://Example.com/Pricing?utm_source=x#plans', query: '  pricing \n plans ' },
      { url: 'https://example.com/pricing', query: 'pricing plans' },
      { url: 'https://example.com/blog', query: 'cold‮ brew\u{E0041} coffee' },
    ],
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(profile?.page_targets, [
    { url: 'https://example.com/Pricing', query: 'pricing plans' },
    { url: 'https://example.com/pricing', query: 'pricing plans' },
    { url: 'https://example.com/blog', query: 'cold brew coffee' },
  ]);
  assert.equal(normalizeProfile({ ...BASE, page_targets: [{ url: 'https://example.com/a', query: 'x' }, { url: 'https://example.com/a', query: ' x ' }] }).profile?.page_targets?.length, 1, 'the same entry named twice is kept once');
});

test('page_targets refuse too many entries, a bad URL, an empty or long query and unknown fields, naming the field and never the value', () => {
  const many = Array.from({ length: 51 }, (_, i) => ({ url: `https://example.com/p${i}`, query: `query ${i}` }));
  assert.deepEqual(fields(many), ['page_targets']);
  assert.deepEqual(fields('https://example.com'), ['page_targets']);
  assert.deepEqual(fields([{ url: 'javascript:alert(1)', query: 'x' }]), ['page_targets[0].url']);
  assert.deepEqual(fields([{ url: '/pricing', query: 'x' }]), ['page_targets[0].url'], 'a relative URL is refused');
  assert.deepEqual(fields([{ url: 'https://example.com/', query: '   ' }]), ['page_targets[0].query']);
  assert.deepEqual(fields([{ url: 'https://example.com/', query: 'q'.repeat(101) }]), ['page_targets[0].query']);
  assert.deepEqual(fields([{ url: 'https://example.com/', query: 'a\u0007b' }]), ['page_targets[0].query']);
  assert.deepEqual(fields([{ url: 'https://example.com/', query: 'ok', secret: 'x' }]), ['page_targets[0].secret']);
  assert.deepEqual(fields(['pricing']), ['page_targets[0]']);
  const message = JSON.stringify(normalizeProfile({ ...BASE, page_targets: [{ url: 'javascript:SECRET', query: 'SECRET'.repeat(30) }] }).errors);
  assert.ok(!message.includes('SECRET'), message);
  assert.equal(normalizeProfile({ ...BASE, page_targets: [{ url: 'https://example.com/', query: 'q'.repeat(100) }] }).errors.length, 0);
});

test('page_targets are saved and read back with the profile', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-targets-'));
  try {
    const saved = await writeProfile(root, { ...BASE, page_targets: [{ url: 'https://example.com/pricing', query: 'Pricing plans' }] }, new Date('2026-12-13T00:00:00.000Z'));
    assert.deepEqual(saved.page_targets, [{ url: 'https://example.com/pricing', query: 'Pricing plans' }]);
    assert.deepEqual((await readProfile(root))?.page_targets, saved.page_targets);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
