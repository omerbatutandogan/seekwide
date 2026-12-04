// check_info: what a check looks at, why, how much it counts and the official page it rests on, from the check's own
// definition, so an explanation of a finding starts from the rule rather than from memory.

/** @import { ToolDef } from '../mcp/stdio.js' */
/** @import { ToolDeps } from './index.js' */

import { ToolError } from '../mcp/stdio.js';

const MAX_IDS = 20;

/**
 * @param {ToolDeps} deps
 * @returns {ToolDef[]}
 */
export function checkTools(deps) {
  return [
    {
      name: 'check_info',
      title: 'Describe checks',
      description:
        'Return the definition of one or more checks by id (the check_id of a finding): title, what it looks at and why, severity, weight in the score, ' +
        'impact and effort (1 to 3), confidence, whether it is about a page or the site, the official documentation it is based on (doc_ref) and the date that ' +
        'page was last read (last_verified), and the recommendation. Use it to explain a finding from its rule. Reads no run and sends nothing.',
      inputSchema: {
        type: 'object',
        properties: {
          check_ids: { type: 'array', items: { type: 'string', maxLength: 200 }, maxItems: MAX_IDS, description: 'Exact check ids, for example seo.title.missing.' },
        },
        required: ['check_ids'],
        additionalProperties: false,
      },
      async handler(args) {
        const ids = [...new Set(/** @type {string[]} */ (args.check_ids))];
        if (ids.length === 0) throw new ToolError('Pass at least one check id, such as the check_id of a finding.');
        const byId = new Map(deps.checks.map((check) => [check.id, check]));
        const unknown = ids.filter((id) => !byId.has(id));
        if (unknown.length > 0) {
          throw new ToolError(`${unknown.length} of the check ids are not checks of this version: ${unknown.slice(0, 5).map((id) => JSON.stringify(id.slice(0, 100))).join(', ')}. Take them from the check_id of a finding.`);
        }
        return {
          checks: ids.map((id) => {
            const check = /** @type {import('../types.js').CheckDef} */ (byId.get(id));
            return {
              id: check.id, module: check.module, title: check.title, description: check.description, severity: check.severity, weight: check.weight,
              impact: check.impact, effort: check.effort, confidence: check.confidence, scope: check.scope, doc_ref: check.doc_ref,
              last_verified: check.last_verified, recommendation: check.recommendation,
              ...(check.score_group ? { score_group: check.score_group } : {}),
            };
          }),
          _note: 'A weight of 0 means the check never changes a score. doc_ref is the page the rule is based on; it was last read on last_verified.',
        };
      },
    },
  ];
}
