import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SNAPSHOT_FILE, captureSurface } from '../scripts/claude-code-surface.js';

// The recorded evals embed what Claude Code sees of Seekwide (the handshake,
// the tool list, tool results, skills and references), and re-recording them
// costs money. Work for other clients must leave all of it as it is. If this
// test fails and the change was not meant for Claude Code, undo it; if it was,
// run `node scripts/claude-code-surface.js --write` and say so in the pull request.
test('what Claude Code sees of Seekwide is unchanged', async () => {
  const expected = JSON.parse(readFileSync(SNAPSHOT_FILE, 'utf8'));
  const actual = await captureSurface();
  assert.deepEqual(actual, expected);
});
