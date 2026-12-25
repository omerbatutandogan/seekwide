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
import { TRENDS_SOURCES } from '../imports/trends-data.js';
import { trendsImportProblem } from '../imports/trends-record.js';
import { ensureProject, projectPaths } from './project.js';

/** The largest import file the plugin writes or reads: 50,000 pages and dates at most. */
export const IMPORT_STORE_BYTES = 20 * 1024 * 1024;
/** The largest log import the plugin writes or reads: 23 crawlers of 10 paths, far below it. */
export const LOG_STORE_BYTES = 1024 * 1024;

/**
 * A kind of import the store keeps, one file per source.
 * @typedef {Object} ImportKind
 * @property {readonly string[]} sources  Its sources, each the name of a file.
 * @property {(value: unknown, source: any) => string|null} problemOf  What is wrong with a record of that source, or null.
 * @property {string} sourceName      What a source of it is called in the error for an unknown one.
 * @property {string} [what]          What the messages call a record of it; "import" when not given.
 * @property {string} [tooLargeName]  What the message about a record that is too large calls it; `what` when not given.
 * @property {string} [damagedName]   What the message about a damaged file calls it; "imported search data" when not given.
 * @property {number} [maxBytes]      `IMPORT_STORE_BYTES` when not given.
 */

/** @type {ImportKind} */
const SEARCH = { sources: IMPORT_SOURCES, problemOf: importProblem, sourceName: 'import' };
/** The page exports of Search Console, one entry per page: a file of its own beside the site-wide import. @type {ImportKind} */
const PAGES = { sources: ['google_search_console_pages'], problemOf: pageImportsProblem, sourceName: 'page import', what: 'page import', tooLargeName: 'page imports' };
/** @type {ImportKind} */
const LOGS = { sources: ['server_logs'], problemOf: logImportProblem, sourceName: 'log import', what: 'log import', damagedName: 'log import', maxBytes: LOG_STORE_BYTES };
/** @type {ImportKind} */
const AI = { sources: AI_SOURCES, problemOf: aiImportProblem, sourceName: 'AI import' };
/** @type {ImportKind} */
const LINKS = { sources: LINK_SOURCES, problemOf: linkImportProblem, sourceName: 'Links report' };
/** @type {ImportKind} */
const REVIEWS = { sources: REVIEW_SOURCES, problemOf: reviewImportProblem, sourceName: 'reviews report' };
/** @type {ImportKind} */
const YOUTUBE = { sources: YOUTUBE_SOURCES, problemOf: youtubeImportProblem, sourceName: 'YouTube Studio' };
/** @type {ImportKind} */
const SOCIAL = { sources: SOCIAL_SOURCES, problemOf: socialImportProblem, sourceName: 'social search' };
/** @type {ImportKind} */
const REACH = { sources: REACH_SOURCES, problemOf: reachImportProblem, sourceName: 'social reach' };
/** @type {ImportKind} */
const KEYWORDS = { sources: KEYWORD_SOURCES, problemOf: keywordImportProblem, sourceName: 'keyword research' };
/** @type {ImportKind} */
const TRENDS = { sources: TRENDS_SOURCES, problemOf: trendsImportProblem, sourceName: 'Google Trends' };

/** The largest file a kind may have, in bytes. @param {ImportKind} kind */
const maxBytesOf = ({ maxBytes = IMPORT_STORE_BYTES }) => maxBytes;

/**
 * @param {string} projectDir
 * @param {ImportKind} kind
 * @param {string} source
 */
function importPaths(projectDir, kind, source) {
  if (!kind.sources.includes(source)) throw new TypeError(`Unknown ${kind.sourceName} source ${JSON.stringify(source)}.`);
  const paths = projectPaths(projectDir);
  const dir = path.join(paths.root, 'imports');
  return { dir, file: path.join(dir, `${source}.json`), relative: `.seekwide/imports/${source}.json`, paths };
}

