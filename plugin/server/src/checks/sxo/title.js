// The titles Google rewrites, by the reasons its title link page gives (sxo module). Pure.

/** @import { CheckDef, CheckResult } from '../../types.js' */

import { scriptLetters } from '../../extract/terms.js';
import { clip, plainForms } from '../../util/strings.js';
import { DOCS, SXO, bareLetters, firstH1, firstTitle, fold, titleParts } from './helpers.js';

/** Four digits of any script that are not part of a longer number. */
const FOUR_DIGITS = /(?<!\p{Nd})\p{Nd}{4}(?!\p{Nd})/gu;
const YEAR = /^(?:199\d|20\d\d)$/;
/**
 * A word that makes the year after it a founding or copyright year, not the year the page is about: since, est.,
 * established, founded, ©, (c), copyright, and the same in German, French, Spanish, Italian, Portuguese and Turkish.
 */
const FOUNDING = /(?:\bsince|\best\.?|\bestablished(?:\s+in)?|\bfounded(?:\s+in)?|©|\(c\)|\bcopyright|\bseit|\bgegr(?:ü|ue)ndet(?:\s+im)?|\bdepuis|\bfond(?:é|e)e?\s+en|\bdesde|\bfundad[oa]\s+en|\bdal|\bfondat[oa]\s+nel|\bkurulu(?:ş|s))[\s:,.-]*$/iu;
/** The same in Arabic, Hindi and Bengali, before the year or after it (1998 में स्थापित). */
const FOUNDING_ELSEWHERE = /(?<![\p{L}\p{M}])(?:(?:منذ|تأسست?)(?:\s+(?:عام|سنة|في))*|स्थापित|স্থাপিত|প্রতিষ্ঠিত)[\s:,.-]*$/u;
const FOUNDING_ELSEWHERE_AFTER = /^\s*(?:में\s+स्थापित|সালে\s+(?:স্থাপিত|প্রতিষ্ঠিত))(?![\p{L}\p{M}])/u;
/**
 * Founded in Japanese. Not meant are longer words, which have a year of their own: 創業者 (a founder), 創業祭 (a sale),
 * 創立記念 (an anniversary), 創業補助金 (a subsidy), 創業比賽 (Chinese: a competition). Each is named here, because the
 * kind of shop that was founded can follow as well (創業家具店, a furniture shop).
 */
const FOUNDED = '(?:創業|設立|創立)(?!者|祭|記念|支援|補助|助成|融資|貸款|塾|比賽|セミナー)';
/**
 * Words that stand beside a founding year and beside the year a page is about: since or from in Hindi, Marathi, Nepali,
 * Bengali and Urdu (2025 से नए नियम, new rules from 2025), स्थापना (a founding, or a feast: कलश स्थापना 2024) and the
 * Japanese ones (設立2024年版, a guide of 2024). They leave the year uncertain. Longer words that only begin or end like
 * them do not: सेल (a sale), देखिए (look), থেকেছে (has stayed), घटस्थापना (a feast), and स्थापना दिवस or दिन, a foundation
 * day (but स्थापना दिनांक is the date of a founding).
 */
const PERHAPS_FOUNDING = new RegExp(String.raw`(?:(?<![\p{L}\p{M}])स्थापना(?!\s+दि(?:वस|न(?!ांक)))|${FOUNDED})[^\p{Nd}]{0,12}$`, 'u');
const PERHAPS_FOUNDING_AFTER = new RegExp(String.raw`^\s*(?:से(?![\p{L}\p{M}])|पासून|देखि(?:को|का|की|कै|नै)?(?![\p{L}\p{M}])|(?:সাল\s+)?থেকে(?!ছ)|(?:ء\s*)?سے|年?\s*[にの]?${FOUNDED})`, 'u');
/**
 * A heading year this many years after the title's does not count when either of them is uncertain: beside such a word,
 * or in other digits than 0 to 9, whose languages these lists do not all cover. A title so far behind more often names
 * the year a shop was founded, or no year at all (２０００円 is a price), than one nobody updated. The number is this
 * check's own judgement; Google's page gives none. With both doubts a year is not read at all: २०२३ से आपके शहर में (in
 * your town since 2023) is about a shop. २०२५ से नए नियम, which can be out of date, looks no different and is missed.
 */
