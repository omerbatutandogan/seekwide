// Imported search data under `.seekwide/imports/`: one file per source, which
// the next import from that source replaces. The file names are fixed, so
// nothing from an export or an argument becomes part of a path.

/** @import { ImportSource, PageImport, PageImports, SearchImport } from '../imports/parse.js' */
/** @import { LogImport } from '../logs/record.js' */
/** @import { AiImport } from '../imports/ai-record.js' */
/** @import { AiSource } from '../imports/ai-data.js' */
/** @import { LinkImport } from '../imports/links-record.js' */
/** @import { LinkSource } from '../imports/links-data.js' */
/** @import { ReviewImport } from '../imports/reviews-record.js' */
/** @import { ReviewSource } from '../imports/reviews-data.js' */
/** @import { YoutubeImport } from '../imports/youtube-record.js' */
/** @import { YoutubeSource } from '../imports/youtube-data.js' */
/** @import { SocialImport } from '../imports/social-record.js' */
/** @import { SocialSource } from '../imports/social-data.js' */
/** @import { ReachImport } from '../imports/reach-record.js' */
/** @import { ReachSource } from '../imports/reach-data.js' */
/** @import { KeywordImport } from '../imports/keywords-record.js' */
/** @import { KeywordSource } from '../imports/keywords-data.js' */
/** @import { TrendsImport } from '../imports/trends-record.js' */

import path from 'node:path';
import { IMPORT_SOURCES } from '../imports/parse.js';
import { storeError } from './errors.js';
import { assertRealDir, makeRealDirs, readStoreFile, writeFileAtomic } from './fs-util.js';
import { importProblem, pageImportsProblem } from './import-validate.js';
import { logImportProblem } from '../logs/record.js';
import { aiImportProblem } from '../imports/ai-record.js';
import { AI_SOURCES } from '../imports/ai-data.js';
import { linkImportProblem } from '../imports/links-record.js';
import { LINK_SOURCES } from '../imports/links-data.js';
import { reviewImportProblem } from '../imports/reviews-record.js';
import { REVIEW_SOURCES } from '../imports/reviews-data.js';
import { youtubeImportProblem } from '../imports/youtube-record.js';
import { YOUTUBE_SOURCES } from '../imports/youtube-data.js';
import { socialImportProblem } from '../imports/social-record.js';
import { SOCIAL_SOURCES } from '../imports/social-data.js';
import { reachImportProblem } from '../imports/reach-record.js';
import { REACH_SOURCES } from '../imports/reach-data.js';
import { keywordImportProblem } from '../imports/keywords-record.js';
import { KEYWORD_SOURCES } from '../imports/keywords-data.js';
import { trendsImportProblem } from '../imports/trends-record.js';
import { ensureProject, projectPaths } from './project.js';

/** The largest import file the plugin writes or reads: 50,000 pages and dates at most. */
export const IMPORT_STORE_BYTES = 20 * 1024 * 1024;

/**
 * @param {string} projectDir
 * @param {ImportSource} source
 * @returns {{dir: string, file: string, relative: string, paths: ReturnType<typeof projectPaths>}}
 */
