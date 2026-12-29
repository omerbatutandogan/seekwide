// The sxo module's key-free checks (rule set 0.2.1): one passing and one failing case each.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildContext, runChecks } from '../../../plugin/server/src/checks/engine.js';
import { zoomBlocker } from '../../../plugin/server/src/checks/sxo/experience.js';
import { titleParts } from '../../../plugin/server/src/checks/sxo/helpers.js';
import { checks } from '../../../plugin/server/src/checks/sxo/index.js';
import { SITE, makeCrawl, makePage, makeRedirect, makeSecurity } from '../../helpers/factories.js';
import { JAPANESE, readPage } from '../../helpers/unspaced-text.js';

/** @param {import('../../../plugin/server/src/types.js').PageRecord[]} pages @param {string} id */
function run(pages, id) {
  const result = runChecks(checks, buildContext(makeCrawl({ pages })), { modules: ['sxo'], detectedAt: '2026-11-14T00:00:00.000Z' });
  return { stat: result.checks.find((check) => check.id === id), findings: result.findings.filter((finding) => finding.check_id === id) };
}

/** @param {string} path @param {string} title @param {string} [h1] @param {object} [overrides] */
const titled = (path, title, h1 = 'A heading', overrides = {}) => makePage({ url: `${SITE}${path}`, titles: [title], headings: [{ level: 1, text: h1, line: 9 }], ...overrides });

test('a title splits at separators, with spaced hyphens, colons and slashes only', () => {
  assert.deepEqual(titleParts('| Site Name'), ['', 'Site Name']);
  assert.deepEqual(titleParts('Product - Site'), ['Product', 'Site']);
  assert.deepEqual(titleParts('E-commerce 10:30 1/2'), ['E-commerce 10:30 1/2']);
  assert.deepEqual(titleParts('A -- B || C'), ['A', 'B', 'C'], 'adjacent separators are one');
  assert.deepEqual(titleParts('A | | B'), ['A', '', 'B']);
  assert.deepEqual(titleParts('-50% sale'), ['-50% sale']);
});

test('sxo.title.half_empty fails a title that starts or ends with a separator or has an empty part', () => {
  const { stat, findings } = run([
    titled('/ok', 'Pricing | Acme'), titled('/a', '| Acme'), titled('/b', 'Pricing –'), titled('/c', 'Pricing | | Acme'),
    titled('/d', 'Docs:'), titled('/e', ''), titled('/noindex', '| X', 'H', { indexability: { indexable: false, reasons: ['noindex_meta'] } }),
  ], 'sxo.title.half_empty');
  assert.deepEqual([stat?.applicable, findings.map((finding) => finding.url)], [5, [`${SITE}/a`, `${SITE}/b`, `${SITE}/c`]], 'an empty title and a noindex page are not units');
});

test('a title splits at full-width separators and not at a minus sign', () => {
  assert.deepEqual(titleParts('｜山田旅館'), ['', '山田旅館']);
  assert.deepEqual(titleParts('営業時間：平日と土曜'), ['営業時間:平日と土曜'], 'a full-width colon needs a space beside it like the plain one');
  assert.deepEqual(titleParts('Sale: -€30 on tents'), ['Sale', '-€30 on tents']);
  assert.deepEqual(titleParts('Actie: –€ 30 op tenten'), ['Actie', '–€ 30 op tenten'], 'Dutch puts a space after the currency sign');
  assert.deepEqual(titleParts('İndirim: -%30'), ['İndirim', '-%30'], 'Turkish writes the percent sign first');
  assert.deepEqual(titleParts('خصم: -٣٠٪'), ['خصم', '-30٪']);
  assert.deepEqual(titleParts('خصم: –٪٣٠ على الخيام'), ['خصم', '–٪30 على الخيام'], 'and so can the Arabic percent sign');
  assert.deepEqual(titleParts('–15 % auf Zelte | Aktionen'), ['–15 % auf Zelte', 'Aktionen'], 'at the start of the title');
  assert.deepEqual(titleParts('Zeltmesse–2026'), ['Zeltmesse', '2026'], 'no minus sign right behind a word');
  assert.deepEqual(titleParts('Sale - '), ['Sale', '']);
  assert.deepEqual(titleParts('– 5 Tipps'), ['', '5 Tipps'], 'a dash with a space behind it is no minus sign');
  const titles = { '/bar': '｜山田旅館', '/colon': '営業時間：平日と土曜', '/euro': 'Sale: -€30 on tents', '/percent': 'İndirim: -%30', '/arabic': 'خصم: -٣٠٪', '/arabic-2': 'خصم: –٪٣٠ على الخيام', '/start': '–15 % auf Zelte | Aktionen', '/tips': '– 5 Tipps' };
  const { stat, findings } = run(Object.entries(titles).map(([path, title]) => titled(path, title)), 'sxo.title.half_empty');
  assert.deepEqual([stat?.applicable, findings.map((finding) => finding.url)], [8, [`${SITE}/bar`, `${SITE}/tips`]]);
  assert.equal(/** @type {any} */ (findings[0].evidence.observed).title, '｜山田旅館', 'the evidence quotes the title as written');
});

