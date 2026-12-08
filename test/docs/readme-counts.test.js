import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { allChecks } from '../../plugin/server/src/checks/registry.js';

test('the README reports the registered, scored and informational check counts', () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  const counts = /Runs (\d+) scripted checks(?:\*\*)? \((\d+) scored, (\d+) informational\)/.exec(readme);
  assert.ok(counts, 'Expected “Runs N scripted checks (S scored, I informational)” in README.md');

  const checks = allChecks();
  const scored = checks.filter((check) => check.weight > 0).length;
  const informational = checks.filter((check) => check.weight === 0).length;
  assert.equal(Number(counts[1]), checks.length, `README total should be ${checks.length}`);
  assert.equal(Number(counts[2]), scored, `README scored count should be ${scored}`);
  assert.equal(Number(counts[3]), informational, `README informational count should be ${informational}`);
});