function importPaths(projectDir, source) {
  if (!IMPORT_SOURCES.includes(source)) throw new TypeError(`Unknown import source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * @param {string} relative
 * @param {string} problem
 */
function corrupt(relative, problem) {
  return storeError('IMPORT_CORRUPT', `The imported search data in ${relative} is damaged or was not written by Seekwide: ${problem}.`);
}

/**
 * Store an import, replacing the one from the same source.
 *
 * Guarantees: the record is checked with the rules `loadSearchImport` applies,
 * and its stored form against `IMPORT_STORE_BYTES`, before anything is written
 * (`IMPORT_INVALID`, `IMPORT_TOO_LARGE`); `.seekwide` and `imports` must be real
 * folders (`UNSAFE_STORE`); the file is replaced atomically.
 * @param {string} projectDir
 * @param {SearchImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveSearchImport(projectDir, record) {
  const { dir, file, relative, paths } = importPaths(projectDir, record.source);
  const problem = importProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) {
    throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  }
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored import from one source, or null when there is none.
 *
 * Guarantees: `.seekwide` and `imports` must be real folders and the file a
 * regular file of at most `IMPORT_STORE_BYTES`, read without following a link
 * (`UNSAFE_STORE`, `STORE_FILE_TOO_LARGE`); a file that is not JSON or does not
 * have the form the plugin writes is refused with `IMPORT_CORRUPT`, which names
 * the field and never its value.
 * @param {string} projectDir
 * @param {ImportSource} source
 * @returns {Promise<SearchImport|null>}
 */
export async function loadSearchImport(projectDir, source) {
  const { dir, file, relative, paths } = importPaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = importProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  // An import written before queries were kept (schema version 1) has none.
  return /** @type {SearchImport} */ (value.schema_version === 1 ? { ...value, queries: [] } : value);
}

/** @param {string} projectDir */
function pageImportPaths(projectDir) {
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, 'google_search_console_pages.json'), relative: '.seekwide/imports/google_search_console_pages.json', paths };
}

/**
 * Store the page exports of Search Console (one entry per page), replacing the file, with the guarantees of
 * `saveSearchImport`: the record is checked with the rules `loadPageImports` applies before anything is written.
 * The site-wide import is a file of its own and is never touched.
 * @param {string} projectDir
 * @param {PageImports} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function savePageImports(projectDir, record) {
  const { dir, file, relative, paths } = pageImportPaths(projectDir);
  const problem = pageImportsProblem(record);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The page import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) {
    throw storeError('IMPORT_TOO_LARGE', `The page imports would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  }
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored page exports of Search Console, sorted by address; an empty list when there are none. With the
 * guarantees of `loadSearchImport`: a file of another form is refused with `IMPORT_CORRUPT`, naming the field.
 * @param {string} projectDir
 * @returns {Promise<PageImport[]>}
 */
export async function loadPageImports(projectDir) {
  const { dir, file, relative, paths } = pageImportPaths(projectDir);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return [];
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return [];
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = pageImportsProblem(value);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {PageImports} */ (value).pages;
}

/** The largest log import the plugin writes or reads: 23 crawlers of 10 paths, far below it. */
export const LOG_STORE_BYTES = 1024 * 1024;

/** @param {string} projectDir */
function logPaths(projectDir) {
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, 'server_logs.json'), relative: '.seekwide/imports/server_logs.json', paths };
}

/**
 * Store a log import, replacing the earlier one, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {LogImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveLogImport(projectDir, record) {
  const { dir, file, relative, paths } = logPaths(projectDir);
  const problem = logImportProblem(record);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The log import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > LOG_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The log import would take more than ${LOG_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored log import, or null when there is none, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @returns {Promise<LogImport|null>}
 */
export async function loadLogImport(projectDir) {
  const { dir, file, relative, paths } = logPaths(projectDir);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, LOG_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw storeError('IMPORT_CORRUPT', `The log import in ${relative} is damaged or was not written by Seekwide: it is not JSON.`);
  }
  const problem = logImportProblem(value);
  if (problem !== null) throw storeError('IMPORT_CORRUPT', `The log import in ${relative} is damaged or was not written by Seekwide: ${problem}.`);
  return /** @type {LogImport} */ (value);
}