const UNCERTAIN_YEARS = 6;
/** A heading year this many years after the title's is another calendar's: the Nepali one runs 56 to 57 years ahead. */
const OTHER_CALENDAR_YEARS = 50;
/** Share of the visible text's letters that makes a writing system the page's primary one. */
export const PRIMARY_SHARE = 0.6;
/** Words that count in the overlap of a title and its heading. */
const LONG_WORD = /\p{L}{4,}/gu;
/** A word of any length: a run of letters. */
const ANY_WORD = /\p{L}+/gu;
const MIN_TEXT_WORDS = 50;

/**
 * The years a text names as what it is about, in the digits of any script: those without a founding or copyright word.
 * `sure` is false for a year that can still be something else (`UNCERTAIN_YEARS`). Each mention is judged by its own
 * digits and words, because a text can name the same year twice.
 * @param {string} text
 * @returns {{year: number, sure: boolean}[]}
 */
function years(text) {
  return [...text.matchAll(FOUR_DIGITS)].flatMap(({ 0: written, index }) => {
    const digits = plainForms(written);
    const end = index + written.length;
    const before = plainForms(text.slice(Math.max(0, index - 24), index));
    const after = text.slice(end, end + 24);
    if (!YEAR.test(digits) || FOUNDING.test(before) || FOUNDING_ELSEWHERE.test(before) || FOUNDING_ELSEWHERE_AFTER.test(after)) return [];
    const usual = digits === written;
    const perhaps = PERHAPS_FOUNDING.test(before) || PERHAPS_FOUNDING_AFTER.test(after);
    return perhaps && !usual ? [] : [{ year: Number(digits), sure: usual && !perhaps }];
  });
}

/** @type {CheckDef} */
const halfEmpty = {
  ...SXO,
  id: 'sxo.title.half_empty',
  title: 'Title with an empty part',
  description:
    'Checks the title of indexable pages for one that starts or ends with a separator (|, -, –, —, :, ·, •, /) or has two separators with nothing between them (full-width ones such as ｜ too; the minus sign of a number is none). Google names "Half-empty <title> elements" (its example: <title>| Site Name</title>) among the reasons it writes a title link of its own from the page\'s headings.',
  severity: 'medium',
  weight: 2,
  impact: 2,
  effort: 1,
  confidence: 'confirmed',
  scope: 'page',
  requires: [],
  doc_ref: DOCS.TITLE,
  last_verified: '2026-12-25',
  recommendation: 'Fill in the missing part of the title (usually the page\'s own name before the site name), or remove the stray separator.',
  run(ctx) {
    /** @type {CheckResult[]} */
    const results = [];
    for (const page of ctx.indexablePages) {
      const title = firstTitle(page);
      if (title === null) continue;
      results.push(titleParts(title).some((part) => part === '') ? {
        status: 'fail', url: page.url, selector: 'head > title',
        evidence: { observed: { title: clip(title, 200) }, expected: 'Text on both sides of every separator' },
      } : { status: 'pass', url: page.url });
    }
    return results;
  },
};

