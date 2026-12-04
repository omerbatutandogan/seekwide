import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { allChecks } from '../../plugin/server/src/checks/registry.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { makeDeps, toolNamed } from './fakes.js';

const fake = makeDeps();
const info = toolNamed(createTools({ ...fake.deps, checks: allChecks() }), 'check_info');

describe('check_info', () => {
  it('returns the definition of each check asked for, once, without its code', async () => {
    const result = await info.handler({ check_ids: ['seo.title.missing', 'links.internal.broken', 'seo.title.missing'] });
    assert.deepEqual(result.checks.map((/** @type {any} */ c) => c.id), ['seo.title.missing', 'links.internal.broken']);
    const title = allChecks().find((check) => check.id === 'seo.title.missing');
    assert.deepEqual(result.checks[0], {
      id: title?.id, module: title?.module, title: title?.title, description: title?.description, severity: title?.severity, weight: title?.weight,
      impact: title?.impact, effort: title?.effort, confidence: title?.confidence, scope: title?.scope, doc_ref: title?.doc_ref,
      last_verified: title?.last_verified, recommendation: title?.recommendation,
    });
    assert.equal('run' in result.checks[0], false);
  });

  it('names the score group of a check that counts toward another score', async () => {
    const grouped = allChecks().find((check) => check.score_group !== undefined);
    assert.ok(grouped);
    const result = await info.handler({ check_ids: [grouped.id] });
    assert.equal(result.checks[0].score_group, grouped.score_group);
  });

  it('refuses ids that are not checks, and an empty list', async () => {
    await assert.rejects(info.handler({ check_ids: ['seo.title.missing', 'seo.made.up'] }), (error) => error instanceof ToolError && /1 of the check ids are not checks/.test(error.message) && error.message.includes('"seo.made.up"'));
    await assert.rejects(info.handler({ check_ids: [] }), ToolError);
  });
});