test('sxo.title.year_stale fails a title year older than the heading\'s, and passes when the heading names the title\'s year', () => {
  const { stat, findings } = run([
    titled('/old', '2020 admissions criteria - University', '2021 admissions criteria'),
    titled('/season', 'Season 2020–2021', 'Season 2021–2022'),
    titled('/seasons', 'Season 2020', 'Season 2021–2022'),
    titled('/same', 'Report 2026', 'Report 2026'),
    titled('/none', 'No year here', '2026 plans'),
    titled('/older-h1', 'Guide 2026', 'Since 1998'),
  ], 'sxo.title.year_stale');
  assert.deepEqual([stat?.applicable, findings.map((finding) => finding.url)], [5, [`${SITE}/old`, `${SITE}/seasons`]]);
  assert.equal(findings[1].evidence.expected, 'The heading\'s year (2022) in the title', 'the newest one');
});

/** The headings of the pages, titled with the other text of each pair, that sxo.title.year_stale reports. @param {[title: string, h1: string][]} pairs */
const staleHeadings = (pairs) => run(pairs.map(([title, h1], i) => titled(`/${i}`, title, h1)), 'sxo.title.year_stale')
  .findings.map((finding) => /** @type {any} */ (finding.evidence.observed).h1).sort();

test('sxo.title.year_stale reads the digits of every script', () => {
  /** @type {[string, string][]} */
  const stale = [
    ['معرض الكتاب ٢٠٢٤', 'معرض الكتاب ٢٠٢٦'], ['मेला २०२४', 'मेला २०२६'], ['祭り２０２４', '祭り２０２６'],
    ['Fair ২০২৪', 'Fair 2026'], ['Report 2024²', 'Report 2026 with a footnote in the title'],
  ];
  assert.deepEqual(staleHeadings(stale), stale.map(([, h1]) => h1).sort());
  assert.deepEqual(staleHeadings([['मेला २०२६', 'मेला २०२६'], ['ID ٢٠٢٤٥', 'معرض ٢٠٢٦'], ['ID 12024', 'Fair 2026'], ['Baujahr 1987', 'Fair 2026']]), [], 'the same year, four digits of a longer number, and a year before 1990');
});

/** Whether sxo.title.year_stale reports a page with this title and heading. @param {string} title @param {string} h1 */
const isStale = (title, h1) => staleHeadings([[title, h1]]).length === 1;

test('a year that a founding word belongs to is not the year of the page, however recent it is', () => {
  const titles = [
    'متجر منذ ٢٠٢٣', 'متجر منذ عام ٢٠٢٣', 'متجر منذ العام ٢٠٢٣', 'متجر منذ \u200F٢٠٢٣', 'متجر تأسس ٢٠٢٣', 'شركة تأسست في ٢٠٢٣', 'شركة تأسست سنة 2023', 'दुकान स्थापित २०२३', '२०२३ में स्थापित दुकान',
    'দোকান স্থাপিত ২০২৩', 'দোকান স্থাপিতঃ ২০২৩', 'প্রতিষ্ঠিত ২০২৩', '২০২৩ সালে স্থাপিত দোকান', '২০২৩ সালে প্রতিষ্ঠিত দোকান', '（Ｃ）2023 園芸の道具', 'Since\u200B 2023: garden tools',
  ];
  for (const title of titles) assert.ok(!isStale(title, 'Programme 2026'), title);
  for (const title of ['متجر ٢٠٢٣', 'दुकान २०२३', 'দোকান ২০২৩', 'Shop 2023', 'पुनर्स्थापित २०२३', '২০২৩ সালে স্থাপিতব্য কেন্দ্র']) {
    assert.ok(isStale(title, 'Programme 2026'), `${title}: no such word, or only a part of another one (restored, to be founded)`);
  }
});