/** @type {CheckDef} */
const yearStale = {
  ...SXO,
  id: 'sxo.title.year_stale',
  title: 'Title names an older year than the heading',
  description:
    'Checks indexable pages whose title names a year (1990–2099, in the digits of any script; not one that a word such as since, est., founded or © makes a founding or copyright year) for a main heading (<h1>) that names a newer one the title does not. When one of the two may be something else, such as a founding year (by the words beside it, or because it is not written in the digits 0 to 9), only a heading up to five years newer counts; a year with both doubts is not read. Google names "Obsolete <title> elements": its example is a title "2020 admissions criteria" on a page whose visible heading says 2021, and it then uses the heading\'s date. A page can mean an older year on purpose, which is why the finding is likely.',
  severity: 'low',
  weight: 2,
  impact: 2,
  effort: 1,
  confidence: 'likely',
  scope: 'page',
  requires: [],
  doc_ref: DOCS.TITLE,
  last_verified: '2026-12-25',
  recommendation: 'Update the year in the title to match the page\'s heading and content.',
  run(ctx) {
    /** @type {CheckResult[]} */
    const results = [];
    for (const page of ctx.indexablePages) {
      const title = firstTitle(page);
      const inTitle = title === null ? [] : years(title);
      if (inTitle.length === 0) continue;
      const heading = firstH1(page);
      const inHeading = heading === null ? [] : years(heading);
      const titleYear = Math.max(...inTitle.map(({ year }) => year));
      const titleSure = inTitle.some(({ year, sure }) => sure && year === titleYear);
      const limit = (/** @type {boolean} */ sure) => titleYear + (sure && titleSure ? OTHER_CALENDAR_YEARS : UNCERTAIN_YEARS);
      const newer = inHeading.filter(({ year, sure }) => year > titleYear && year < limit(sure)).map(({ year }) => year);
      const stale = newer.length > 0 && !inHeading.some(({ year }) => year === titleYear);
      results.push(stale ? {
        status: 'fail', url: page.url, selector: 'head > title',
        evidence: { observed: { title: clip(/** @type {string} */ (title), 200), h1: clip(/** @type {string} */ (heading), 200) }, expected: `The heading's year (${Math.max(...newer)}) in the title` },
      } : { status: 'pass', url: page.url });
    }
    return results;
  },
};

/**
 * The page's primary writing system: the one with at least `PRIMARY_SHARE` of the visible text's letters; null when
 * none has.
 * @param {Record<string, number>} counts
 * @returns {string|null}
 */
function primaryScript(counts) {
  const entries = Object.entries(counts);
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return null;
  const [name, n] = entries.reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return n / total >= PRIMARY_SHARE ? name : null;
}

/** @type {CheckDef} */
const scriptMismatch = {
  ...SXO,
  id: 'sxo.title.script_mismatch',
  title: 'Title in another writing system than the page',
  description:
    'Checks indexable pages with 50 or more words of visible text whose letters are mostly (60% or more) of one writing system (Latin, Cyrillic, Greek, Arabic, Hebrew, Devanagari, Thai, Hangul, Chinese and Japanese characters, or another) for a title without a single letter of it. Google: "If Google determines that a <title> element does not match the writing system or language of the page\'s primary content, we may choose a different text as the title link." A title that mixes in the page\'s own script (a Latin brand name in a Japanese title) passes; the finding is likely because a page can serve two audiences.',
  severity: 'low',
  weight: 2,
  impact: 2,
  effort: 1,
  confidence: 'likely',
  scope: 'page',
  requires: [],
  doc_ref: DOCS.TITLE,
  recommendation: 'Write the title in the language and writing system of the page\'s main content.',
  run(ctx) {
    /** @type {CheckResult[]} */
    const results = [];
    for (const page of ctx.indexablePages) {
      const title = firstTitle(page);
      if (title === null || page.word_count < MIN_TEXT_WORDS || !page.security) continue;
      const primary = primaryScript(page.security.scripts);
      const titleLetters = scriptLetters(title);
      if (primary === null || Object.keys(titleLetters).length === 0) continue;
      results.push((titleLetters[primary] ?? 0) === 0 ? {
        status: 'fail', url: page.url, selector: 'head > title',
        evidence: { observed: { title: clip(title, 200), title_scripts: Object.keys(titleLetters).sort(), page_script: primary }, expected: `Letters of the page's writing system (${primary}) in the title` },
      } : { status: 'pass', url: page.url });
    }
    return results;
  },
};

/** The words of four or more letters, folded. Counted as written: Maß has three letters, though its capitals have four. @param {string} text */
const longWords = (text) => (bareLetters(text).match(LONG_WORD) ?? []).map(fold);

