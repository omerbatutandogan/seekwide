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
/**
 * The same in Arabic (since, founded), Hindi and Bengali (founded), before the year or after it: 1998 में स्थापित means
 * founded in 1998. Here the text still counts as naming the year, so that these words can take a finding away but
 * never make one. So it is with the words above where full-width or invisible characters hide them (Since：2023).
 */
const FOUNDING_ELSEWHERE = /(?<![\p{L}\p{M}])(?:(?:منذ|تأسست?)(?:\s+(?:(?:ال)?عام|سنة|في))*|स्थापित|স্থাপিত|প্রতিষ্ঠিত)[\s:ঃ,.-]*$/u;
const FOUNDING_ELSEWHERE_AFTER = /^\s*(?:में\s+स्थापित|সালে\s+(?:স্থাপিত|প্রতিষ্ঠিত))(?![\p{L}\p{M}])/u;
/**
 * Words that go with a founding year and with the year a page is about, and so leave it uncertain. Before the year they
 * mean a founding: स्थापना (Hindi), but not at the end of a longer word (घटस्थापना is a feast), and 創業, 設立 and 創立
 * (Japanese), which count inside longer words too, because Japanese puts no spaces between words.
 */
const PERHAPS_FOUNDING = /(?:(?<![\p{L}\p{M}])स्थापना|創業|設立|創立)[^\p{Nd}]{0,12}$/u;
/**
 * After the year they mean since or from: से (Hindi), पासून (Marathi, with its endings too), देखि (Nepali), থেকে
 * (Bengali) and سے (Urdu). Any other longer word is another word: सेल is Hindi for a sale. The Japanese words count
 * here as well.
 */
const PERHAPS_FOUNDING_AFTER = /^\s*(?:पासून|(?:से|देखि|(?:সাল\s+)?থেকে|(?:ء\s*)?سے)(?![\p{L}\p{M}])|年?\s*[にの]?(?:創業|設立|創立))/u;
/** Characters nobody sees, such as a zero-width joiner or a soft hyphen: inside a word they would hide it. */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;
/**
 * A heading year this many or more years after the title's does not count when either of them is uncertain: beside such
 * a word, or in other digits than 0 to 9, whose founding words are not all known here. So far behind, a title more
 * often names a founding year or a price (２０００円, 2000 yen) than a year nobody updated. Google names no limit; this
 * one is the check's own judgement.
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
 * The years a text names, in the digits of any script, without those after a `FOUNDING` word. A heading year counts
 * when it is fewer than `reach` years after the title's; the smaller reach of the two decides. With both doubts a year
 * has reach 0, like a founding year: the text names it, but no finding rests on it (२०२३ से: since 2023, or from 2023).
 * Each mention is judged at its own place, because a text can name one year twice.
 * @param {string} text
 * @returns {{year: number, reach: number}[]}
 */
function years(text) {
  return [...text.matchAll(FOUR_DIGITS)].flatMap(({ 0: written, index }) => {
    const digits = plainForms(written);
    const end = index + written.length;
    const before = text.slice(Math.max(0, index - 24), index);
    const after = text.slice(end, end + 24).replace(INVISIBLE, '');
    if (!YEAR.test(digits) || FOUNDING.test(before)) return [];
    const plain = plainForms(before).replace(INVISIBLE, '');
    const founding = FOUNDING.test(plain) || FOUNDING_ELSEWHERE.test(plain) || FOUNDING_ELSEWHERE_AFTER.test(after);
    const otherDigits = digits !== written;
    const besideWord = PERHAPS_FOUNDING.test(plain) || PERHAPS_FOUNDING_AFTER.test(after);
    if (founding || (otherDigits && besideWord)) return [{ year: Number(digits), reach: 0 }];
    return [{ year: Number(digits), reach: otherDigits || besideWord ? UNCERTAIN_YEARS : OTHER_CALENDAR_YEARS }];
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
    'Checks indexable pages whose title names a year (1990–2099, in the digits of any script; not one that a word such as since, est., founded or © makes a founding or copyright year) for a main heading (<h1>) that names a newer one the title does not. When one of the two may be something else, such as a founding year (by the words beside it, or because it is not written in the digits 0 to 9), only a heading up to five years newer counts; a year with both doubts never makes a finding. Google names "Obsolete <title> elements": its example is a title "2020 admissions criteria" on a page whose visible heading says 2021, and it then uses the heading\'s date. A page can mean an older year on purpose, which is why the finding is likely.',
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
      if (!inTitle.some(({ reach }) => reach > 0)) continue;
      const heading = firstH1(page);
      const inHeading = heading === null ? [] : years(heading);
      const titleYear = Math.max(...inTitle.map(({ year }) => year));
      const titleReach = Math.max(...inTitle.map(({ year, reach }) => (year === titleYear ? reach : 0)));
      const newer = inHeading.filter(({ year, reach }) => year > titleYear && year < titleYear + Math.min(reach, titleReach)).map(({ year }) => year);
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