test('a year beside a word that can also stand for the year of the page counts for five years', () => {
  /** @type {((year: number|string) => string)[]} */
  const titles = [
    (year) => `दुकान की स्थापना ${year}`, (year) => `विद्यालय, स्थापना वर्ष ${year}`, (year) => `創業${year}年の宿`, (year) => `設立 ${year}年`, (year) => `創立：西暦${year}年`,
    (year) => `${year} से दुकान`, (year) => `${year} पासून दुकान`, (year) => `${year} देखि पसल`, (year) => `দোকান ${year} থেকে`, (year) => `${year} সাল থেকে দোকান`,
    (year) => `${year} سے دکان`, (year) => `${year}ء سے دکان`, (year) => `${year}年創業の宿`, (year) => `${year}設立`, (year) => `${year}年に創立`, (year) => `${year}年の創業`,
    // Japanese has no spaces between words, so a longer word counts too: a sale, a furniture shop, a taste since the founding.
    (year) => `創業祭${year}`, (year) => `${year}年創業家具店`, (year) => `${year}年創業以来の味`,
    // Since with an ending in Marathi; an invisible character inside a word and before one.
    (year) => `${year} पासूनचे दुकान`, (year) => `स्\u200Dथापना ${year}`, (year) => `${year}\u200B से दुकान`,
  ];
  for (const title of titles) {
    assert.deepEqual([isStale(title(2021), 'Programme 2026'), isStale(title(2020), 'Programme 2026')], [true, false], title(2020));
    assert.ok(!isStale(title('२०२५'), 'Programme 2026'), `${title('२०२५')}: in other digits no finding rests on the year`);
  }
  assert.deepEqual([isStale('Rules 2021', '2026 से नए नियम'), isStale('Rules 2020', '2026 से नए नियम')], [true, false], 'the heading names the uncertain year');
  assert.deepEqual([isStale('मेला २०२१', 'मेला 2026'), isStale('मेला २०२०', 'मेला 2026')], [true, false], 'so do digits of a language whose founding words are not all known');
  assert.ok(isStale('Fair 1998', 'Fair 2026'), 'nothing makes this year uncertain');
  assert.ok(isStale('創業1998年 カタログ2019', 'カタログ2026'), 'the word belongs to 1998, not to 2019');
  assert.deepEqual([12, 13].map((letters) => isStale(`創業${'の'.repeat(letters)}2019`, 'Programme 2026')), [false, true], 'at most 12 characters stand between the word and the year');
});

test('a longer word that begins or ends with such a word leaves no doubt about the year', () => {
  const titles = [
    // A sale, an army, a service; look, is seen, visible; has stayed; a feast, a restoration.
    'मानसून 2019 सेल', '2019 सेना भर्ती', '2019 सेवा केंद्र', 'आतिशबाज़ी 2019 देखिए', 'आतिशबाज़ी 2019 देखिये', 'ग्रहण 2019 देखियो', 'ग्रहण 2019 देखिने समय', 'শীর্ষে 2019 থেকেছে যে দল',
    'घटस्थापना मुहूर्त 2019', 'पुनर्स्थापना 2019',
  ];
  for (const title of titles) {
    assert.ok(isStale(title, 'Programme 2026'), title);
    assert.ok(isStale(title.replace('2019', '२०२१'), 'Programme 2026'), `${title}: in other digits the year still counts`);
  }
});

test('sxo.title.year_stale judges each mention of a year by its own digits and words, and a sure one settles it', () => {
  assert.ok(isStale('२०१९ से आपके साथ | मानसून सेल 2019', 'मानसून सेल 2026'), 'one with both doubts and one sure');
  assert.ok(isStale('2019 से आपके साथ | मानसून सेल 2019', 'मानसून सेल 2026'), 'one uncertain and one sure');
  assert.ok(!isStale('दुकान २०२३ से | Since 2023', 'Programme 2026'), 'one with both doubts and one a founding year');
  assert.ok(!isStale('ISO 9001:2015 | 2019 से दुकान', 'Programme 2026'), 'the newest year decides, and it is uncertain');
  assert.ok(isStale('𝟏𝟎 Tipps 2019', 'Tipps 2026'), 'behind digits that take two places each');
});

test('a text names a year with both doubts, although no finding rests on it', () => {
  assert.deepEqual(staleHeadings([
    ['मेला २०२४', 'मेला: २० दिसंबर २०२४ से १० जनवरी २०२५ तक'], // a fair from 20 December 2024 to 10 January 2025
    ['বাজেট ২০২৩', '২০২৩ থেকে ২০২৫ সালের বাজেট'], // the budget from 2023 to 2025
    ['सत्र २०२३-२०२४ से नए नियम', '२०२४ के नए नियम'], // new rules from the session 2023-2024 on, and of 2024
  ]), []);
});