/** Writing systems that do not separate words with spaces, where words cannot be compared. */
const UNSPACED = ['cjk', 'thai'];

/** @type {CheckDef} */
const noHeadingOverlap = {
  ...SXO,
  id: 'sxo.title.no_heading_overlap',
  title: 'Title and main heading share no word',
  description:
    'Checks indexable pages with a title and an <h1> for a title that, once the parts repeated in the titles of other pages (the site name) are removed, shares no word of four or more letters with the heading. On the start page of the crawl, and on the pages its hreflang annotations name (the start page in other languages), a heading whose every such word is in the whole title passes too, since a start page whose heading is the site name is ordinary; a heading without a word of four or more letters is compared word for word; on any other page such a heading (a logo in the <h1> of every page) does not say what the page is about and is reported. Google builds title links from the title, the main visible title and <h1> elements among other sources, and may rewrite a title that does not describe the page. A rule of thumb: a heading and a title can describe one page in different words.',
  severity: 'info',
  weight: 0,
  impact: 1,
  effort: 1,
  confidence: 'likely',
  scope: 'page',
  requires: [],
  doc_ref: DOCS.TITLE,
  last_verified: '2026-12-25',
  recommendation: 'Make the title name what the page\'s main heading says, in the words a searcher would use.',
  run(ctx) {
    /** @type {Map<string, Set<string>>} part (folded) → the pages whose title has it */
    const uses = new Map();
    for (const page of ctx.indexablePages) {
      const title = firstTitle(page);
      if (title === null) continue;
      for (const part of new Set(titleParts(title).map(fold).filter(Boolean))) {
        const pages = uses.get(part) ?? new Set();
        pages.add(page.url);
        uses.set(part, pages);
      }
    }
    const startUrl = ctx.resolve(ctx.site.start_url)?.url ?? ctx.site.start_url;
    // The start page in other languages: the pages its hreflang annotations name, which lead with the site name the same way.
    const startPages = new Set([startUrl]);
    for (const ref of ctx.pageByUrl.get(startUrl)?.hreflang ?? []) {
      if (ref.url !== null) startPages.add(ctx.resolve(ref.url)?.url ?? ref.url);
    }
    /** @type {CheckResult[]} */
    const results = [];
    for (const page of ctx.indexablePages) {
      const title = firstTitle(page);
      const heading = firstH1(page);
      if (title === null || heading === null) continue;
      if (UNSPACED.some((name) => (scriptLetters(`${title} ${heading}`)[name] ?? 0) > 0)) continue;
      const parts = titleParts(title).filter((part) => part !== '');
      const own = parts.filter((part) => (uses.get(fold(part))?.size ?? 0) < 2);
      const words = new Set(longWords((own.length > 0 ? own : parts).join(' ')));
      if (words.size === 0) continue;
      const headingWords = longWords(heading);
      const titleWords = new Set(longWords(parts.join(' ')));
      const siteName = startPages.has(page.url) && headingWords.length > 0 && headingWords.every((word) => titleWords.has(word));
      // A heading without a word of four or more letters ("İş", "FAQ") is compared word for word, whatever the length.
      const shortWords = headingWords.length === 0 ? fold(heading).match(ANY_WORD) ?? [] : [];
      const ownWords = new Set(fold((own.length > 0 ? own : parts).join(' ')).match(ANY_WORD) ?? []);
      const shared = siteName || headingWords.some((word) => words.has(word)) || shortWords.some((word) => ownWords.has(word));
      results.push(shared ? { status: 'pass', url: page.url } : {
        status: 'fail', url: page.url, selector: 'head > title',
        evidence: { observed: { title: clip(title, 200), h1: clip(heading, 200) }, expected: 'A word of four or more letters in both' },
      });
    }
    return results;
  },
};

export const titleChecks = [halfEmpty, yearStale, scriptMismatch, noHeadingOverlap];
