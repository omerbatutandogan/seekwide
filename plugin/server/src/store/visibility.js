// AI answer samples under `.seekwide/ai-visibility/`: the prompt sets a dry
// run saved (`prompt-sets/<id>.json`) and the runs (`runs/<run id>.json`).
// File names are built from a content hash or the clock, never from an
// argument, and every file is checked when it is read back.

/** @import { VisibilityRun } from '../visibility/record.js' */

import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanPrompts, promptSetId, PROMPT_LIMITS } from '../visibility/prompts.js';
import { VISIBILITY_SCHEMA_VERSION, visibilityRunProblem } from '../visibility/record.js';
import { siteKey } from '../util/profile-site.js';
import { storeError } from './errors.js';
import { assertRealDir, makeRealDirs, readStoreFile, writeFileAtomic } from './fs-util.js';
import { ensureProject, projectPaths } from './project.js';

const RUN_BYTES = 20 * 1024 * 1024;
const SET_BYTES = 256 * 1024;
const SET_ID = /^[0-9a-f]{16}$/;
const RUN_FILE = /^(\d{8}-\d{6}-openai(?:-\d{1,3})?)\.json$/;

/**
 * @typedef {Object} PromptSet
 * @property {1} schema_version
 * @property {string} id
 * @property {string} created_at
 * @property {'profile'|'arguments'} source
 * @property {string[]} prompts
 */

/** @param {string} projectDir */
function visibilityPaths(projectDir) {
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'ai-visibility');
  return { paths, dir, sets: path.join(dir, 'prompt-sets'), runs: path.join(dir, 'runs') };
}

/**
 * Whether the prompts are exactly what `cleanPrompts` makes of them: a set
 * that came with a repository is held to the rules a dry run applies.
 * @param {string[]} prompts
 */
function isClean(prompts) {
  try {
    const clean = cleanPrompts(prompts);
    return clean.length === prompts.length && clean.every((prompt, index) => prompt === prompts[index]);
  } catch {
    return false;
  }
}

/**
 * Run file names, newest first: by time stamp, then by the counter a second run in the same second gets.
 * @param {string} a
 * @param {string} b
 */
function newestFirst(a, b) {
  const order = (/** @type {string} */ name) => {
    const [, stamp, counter] = /** @type {RegExpExecArray} */ (/^(\d{8}-\d{6})-openai(?:-(\d+))?\.json$/.exec(name));
    return { stamp, counter: counter === undefined ? 1 : Number(counter) };
  };
  const x = order(a);
  const y = order(b);
  return x.stamp === y.stamp ? y.counter - x.counter : (x.stamp < y.stamp ? 1 : -1);
}

/**
 * @param {unknown} value
 * @returns {string|null}  The first problem of a stored prompt set, or null.
 */
function promptSetProblem(value) {
  const v = /** @type {Record<string, unknown>} */ (value);
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return 'fields';
  if (Object.keys(v).length !== 5 || v.schema_version !== VISIBILITY_SCHEMA_VERSION) return 'schema_version';
  if (v.source !== 'profile' && v.source !== 'arguments') return 'source';
  if (typeof v.created_at !== 'string' || v.created_at.length > 30) return 'created_at';
  const prompts = v.prompts;
  if (!Array.isArray(prompts) || prompts.length === 0 || prompts.length > PROMPT_LIMITS.maxPrompts || !prompts.every((p) => typeof p === 'string' && p.length <= PROMPT_LIMITS.maxChars)) return 'prompts';
  if (v.id !== promptSetId(prompts)) return 'id';
  if (!isClean(prompts)) return 'prompts';
  return null;
}

/**
 * Save a prompt set under its id. Saving the same prompts again rewrites the same file.
 * @param {string} projectDir
 * @param {{prompts: string[], source: 'profile'|'arguments', created_at: string}} input  Cleaned prompts.
 * @returns {Promise<{set: PromptSet, relative: string}>}
 */
export async function savePromptSet(projectDir, input) {
  const { paths, dir, sets } = visibilityPaths(projectDir);
  /** @type {PromptSet} */
  const set = { schema_version: VISIBILITY_SCHEMA_VERSION, id: promptSetId(input.prompts), created_at: input.created_at, source: input.source, prompts: input.prompts };
  if (promptSetProblem(set) !== null) throw new TypeError('savePromptSet needs cleaned prompts.');
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir, sets], paths.projectDir);
  const file = path.join(sets, `${set.id}.json`);
  await writeFileAtomic(file, `${JSON.stringify(set, null, 2)}\n`);
  return { set, relative: path.relative(paths.projectDir, file) };
}