test('sxo.title.year_stale tells a year nobody updated from a founding year and a price', () => {
  /** @type {[title: string, h1: string, stale: boolean][]} */
  const table = [
    ['हमारा विद्यालय | स्थापना वर्ष १९९८', 'प्रवेश सूचना २०२६', false], // our school, founding year 1998
    ['مطعمنا | تأسيس ١٩٩٨', 'عروض ٢٠٢٦', false], // our restaurant, founding 1998, by a word that is in no list
    ['ランチ２０００円から | 駅前の食堂', '２０２６年 春の献立', false], // lunch from 2000 yen
    ['हम २०२३ से आपके शहर में', 'त्योहार के ऑफर २०२६', false], // in your town since 2023
    ['२०२५ से नए नियम', '२०२६ से नए नियम', false], // new rules from 2025: out of date, but nothing tells it from the line above
    ['1 अप्रैल 2025 से लागू नए नियम', '1 अप्रैल 2026 से लागू नए नियम', true], // rules in force from 1 April, in the digits 0 to 9
    ['कलश स्थापना 2024 का मुहूर्त', 'कलश स्थापना 2025 का मुहूर्त', true], // the hour of a feast
    ['会社設立2024年版ガイド', '会社設立2025年版ガイド', true], // a guide to setting up a company, edition of 2024
    ['પરીક્ષા ૨૦૨૪', 'પરીક્ષા ૨૦૨૫', true], // an exam, in a language without a listed word
  ];
  for (const [title, h1, stale] of table) assert.equal(isStale(title, h1), stale, `${title} / ${h1}`);
});

test('a founding word that the rule learned later takes findings away and never makes one', () => {
  /** @type {[string, string][]} */
  const quiet = [
    ['मेला 2023', 'दुकान स्थापित 2023 | मेला 2026'], ['मेला 2023', '2023 में स्थापित दुकान | मेला 2026'], ['متجر 2023', 'متجر منذ 2023 | معرض 2026'], ['カフェ 2023', 'カフェ Since：2023 | メニュー2026'],
    ['मेला 2019 | दुकान स्थापित 2024', 'मेला 2022'], ['Fair 2023', 'Since\u200B 2023 | Fair 2026'],
  ];
  assert.deepEqual(staleHeadings(quiet), [], 'the year beside the word is still one the text names');
  assert.ok(isStale('मेला 2024 | 1998 में स्थापित', 'मेला 2026'), 'the newest year of the title is not the founding year');
  assert.ok(isStale('Season 2023 | © 2025 Club', 'Season 2024'), 'the older words leave their year out');
});

test('sxo.title.year_stale does not compare the years of two calendars', () => {
  // The Nepali calendar runs 56 to 57 years ahead: 2081 there began in 2024.
  assert.deepEqual(staleHeadings([['नतिजा 2024', 'नतिजा २०८१'], ['नतिजा २०८१', 'नतिजा 2025']]), []);
  assert.deepEqual([isStale('नतिजा 2024', 'नतिजा 2081'), isStale('Report 1990', 'Report 2040'), isStale('Report 1990', 'Report 2039')], [false, false, true], 'in the same digits: 50 years or more');
  assert.deepEqual(staleHeadings([['नतिजा २०८०', 'नतिजा २०८१']]), ['नतिजा २०८१'], 'both in the Nepali calendar');
  const { findings } = run([titled('/both', 'नतिजा 2024', 'नतिजा २०८२ (2025)')], 'sxo.title.year_stale');
  assert.equal(findings[0]?.evidence.expected, 'The heading\'s year (2025) in the title', 'the heading names the year in both');
});

test('sxo.title.script_mismatch judges a page whose text has no spaces between words', () => {
  const text = `<h1>園芸の道具</h1><p>${JAPANESE.slice(0, 230)}</p>`;
  const { stat, findings } = run([readPage('/ja/tools', text, { title: 'Garden tools' }), readPage('/ja/tools-2', text, { title: '園芸の道具 | Garden tools' })], 'sxo.title.script_mismatch');
  assert.deepEqual([stat?.applicable, findings.map((finding) => finding.url)], [2, [`${SITE}/ja/tools`]]);
});

test('sxo.title.script_mismatch fails a title without a letter of the page\'s primary writing system', () => {
  const text = (/** @type {Record<string, number>} */ scripts) => makeSecurity({ scripts });
  const { stat, findings } = run([
    titled('/en', 'Pricing plans', 'H', { security: text({ latin: 900 }) }),
    titled('/ja-brand', 'ユニクロ公式 | UNIQLO', 'H', { security: text({ cjk: 800, latin: 40 }) }),
    titled('/ru', 'Contact us', 'H', { security: text({ cyrillic: 700, latin: 30 }) }),
    titled('/mixed', 'Hello', 'H', { security: text({ latin: 500, arabic: 500 }) }),
    titled('/short', 'Hello', 'H', { word_count: 20, security: text({ cyrillic: 100 }) }),
  ], 'sxo.title.script_mismatch');
  assert.deepEqual([stat?.applicable, findings.length, findings[0]?.url], [3, 1, `${SITE}/ru`], 'no primary system, or under 50 words: not a unit');
  assert.equal(/** @type {any} */ (findings[0].evidence.observed).page_script, 'cyrillic');
});

