/** @import { CheckDef } from '../../types.js' */

import { contentChecks } from './content.js';
import { embedChecks } from './embeds.js';
import { headerChecks } from './headers.js';
import { hiddenChecks } from './hidden.js';
import { wordpressChecks } from './wordpress.js';

/**
 * The security module: signs, measurable from outside, that a site was hacked
 * or misused, the security headers of its start page, and WordPress core,
 * plugins and themes in versions Wordfence Intelligence lists as vulnerable. Defined in
 * `docs/CHECKS-SPEC.md`.
 * @type {CheckDef[]}
 */
export const checks = [
  ...hiddenChecks,
  ...contentChecks,
  ...embedChecks,
  ...headerChecks,
  ...wordpressChecks,
];
