/** @import { CheckDef } from '../../types.js' */

import { accessChecks } from './access.js';
import { agentChecks } from './agent.js';
import { contentChecks } from './content.js';
import { entityChecks } from './entity.js';
import { groupChecks } from './groups.js';
import { snippetChecks } from './snippet.js';
import { trainingChecks } from './training.js';

/**
 * The ai module, honest AI access and readiness: which AI crawlers robots.txt
 * lets in and how their own groups stand to the general one, the training and grounding preferences the site states, whether
 * its pages may be quoted in AI answers, and what a crawler that runs no
 * script sees, whether the site says who is behind it, and whether agents can name its buttons. Shown as a count, never as a score. Defined in `docs/CHECKS-SPEC.md`.
 * @type {CheckDef[]}
 */
export const checks = [
  ...accessChecks,
  ...trainingChecks,
  ...groupChecks,
  ...snippetChecks,
  ...contentChecks,
  ...entityChecks,
  ...agentChecks,
];