test('sxo.title.no_heading_overlap is info and compares the title without its repeated site name with the h1', () => {
  const { stat, findings } = run([
    titled('/pricing', 'Pricing plans | Acme Store', 'Our pricing'),
    titled('/about', 'Our story | Acme Store', 'Company history'), titled('/short', 'Who we are | Acme Store', 'Team'),
    titled('/ja', '会社概要 | Acme', '会社について'),
  ], 'sxo.title.no_heading_overlap');
  assert.deepEqual([stat?.applicable, findings.length, findings[0]?.url, findings[0]?.weight], [2, 1, `${SITE}/about`, 0]);
});

test('sxo.title.no_heading_overlap meets words in capitals and words with invisible characters', () => {
  const pairs = {
    '/fest': ['Straßenfest im Juni', 'STRASSENFEST'], '/fest-2': ['Straßenfest im Mai', 'STRAẞENFEST'],
    '/kiralik': ['Kiralık evler', 'KİRALIK DAİRE'], '/kapi': ['KAPI KOLU', 'Kapı kolu çeşitleri'],
    '/backen': ['Bäckerei am Markt', 'Bäcke\u00ADrei'],
    // Between words: the zero-width space in Khmer (a hotel and a restaurant in Phnom Penh), the zero-width non-joiner in Persian (universities, a university).
    '/km': ['សណ្ឋាគារ\u200Bនៅ\u200Bភ្នំពេញ', 'ភោជនីយដ្ឋាន\u200Bភ្នំពេញ'], '/fa': ['دانشگاه\u200Cها', 'دانشگاه'],
    '/other': ['Kapı zilleri', 'Merhaba deniz'],
  };
  const { stat, findings } = run(Object.entries(pairs).map(([path, [title, h1]]) => titled(path, title, h1)), 'sxo.title.no_heading_overlap');
  assert.deepEqual([stat?.applicable, findings.map((finding) => finding.url)], [8, [`${SITE}/other`]]);
});

test('sxo.title.no_heading_overlap passes a start page whose heading is the site name, and only the start page', () => {
  const home = titled('/', 'Alfama Walks: small-group walking tours of Lisbon', 'Alfama Walks');
  const tours = titled('/tours', 'Tours | Alfama Walks', 'Our tours');
  const start = run([home, tours, titled('/pricing', 'Pricing | Acme', 'Acme rocks'), titled('/faq', 'Questions answered | Acme', 'FAQ')], 'sxo.title.no_heading_overlap');
  assert.deepEqual(start.findings.map((finding) => finding.url).sort(), [`${SITE}/faq`, `${SITE}/pricing`]);
  assert.equal(start.stat?.applicable, 4);
  const inner = run([titled('/', 'Tours | Alfama Walks', 'Our tours'), titled('/intro', 'Alfama Walks: small-group walking tours of Lisbon', 'Alfama Walks')], 'sxo.title.no_heading_overlap');
  assert.deepEqual(inner.findings.map((finding) => finding.url), [`${SITE}/intro`], 'the same title and heading on an inner page fail');
  const redirected = run([makeRedirect(`${SITE}/`, `${SITE}/en/`), titled('/en/', 'Alfama Walks: small-group walking tours of Lisbon', 'Alfama Walks'), tours], 'sxo.title.no_heading_overlap');
  assert.deepEqual(redirected.findings, [], 'the start page is the one the start URL redirects to');
  const logo = run([
    titled('/', 'Acme Plumbing: boilers and heating', 'Acme Plumbing'),
    titled('/refunds', 'Refund policy | Acme Plumbing', 'Acme Plumbing'), titled('/jobs', 'Jobs and careers | Acme Plumbing', 'Acme Plumbing'),
    titled('/prices', 'Boiler repair prices | Harbor Lane Plumbing', 'Plumbing'), titled('/about', 'About | Harbor Lane Plumbing', 'Harbor Lane'),
  ], 'sxo.title.no_heading_overlap');
  assert.deepEqual(logo.findings.map((finding) => finding.url).sort(), [`${SITE}/about`, `${SITE}/jobs`, `${SITE}/prices`, `${SITE}/refunds`], 'a logo in the h1 of inner pages is reported');
});

