import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { NOW, makeDeps, toolNamed } from './fakes.js';
import { makeFinding, makeRun } from '../helpers/run-factory.js';

/** @param {ReturnType<typeof makeDeps>} fake @param {string} name */
const tool = (fake, name) => toolNamed(createTools(fake.deps), name);

const about = makeFinding({ url: 'https://example.test/about' });
const contact = makeFinding({ url: 'https://example.test/contact' });
const first = makeRun({ run_id: 'run-1', findings: [about, contact] });
const second = makeRun({ run_id: 'run-2', findings: [about] });

describe('plan_get', () => {
  it('reports an empty plan when none was saved', async () => {
    const result = await tool(makeDeps({ runs: [first] }), 'plan_get').handler({});
    assert.equal(result.exists, false);
    assert.deepEqual(result.items, []);
    assert.equal(result.newest_run_id, 'run-1');
    assert.match(result._note, /Call an item fixed only when measured is closed/);
  });
});

describe('plan_update', () => {
  it('adds findings from a run with the fields of the run, and the next run measures them', async () => {
    const fake = makeDeps({ runs: [first] });
    const added = await tool(fake, 'plan_update').handler({ add: { finding_ids: [about.id, contact.id, about.id] } });
    assert.deepEqual(added.items.map((/** @type {any} */ i) => [i.finding_id, i.url, i.status, i.added_run_id, i.measured]), [
      [about.id, about.url, 'todo', 'run-1', 'not_rechecked'], [contact.id, contact.url, 'todo', 'run-1', 'not_rechecked'],
    ]);
    assert.equal(added.items[0].added_at, NOW.toISOString());
    const later = makeDeps({ runs: [first, second], plan: { schema_version: 1, items: added.items.map(({ measured, measured_reason, ...item }) => item), updated_at: NOW.toISOString() } });
    const shown = await tool(later, 'plan_get').handler({});
    assert.deepEqual(shown.items.map((/** @type {any} */ i) => i.measured), ['open', 'closed']);
    assert.deepEqual(shown.counts.measured, { open: 1, closed: 1, not_verified: 0, not_rechecked: 0 });
  });

  it('sets the status and note the user gave, keeps an item added twice once, and removes and clears', async () => {
    const fake = makeDeps({ runs: [first] });
    const update = tool(fake, 'plan_update');
    await update.handler({ add: { finding_ids: [about.id, contact.id] } });
    const set = await update.handler({ add: { finding_ids: [about.id] }, set: [{ finding_id: about.id, status: 'done', note: '  Changed   in the theme. ' }, { finding_id: contact.id, status: 'skipped' }] });
    assert.deepEqual(set.items.map((/** @type {any} */ i) => [i.status, i.note]), [['done', 'Changed in the theme.'], ['skipped', null]]);
    assert.deepEqual(set.counts.status, { todo: 0, in_progress: 0, done: 1, skipped: 1 });
    const cleared = await update.handler({ set: [{ finding_id: about.id, note: null }], remove: [contact.id] });
    assert.deepEqual(cleared.items.map((/** @type {any} */ i) => [i.finding_id, i.note]), [[about.id, null]]);
    assert.deepEqual((await update.handler({ clear: true })).items, []);
  });

  it('refuses ids that are not in the run or the plan, and changes nothing', async () => {
    const fake = makeDeps({ runs: [first] });
    const update = tool(fake, 'plan_update');
    await assert.rejects(update.handler({ add: { finding_ids: ['0123456789abcdef'] } }), (error) => error instanceof ToolError && /not findings of run run-1/.test(error.message));
    await assert.rejects(update.handler({ set: [{ finding_id: about.id, status: 'done' }] }), (error) => error instanceof ToolError && /is not in the plan/.test(error.message));
    await assert.rejects(update.handler({ remove: [about.id] }), (error) => error instanceof ToolError && /not in the plan/.test(error.message));
    assert.equal(fake.calls.writePlan, undefined);
  });
});