/** @param {string} projectDir @param {AiSource} source */
function aiPaths(projectDir, source) {
  if (!AI_SOURCES.includes(source)) throw new TypeError(`Unknown AI import source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store an AI report import, replacing the one from the same source, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {AiImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveAiImport(projectDir, record) {
  const { dir, file, relative, paths } = aiPaths(projectDir, record.source);
  const problem = aiImportProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored AI report import from one source, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @param {AiSource} source
 * @returns {Promise<AiImport|null>}
 */
export async function loadAiImport(projectDir, source) {
  const { dir, file, relative, paths } = aiPaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = aiImportProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {AiImport} */ (value);
}

/** @param {string} projectDir @param {LinkSource} source */
function linkPaths(projectDir, source) {
  if (!LINK_SOURCES.includes(source)) throw new TypeError(`Unknown Links report source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store a Links report import, replacing the one from the same source, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {LinkImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveLinkImport(projectDir, record) {
  const { dir, file, relative, paths } = linkPaths(projectDir, record.source);
  const problem = linkImportProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored Links report import from one source, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @param {LinkSource} source
 * @returns {Promise<LinkImport|null>}
 */
export async function loadLinkImport(projectDir, source) {
  const { dir, file, relative, paths } = linkPaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = linkImportProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {LinkImport} */ (value);
}

/** @param {string} projectDir @param {ReviewSource} source */
function reviewPaths(projectDir, source) {
  if (!REVIEW_SOURCES.includes(source)) throw new TypeError(`Unknown reviews report source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store a Play reviews import, replacing the one from the same source, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {ReviewImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveReviewImport(projectDir, record) {
  const { dir, file, relative, paths } = reviewPaths(projectDir, record.source);
  const problem = reviewImportProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored Play reviews import from one source, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @param {ReviewSource} source
 * @returns {Promise<ReviewImport|null>}
 */
export async function loadReviewImport(projectDir, source) {
  const { dir, file, relative, paths } = reviewPaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = reviewImportProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {ReviewImport} */ (value);
}

/** @param {string} projectDir @param {YoutubeSource} source */
function youtubePaths(projectDir, source) {
  if (!YOUTUBE_SOURCES.includes(source)) throw new TypeError(`Unknown YouTube Studio source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store a YouTube Studio import, replacing the one from the same source, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {YoutubeImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveYoutubeImport(projectDir, record) {
  const { dir, file, relative, paths } = youtubePaths(projectDir, record.source);
  const problem = youtubeImportProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored YouTube Studio import from one source, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @param {YoutubeSource} source
 * @returns {Promise<YoutubeImport|null>}
 */
export async function loadYoutubeImport(projectDir, source) {
  const { dir, file, relative, paths } = youtubePaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = youtubeImportProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {YoutubeImport} */ (value);
}

/** @param {string} projectDir @param {SocialSource} source */
function socialPaths(projectDir, source) {
  if (!SOCIAL_SOURCES.includes(source)) throw new TypeError(`Unknown social search source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store an import of social search terms, replacing the one from the same source, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {SocialImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveSocialImport(projectDir, record) {
  const { dir, file, relative, paths } = socialPaths(projectDir, record.source);
  const problem = socialImportProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored import of social search terms from one source, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @param {SocialSource} source
 * @returns {Promise<SocialImport|null>}
 */
export async function loadSocialImport(projectDir, source) {
  const { dir, file, relative, paths } = socialPaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = socialImportProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {SocialImport} */ (value);
}
/** @param {string} projectDir @param {ReachSource} source */
function reachPaths(projectDir, source) {
  if (!REACH_SOURCES.includes(source)) throw new TypeError(`Unknown social reach source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store an import of social reach, replacing the one from the same source, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {ReachImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveReachImport(projectDir, record) {
  const { dir, file, relative, paths } = reachPaths(projectDir, record.source);
  const problem = reachImportProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored import of social reach from one source, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @param {ReachSource} source
 * @returns {Promise<ReachImport|null>}
 */
export async function loadReachImport(projectDir, source) {
  const { dir, file, relative, paths } = reachPaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = reachImportProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {ReachImport} */ (value);
}

/** @param {string} projectDir @param {KeywordSource} source */
function keywordPaths(projectDir, source) {
  if (!KEYWORD_SOURCES.includes(source)) throw new TypeError(`Unknown keyword research source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store a Keyword Research import, replacing the one from the same source, with the guarantees of `saveSearchImport`.
 * @param {string} projectDir
 * @param {KeywordImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveKeywordImport(projectDir, record) {
  const { dir, file, relative, paths } = keywordPaths(projectDir, record.source);
  const problem = keywordImportProblem(record, record.source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored Keyword Research import from one source, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @param {KeywordSource} source
 * @returns {Promise<KeywordImport|null>}
 */
export async function loadKeywordImport(projectDir, source) {
  const { dir, file, relative, paths } = keywordPaths(projectDir, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = keywordImportProblem(value, source);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {KeywordImport} */ (value);
}

/** @param {string} projectDir */
function trendsPaths(projectDir) {
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, 'google_trends_related.json'), relative: '.seekwide/imports/google_trends_related.json', paths };
}

/**
 * Store the Google Trends related searches, replacing the file, with the guarantees of `saveSearchImport`. The caller
 * puts the new list beside the kept lists of the other kinds.
 * @param {string} projectDir
 * @param {TrendsImport} record
 * @returns {Promise<{file: string, relative: string}>}
 */
export async function saveTrendsImport(projectDir, record) {
  const { dir, file, relative, paths } = trendsPaths(projectDir);
  const problem = trendsImportProblem(record);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The import could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > IMPORT_STORE_BYTES) throw storeError('IMPORT_TOO_LARGE', `The import would take more than ${IMPORT_STORE_BYTES / 1048576} MB, the most Seekwide stores.`);
  await ensureProject(projectDir);
  await makeRealDirs([paths.root, dir], paths.projectDir);
  await writeFileAtomic(file, text);
  return { file, relative };
}

/**
 * The stored Google Trends related searches, or null, with the guarantees of `loadSearchImport`.
 * @param {string} projectDir
 * @returns {Promise<TrendsImport|null>}
 */
export async function loadTrendsImport(projectDir) {
  const { dir, file, relative, paths } = trendsPaths(projectDir);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, IMPORT_STORE_BYTES, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw corrupt(relative, 'it is not JSON');
  }
  const problem = trendsImportProblem(value);
  if (problem !== null) throw corrupt(relative, problem);
  return /** @type {TrendsImport} */ (value);
}