test('sxo.title.no_heading_overlap compares a heading without a long word word for word', () => {
  // Regression: a page titled "İş: yapay zekâ ajanları — Ada Lovelace" with the heading "İş" (work) was reported,
  // because a heading without a word of four or more letters could never share one.
  const { stat, findings } = run([
    titled('/', 'Ada Lovelace — Home page', 'Ada Lovelace'),
    titled('/is', 'İş: yapay zekâ ajanları — Ada Lovelace', 'İş'),
    titled('/faq', 'Questions answered — Ada Lovelace', 'FAQ'),
  ], 'sxo.title.no_heading_overlap');
  assert.equal(stat?.applicable, 3);
  assert.deepEqual(findings.map((finding) => finding.url), [`${SITE}/faq`], 'a short heading that is not in the title still fails');
});

test('sxo.title.no_heading_overlap passes the start page in another language, named by the start page\'s hreflang', () => {
  // Regression: the Turkish home page of a personal site, "Ada Lovelace — Resmi Web Sitesi" with the heading
  // "Ada Lovelace", failed because only the start page itself was allowed a heading that is the site name.
  const hreflang = [
    { hreflang: 'en', href: '/', url: `${SITE}/`, source: /** @type {const} */ ('html') },
    { hreflang: 'tr', href: '/tr', url: `${SITE}/tr`, source: /** @type {const} */ ('html') },
  ];
  const home = titled('/', 'Ada Lovelace — Official Website', 'Ada Lovelace', { hreflang });
  const tr = titled('/tr', 'Ada Lovelace — Resmi Web Sitesi', 'Ada Lovelace', { hreflang });
  const about = titled('/tr/about', 'Hakkımda — Ada Lovelace', 'Ada Lovelace');
  const { stat, findings } = run([home, tr, about], 'sxo.title.no_heading_overlap');
  assert.equal(stat?.applicable, 3);
  assert.deepEqual(findings.map((finding) => finding.url), [`${SITE}/tr/about`], 'an inner page whose heading is the site name still fails');
  const unnamed = run([titled('/', 'Ada Lovelace — Official Website', 'Ada Lovelace'), titled('/tr', 'Ada Lovelace — Resmi Web Sitesi', 'Ada Lovelace')], 'sxo.title.no_heading_overlap');
  assert.deepEqual(unnamed.findings.map((finding) => finding.url), [`${SITE}/tr`], 'without hreflang the page is an inner page');
});

test('the viewport rule follows axe: user-scalable no or 0 and a maximum-scale below 2 block zooming', () => {
  for (const value of ['width=device-width, user-scalable=no', 'width=device-width,user-scalable=0', 'maximum-scale=1.0', 'initial-scale=1; maximum-scale=1.5', 'user-scalable=0.5']) assert.notEqual(zoomBlocker(value), null, value);
  for (const value of ['width=device-width, initial-scale=1', 'maximum-scale=2', 'maximum-scale=5, user-scalable=yes', 'maximum-scale=-1', 'user-scalable=1', 'maximum-scale=device-width', 'user-scalable']) assert.equal(zoomBlocker(value), null, value);
});

test('sxo.mobile.zoom_disabled fails a page whose viewport blocks zooming', () => {
  const { stat, findings } = run([
    makePage({ url: `${SITE}/ok` }), makePage({ url: `${SITE}/bad`, viewport: 'width=device-width, maximum-scale=1, user-scalable=no' }), makePage({ url: `${SITE}/none`, viewport: null }),
  ], 'sxo.mobile.zoom_disabled');
  assert.deepEqual([stat?.applicable, findings.length, /** @type {any} */ (findings[0].evidence.observed).blocks_zoom], [2, 1, 'maximum-scale=1']);
});