/**
 * The saved prompt set with this id, or null when there is none.
 * Throws `IMPORT_CORRUPT` for a file that is not one this version wrote for that id.
 * @param {string} projectDir
 * @param {string} id
 * @returns {Promise<PromptSet|null>}
 */
export async function loadPromptSet(projectDir, id) {
  if (!SET_ID.test(id)) return null;
  const { paths, dir, sets } = visibilityPaths(projectDir);
  for (const folder of [paths.root, dir, sets]) if (!(await assertRealDir(folder, paths.projectDir))) return null;
  const file = path.join(sets, `${id}.json`);
  const value = await readJson(file, SET_BYTES, paths.projectDir);
  if (value === undefined) return null;
  const problem = promptSetProblem(value);
  if (problem !== null) throw storeError('IMPORT_CORRUPT', `The prompt set ${path.relative(paths.projectDir, file)} is damaged or was not written by Seekwide: ${problem}.`);
  return /** @type {PromptSet} */ (value);
}

/**
 * @param {string} file
 * @param {number} maxBytes
 * @param {string} projectDir
 * @returns {Promise<unknown>}  undefined when the file does not exist.
 */
async function readJson(file, maxBytes, projectDir) {
  let text;
  try {
    text = await readStoreFile(file, maxBytes, projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return undefined;
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    throw storeError('IMPORT_CORRUPT', `${path.relative(projectDir, file)} is damaged or was not written by Seekwide: it is not JSON.`);
  }
}

/**
 * A new run id for a sample started at `date`: `YYYYMMDD-HHMMSS-openai` in UTC,
 * with `-2` and on when a run of that second exists. Creates the runs folder.
 * @param {string} projectDir
 * @param {Date} date
 * @returns {Promise<string>}
 */
export async function newVisibilityRunId(projectDir, date) {
  const { paths, dir, runs } = visibilityPaths(projectDir);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir, runs], paths.projectDir);
  const stamp = date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const existing = new Set(await fs.readdir(runs));
  for (let n = 1; n < 1000; n += 1) {
    const id = n === 1 ? `${stamp}-openai` : `${stamp}-openai-${n}`;
    if (!existing.has(`${id}.json`)) return id;
  }
  throw storeError('STORE_FULL', 'Too many AI answer samples were started in one second.');
}

/**
 * Write a run record, replacing the earlier state of the same run atomically.
 * Throws `IMPORT_INVALID` for a record this version would not read back, and
 * `IMPORT_TOO_LARGE` beyond 20 MB.
 * @param {string} projectDir
 * @param {VisibilityRun} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveVisibilityRun(projectDir, record) {
  const problem = visibilityRunProblem(record);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The AI answer sample could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > RUN_BYTES) throw storeError('IMPORT_TOO_LARGE', 'The AI answer sample would take more than 20 MB, the most Seekwide stores.');
  const { paths, dir, runs } = visibilityPaths(projectDir);
  await makeRealDirs([paths.root, dir, runs], paths.projectDir);
  const file = path.join(runs, `${record.run_id}.json`);
  await writeFileAtomic(file, text);
  return { file, relative: path.relative(paths.projectDir, file) };
}

/**
 * The newest saved run whose `site_url` is on the host of `siteUrl` (`siteKey`),
 * newest by run id, and how many run files could not be read (they are skipped).
 * @param {string} projectDir
 * @param {string} siteUrl
 * @returns {Promise<{record: VisibilityRun|null, unreadable: number}>}
 */
export async function latestVisibilityRun(projectDir, siteUrl) {
  const { paths, dir, runs } = visibilityPaths(projectDir);
  for (const folder of [paths.root, dir, runs]) if (!(await assertRealDir(folder, paths.projectDir))) return { record: null, unreadable: 0 };
  const key = siteKey(siteUrl);
  const names = (await fs.readdir(runs)).filter((name) => RUN_FILE.test(name)).sort(newestFirst);
  let unreadable = 0;
  for (const name of names) {
    let value;
    try {
      value = await readJson(path.join(runs, name), RUN_BYTES, paths.projectDir);
    } catch (error) {
      const code = /** @type {{code?: unknown}} */ (error).code;
      if (code !== 'IMPORT_CORRUPT' && code !== 'STORE_FILE_TOO_LARGE' && code !== 'UNSAFE_STORE') throw error;
      unreadable += 1;
      continue;
    }
    if (value === undefined) continue;
    if (visibilityRunProblem(value) !== null || /** @type {VisibilityRun} */ (value).run_id !== /** @type {RegExpExecArray} */ (RUN_FILE.exec(name))[1]) {
      unreadable += 1;
      continue;
    }
    const record = /** @type {VisibilityRun} */ (value);
    if (key !== null && siteKey(record.site_url) === key) return { record, unreadable };
  }
  return { record: null, unreadable };
}