/**
 * Store an import, replacing the one from the same source.
 *
 * Guarantees: the record is checked with the rules `loadImport` applies,
 * and its stored form against the kind's largest size, before anything is written
 * (`IMPORT_INVALID`, `IMPORT_TOO_LARGE`); `.seekwide` and `imports` must be real
 * folders (`UNSAFE_STORE`); the file is replaced atomically.
 * @param {string} projectDir
 * @param {ImportKind} kind
 * @param {string} source
 * @param {object} record
 * @returns {Promise<{file: string, relative: string}>}
 */
async function saveImport(projectDir, kind, source, record) {
  const { dir, file, relative, paths } = importPaths(projectDir, kind, source);
  const { what = 'import', tooLargeName = what } = kind;
  const maxBytes = maxBytesOf(kind);
  const problem = kind.problemOf(record, source);
  if (problem !== null) throw storeError('IMPORT_INVALID', `The ${what} could not be saved: ${problem}.`);
  const text = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw storeError('IMPORT_TOO_LARGE', `The ${tooLargeName} would take more than ${maxBytes / 1048576} MB, the most Seekwide stores.`);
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
 * regular file of at most the kind's largest size, read without following a link
 * (`UNSAFE_STORE`, `STORE_FILE_TOO_LARGE`); a file that is not JSON or does not
 * have the form the plugin writes is refused with `IMPORT_CORRUPT`, which names
 * the field and never its value.
 * @param {string} projectDir
 * @param {ImportKind} kind
 * @param {string} source
 * @returns {Promise<any>}
 */
async function loadImport(projectDir, kind, source) {
  const { dir, file, relative, paths } = importPaths(projectDir, kind, source);
  if (!(await assertRealDir(paths.root, paths.projectDir)) || !(await assertRealDir(dir, paths.projectDir))) return null;
  let text;
  try {
    text = await readStoreFile(file, maxBytesOf(kind), paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  const { value, problem } = parseRecord(text, (record) => kind.problemOf(record, source));
  if (problem === null) return value;
  throw storeError('IMPORT_CORRUPT', `The ${kind.damagedName ?? 'imported search data'} in ${relative} is damaged or was not written by Seekwide: ${problem}.`);
}

/**
 * The record in a stored text and what is wrong with it: the problem of a valid record is null, and a text that is not
 * JSON has a problem but no record.
 * @param {string} text
 * @param {(value: unknown) => string|null} problemOf
 * @returns {{value?: any, problem: string|null}}
 */
function parseRecord(text, problemOf) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { problem: 'it is not JSON' };
  }
  return { value, problem: problemOf(value) };
}

// A save that reads `record.source` is async, so that a record that is null ends in a rejection like every other error.

/**
 * Store a site-wide import, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {SearchImport} record
 */
export const saveSearchImport = async (projectDir, record) => saveImport(projectDir, SEARCH, record.source, record);
/**
 * The stored site-wide import from one source, or null when there is none, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {ImportSource} source
 * @returns {Promise<SearchImport|null>}
 */
export async function loadSearchImport(projectDir, source) {
  const value = await loadImport(projectDir, SEARCH, source);
  // An import written before queries were kept (schema version 1) has none.
  return value?.schema_version === 1 ? { ...value, queries: [] } : value;
}

/**
 * Store the page exports of Search Console (one entry per page), replacing the file, with the guarantees of
 * `saveImport`: the record is checked with the rules `loadPageImports` applies before anything is written.
 * The site-wide import is a file of its own and is never touched.
 * @param {string} projectDir @param {PageImports} record
 */
export const savePageImports = (projectDir, record) => saveImport(projectDir, PAGES, PAGES.sources[0], record);
/**
 * The stored page exports of Search Console, sorted by address; an empty list when there are none. With the
 * guarantees of `loadImport`: a file of another form is refused with `IMPORT_CORRUPT`, naming the field.
 * @param {string} projectDir
 * @returns {Promise<PageImport[]>}
 */
export const loadPageImports = async (projectDir) => (await loadImport(projectDir, PAGES, PAGES.sources[0]))?.pages ?? [];

/**
 * Store a log import, replacing the earlier one, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {LogImport} record
 */
export const saveLogImport = (projectDir, record) => saveImport(projectDir, LOGS, LOGS.sources[0], record);
/**
 * The stored log import, or null when there is none, with the guarantees of `loadImport`.
 * @param {string} projectDir
 * @returns {Promise<LogImport|null>}
 */
export const loadLogImport = (projectDir) => loadImport(projectDir, LOGS, LOGS.sources[0]);

/**
 * Store an AI report import, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {AiImport} record
 */
export const saveAiImport = async (projectDir, record) => saveImport(projectDir, AI, record.source, record);
/**
 * The stored AI report import from one source, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {AiSource} source
 * @returns {Promise<AiImport|null>}
 */
export const loadAiImport = (projectDir, source) => loadImport(projectDir, AI, source);

/**
 * Store a Links report import, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {LinkImport} record
 */
export const saveLinkImport = async (projectDir, record) => saveImport(projectDir, LINKS, record.source, record);
/**
 * The stored Links report import from one source, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {LinkSource} source
 * @returns {Promise<LinkImport|null>}
 */
export const loadLinkImport = (projectDir, source) => loadImport(projectDir, LINKS, source);

/**
 * Store a Play reviews import, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {ReviewImport} record
 */
export const saveReviewImport = async (projectDir, record) => saveImport(projectDir, REVIEWS, record.source, record);
/**
 * The stored Play reviews import from one source, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {ReviewSource} source
 * @returns {Promise<ReviewImport|null>}
 */
export const loadReviewImport = (projectDir, source) => loadImport(projectDir, REVIEWS, source);

/**
 * Store a YouTube Studio import, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {YoutubeImport} record
 */
export const saveYoutubeImport = async (projectDir, record) => saveImport(projectDir, YOUTUBE, record.source, record);
/**
 * The stored YouTube Studio import from one source, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {YoutubeSource} source
 * @returns {Promise<YoutubeImport|null>}
 */
export const loadYoutubeImport = (projectDir, source) => loadImport(projectDir, YOUTUBE, source);

/**
 * Store an import of social search terms, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {SocialImport} record
 */
export const saveSocialImport = async (projectDir, record) => saveImport(projectDir, SOCIAL, record.source, record);
/**
 * The stored import of social search terms from one source, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {SocialSource} source
 * @returns {Promise<SocialImport|null>}
 */
export const loadSocialImport = (projectDir, source) => loadImport(projectDir, SOCIAL, source);

/**
 * Store an import of social reach, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {ReachImport} record
 */
export const saveReachImport = async (projectDir, record) => saveImport(projectDir, REACH, record.source, record);
/**
 * The stored import of social reach from one source, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {ReachSource} source
 * @returns {Promise<ReachImport|null>}
 */
export const loadReachImport = (projectDir, source) => loadImport(projectDir, REACH, source);

/**
 * Store a Keyword Research import, replacing the one from the same source, with the guarantees of `saveImport`.
 * @param {string} projectDir @param {KeywordImport} record
 */
export const saveKeywordImport = async (projectDir, record) => saveImport(projectDir, KEYWORDS, record.source, record);
/**
 * The stored Keyword Research import from one source, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir @param {KeywordSource} source
 * @returns {Promise<KeywordImport|null>}
 */
export const loadKeywordImport = (projectDir, source) => loadImport(projectDir, KEYWORDS, source);

/**
 * Store the Google Trends related searches, replacing the file, with the guarantees of `saveImport`. The caller puts
 * the new list beside the kept lists of the other kinds.
 * @param {string} projectDir @param {TrendsImport} record
 */
export const saveTrendsImport = (projectDir, record) => saveImport(projectDir, TRENDS, TRENDS.sources[0], record);
/**
 * The stored Google Trends related searches, or null, with the guarantees of `loadImport`.
 * @param {string} projectDir
 * @returns {Promise<TrendsImport|null>}
 */
export const loadTrendsImport = (projectDir) => loadImport(projectDir, TRENDS, TRENDS.sources[0]);