test('sxo.interstitial.redirect_gate fails a page three internal URLs redirect to with their address in its query, on or off the site', () => {
  const gate = (/** @type {string} */ path, /** @type {string} */ to) => makeRedirect(`${SITE}${path}`, to);
  const enc = encodeURIComponent;
  const { stat, findings } = run([
    makePage({ url: `${SITE}/consent` }),
    gate('/', `${SITE}/consent?returnUrl=${enc('/')}`), gate('/a', `${SITE}/consent?returnUrl=${enc('/a')}`), gate('/b', `${SITE}/consent?returnUrl=${enc(`${SITE}/b`)}`),
    gate('/x', 'https://age.example.org/check?next=' + enc(`${SITE}/x`)), gate('/y', 'https://age.example.org/check?next=' + enc(`${SITE}/y`)), gate('/z', 'https://age.example.org/check?next=' + enc(`${SITE}/z`)),
    gate('/old1', `${SITE}/`), gate('/old2', `${SITE}/`), gate('/old3', `${SITE}/`),
    gate('/account', `${SITE}/login?next=%2Faccount`), gate('/orders', `${SITE}/login?next=%2Forders`), gate('/wishlist', `${SITE}/login?next=%2Fwishlist`),
  ], 'sxo.interstitial.redirect_gate');
  assert.deepEqual([stat?.applicable, stat?.failed], [3, 2], 'old URLs moved to the home page pass; a login page is not a unit');
  assert.deepEqual(findings.map((finding) => finding.url), ['https://age.example.org/check', `${SITE}/consent`]);
  assert.deepEqual(/** @type {any} */ (findings[1].evidence.observed).parameters, ['returnUrl']);
  assert.equal(findings[1].confidence, 'likely');
  assert.equal(run([gate('/a', `${SITE}/consent?r=%2Fa`), gate('/b', `${SITE}/consent?r=%2Fb`)], 'sxo.interstitial.redirect_gate').stat?.applicable, 0, 'two redirects are not enough');
});

test('redirects to an error page, a sign-on page or a checkout are not gates; an author page or a paywall elsewhere is reported as seen', () => {
  const to = (/** @type {string} */ target) => ['/a', '/b', '/c'].map((path) => makeRedirect(`${SITE}${path}`, `${target}${encodeURIComponent(`${SITE}${path}`)}`));
  const units = (/** @type {string} */ target, /** @type {object} */ overrides = {}) => run(to(target).map((page) => ({ ...page, ...overrides })), 'sxo.interstitial.redirect_gate');
  for (const target of [`${SITE}/404?path=`, `${SITE}/page-not-found?u=`, `${SITE}/saml2/idp/SSOService.php?RelayState=`, `${SITE}/checkout?return=`, `${SITE}/cart?back=`, `https://id.example.org/oauth2/authorize?redirect_uri=`]) {
    assert.equal(units(target).stat?.applicable, 0, target);
  }
  assert.equal(units(`${SITE}/consent?r=`, { final_status: 404 }).stat?.applicable, 0, 'a target that answered with an error is left out');
  const author = units(`${SITE}/author/x?back=`).findings;
  assert.equal(author.length, 1);
  assert.equal(author[0].title, 'Several pages redirect to one page that carries their address');
  assert.equal(author[0].evidence.detail, '3 internal URLs redirect to this page, each carrying its own address in the query.');
  assert.doesNotMatch(author[0].recommendation, /consent or age question/);
  assert.equal(units('https://pay.example.org/subscribe?return=').findings.length, 1);
});

test('a parameter carries the address of a page only as an address or a path, not as a word (rule set 0.3.10)', () => {
  const enc = encodeURIComponent;
  /** The parameters that are reported when each path redirects to its target. @param {string[]} paths @param {(path: string) => string} target */
  const reported = (paths, target) => {
    const { stat, findings } = run(paths.map((path) => makeRedirect(`${SITE}${path}`, `${SITE}${target(path)}`)), 'sxo.interstitial.redirect_gate');
    assert.equal(stat?.applicable, 1, 'the page they redirect to is looked at');
    return findings.map((finding) => /** @type {any} */ (finding.evidence.observed).parameters);
  };
  /** @type {[string, string[], (path: string) => string][]} */
  const carried = [
    ['a path', ['/', '/a', '/b'], (path) => `/ask?x=1&r=${enc(path)}`],
    ['a path encoded twice', ['/', '/a', '/b'], (path) => `/ask?r=${enc(enc(path))}`],
    ['an address', ['/', '/a', '/b'], (path) => `/ask?r=${enc(`${SITE}${path}`)}`],
    ['an address encoded twice', ['/', '/a', '/b'], (path) => `/ask?r=${enc(enc(`${SITE}${path}`))}`],
    ['an address with a scheme in capitals', ['/', '/a', '/b'], (path) => `/ask?r=${enc(`HTTPS://example.test${path}`)}`],
    ['an address without a scheme', ['/', '/a', '/b'], (path) => `/ask?r=${enc(`//example.test${path}`)}`],
    ['the path of three pages', ['/about', '/team', '/jobs'], (path) => `/consent?r=${enc(path)}`],
  ];
  for (const [what, paths, target] of carried) assert.deepEqual(reported(paths, target), [['r']], what);
  /** @type {[string, string[], (path: string) => string][]} */
  const words = [
    ['a language', ['/de', '/fr', '/tr'], (path) => `/choose?lang=${path.slice(1)}`],
    ['the name of a page', ['/about', '/team', '/jobs'], (path) => `/index.php?p=${path.slice(1)}`],
    ['an id', ['/123', '/124', '/125'], (path) => `/item?id=${path.slice(1)}`],
    ['a search word', ['/topic/kilns.html', '/topic/glazes.html', '/topic/clays.html'], (path) => `/search?q=${path.slice(7)}`],
    ['a path without its first slash', ['/shoes', '/hats', '/bags'], (path) => `/shop?path=${enc(`${path.slice(1)}/`)}`],
    ['the path of another page', ['/a', '/b', '/c'], () => '/ask?r=%2Fz'],
    // Known limit of the row in CHECKS-SPEC.md: nothing tells the address of a gate from the words above.
    ['an address relative to the page', ['/about', '/team', '/jobs'], (path) => `/consent?redirect=${path.slice(1)}`],
  ];
  for (const [what, paths, target] of words) assert.deepEqual(reported(paths, target), [], what);
});

test('a founding or copyright year is not read as the year the page is about', () => {
  const { findings, stat } = run([
    titled('/since', 'Since 1999 - Acme', 'Acme: established 2005'),
    titled('/est', 'Acme, est. 2001', 'Report 2026'),
    titled('/de', 'Seit 1998 für Sie da', 'Neuheiten 2026'),
    titled('/hi', 'दुकान स्थापित 1998', 'मेला 2026'),
    titled('/real', 'Best laptops 2025 - Acme', 'Best laptops 2026'),
  ], 'sxo.title.year_stale');
  assert.deepEqual([stat?.applicable, findings.map((finding) => finding.url)], [1, [`${SITE}/real`]]);
});

test('sxo.title.no_heading_overlap counts the letters of a word as written, not those of its capitals', () => {
  // "Maß" has three letters, MASS four. Without the part that two titles share, this title has no word of four.
  const { stat, findings } = run([titled('/mass', 'Maß | Unsere Werkstatt', 'Maßanfertigung'), titled('/holz', 'Holzarten | Unsere Werkstatt', 'Holzarten')], 'sxo.title.no_heading_overlap');
  assert.deepEqual([stat?.applicable, findings.length], [1, 0]);
  // Nor has a heading of these three: it is compared word for word.
  assert.equal(run([titled('/cut', 'Maß und Schnitt | Unsere Werkstatt', 'Maß')], 'sxo.title.no_heading_overlap').findings.length, 0);
});

test('each check names the day its documentation was last read against its rule', () => {
  const read = Object.fromEntries(checks.map((check) => [check.id, check.last_verified]));
  for (const id of ['sxo.title.half_empty', 'sxo.title.year_stale', 'sxo.title.no_heading_overlap', 'sxo.interstitial.redirect_gate']) assert.equal(read[id], '2026-12-25', id);
  assert.equal(read['sxo.title.script_mismatch'], '2026-11-14', 'only the word count it reads changed since');
});

test('the viewport rule fails a blocking value even when a later one allows zooming, as axe-core (2026-10-09) and the ACT rule do', () => {
  assert.equal(zoomBlocker('user-scalable=no, user-scalable=yes'), 'user-scalable=no');
  assert.equal(zoomBlocker('maximum-scale=1, maximum-scale=5'), 'maximum-scale=1');
});

test('a heading of several lines shares its words with the title, and its years are read one by one (rule set 0.3.9)', () => {
  /** The title, the markup of the h1, what is reported on the page, and what rule set 0.3.8 reported where that was another. @type {[string, string, string[], string[]?][]} */
  const rows = [
    ['Horaires d’hiver', 'Nos<br/>horaires', [], ['no_heading_overlap']], ['Kış tarifesi', '<div>Yeni</div><div>Tarifesi</div>', [], ['no_heading_overlap']],
    ['Prices 2024', 'Prices 2025<br>2026', ['year_stale'], []], ['Prices 2025', 'Prices 2025<br>2026', []],
    // The page shows two words, so the title names another one: a word cut by a line break is the price of this rule.
    ['Fahrplan im Winter', 'Fahr<br>plan', ['no_heading_overlap'], []],
    ['冬の時刻表', '冬の<br>時刻表', []], ['Winter', '<div style="display:inline-block">Win</div><div style="display:inline-block">ter</div>', []],
  ];
  for (const [title, h1, reported] of rows) {
    const { findings } = runChecks(checks, buildContext(makeCrawl({ pages: [readPage('/p', `<h1>${h1}</h1>`, { lang: 'x', title })] })), { modules: ['sxo'], detectedAt: '2026-12-25T00:00:00.000Z' });
    assert.deepEqual(findings.map((finding) => finding.check_id).filter((id) => id.startsWith('sxo.title.')), reported.map((name) => `sxo.title.${name}`), h1);
  }
});
