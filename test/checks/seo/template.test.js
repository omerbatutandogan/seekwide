import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SITE, makePage } from '../../helpers/factories.js';
import { readPage } from '../../helpers/unspaced-text.js';
import { jaccard, shingles, urlPattern } from '../../../plugin/server/src/checks/seo/template.js';
import { audit } from './helpers.js';

const ID = 'seo.content.template_near_duplicate';
const MENU = 'Home Services About Contact Call us today for a free quote from our friendly team.';
const BODY = 'We offer fast and reliable plumbing repairs, drain cleaning, leak detection, water heater installation and emergency callouts. Our licensed plumbers arrive on time, explain every job before starting and guarantee the work for two full years. Book online or call our office to arrange a visit at a time that suits you and your family.';

/** @param {string} path @param {string} text @param {number} [words] */
const page = (path, text, words = 80) => makePage({ url: `${SITE}${path}`, text_excerpt: text, text_hash: `h-${text}`, word_count: words });
const CITIES = ['istanbul', 'ankara', 'izmir', 'bursa', 'antalya', 'konya'];
const cityPage = (/** @type {string} */ city) => page(`/plumber/${city}`, `${MENU} Plumber in ${city}. ${BODY} Serving ${city} and nearby areas.`);
/** Pages outside the pattern that share only the menu. */
const others = ['/about/team', '/blog/pipes', '/blog/winter', '/blog/heaters'].map((path, i) => page(path, `${MENU} ${'Unique article text number '.repeat(3)}${i} ${path} about something entirely different ${'word'.repeat(i + 1)} with its own sentences and ideas that nothing else on the site repeats at all here.`));

test('the URL pattern replaces the last segment; one segment has none', () => {
  assert.equal(urlPattern('https://acme.test/plumber/istanbul'), 'acme.test/plumber/*');
  assert.equal(urlPattern('https://acme.test/plumber/istanbul/'), 'acme.test/plumber/*');
  assert.equal(urlPattern('https://acme.test/istanbul'), null);
  assert.ok(Math.abs(jaccard(shingles('a b c d'), shingles('a b c e')) - 1 / 3) < 1e-9);
});

test('six city pages with one template are reported once, with the pattern', () => {
  const { stat, findings } = audit(ID, { pages: [...CITIES.map(cityPage), ...others] });
  assert.deepEqual([stat.applicable, stat.failed], [1, 1]);
  const [finding] = findings;
  assert.equal(finding.severity, 'info');
  assert.equal(finding.url, `${SITE}/plumber/ankara`);
  assert.equal(finding.related_urls?.length, 5);
  assert.deepEqual({ ...finding.evidence.observed, lowest_similarity: undefined }, { url_pattern: '/plumber/*', pages_in_pattern: 6, similar_pages: 6, lowest_similarity: undefined });
  assert.ok(finding.evidence.observed.lowest_similarity >= 0.8);
  assert.doesNotMatch(JSON.stringify([finding.title, finding.evidence, finding.recommendation]), /spam|abuse/i);
});

test('fewer than five, identical copies, different texts and short pages pass or are not units', () => {
  assert.equal(audit(ID, { pages: CITIES.slice(0, 4).map(cityPage) }).stat.applicable, 0, 'four pages are no pattern');
  const same = CITIES.map((city) => ({ ...cityPage('x'), url: `${SITE}/plumber/${city}` }));
  assert.deepEqual([audit(ID, { pages: same }).stat.applicable, audit(ID, { pages: same }).stat.failed], [1, 0], 'identical copies are duplicate_body\'s');
  const distinct = CITIES.map((city, i) => page(`/blog/${city}`, `${MENU} ${others[i % others.length].text_excerpt.slice(MENU.length)} ${city} ${BODY.split(' ').reverse().slice(i * 8).join(' ')}`));
  assert.equal(audit(ID, { pages: [...distinct, ...others] }).stat.failed, 0);
  assert.equal(audit(ID, { pages: CITIES.map((city) => ({ ...cityPage(city), word_count: 49 })) }).stat.applicable, 0);
});

test('a menu the whole site shares does not make different pages similar', () => {
  const menu = `${MENU} ${BODY}`;
  const pages = CITIES.map((city, i) => page(`/guides/${city}`, `${menu} ${`${city} guide part ${i} `.repeat(2)}${others[i % 4].text_excerpt.slice(MENU.length)}`));
  const site = others.map((other) => ({ ...other, text_excerpt: `${menu} ${other.text_excerpt}` }));
  assert.equal(audit(ID, { pages: [...pages, ...site] }).stat.failed, 0);
});

test('a combining mark is part of the word it stands in', () => {
  const german = 'Für Gäste öffnen wir früh und schließen spät, auch an Feiertagen.';
  assert.equal(shingles(german.normalize('NFD')).size, shingles(german).size);
  const city = (/** @type {string} */ name) => shingles(`Nakliye ekibimiz ${name} içinde her gün çalışır.`).size;
  assert.equal(city('İstanbul'), city('Bursa'), 'the small letter of İ is i and a combining dot');
});

test('pages without spaces between words: city pages are nearly the same, articles on different subjects are not', () => {
  const roofs = ['仙台', '金沢', '松本', '高松', '福岡', '長崎'].map((city, i) => readPage(`/shuuri/${i}`, `<p>${city}で雨漏りにお困りの方へ。私たちは屋根の点検と修理を専門にしています。ご連絡をいただいた日のうちに職人が伺い、屋根に上って写真を撮り、どこが傷んでいるかを画面でお見せします。見積もりは無料で、その場で契約をお願いすることはありません。瓦のずれや板金の浮きは半日ほどで直り、葺き替えが必要なときは足場の期間も含めて日程をお知らせします。工事のあとは十年間の保証を付け、台風の前には無料で点検に伺います。${city}市内なら出張費はいただきません。お急ぎのときは夜間でも電話でご相談ください。</p>`));
  const cooling = ['เชียงใหม่', 'ขอนแก่น', 'ภูเก็ต', 'ระยอง', 'หาดใหญ่'].map((city, i) => readPage(`/lang-air/${i}`, `<p>บริการล้างเครื่องปรับอากาศถึงบ้านใน${city} ช่างของเรามาถึงตรงเวลา ปูผ้ากันเปื้อนก่อนเริ่มงาน และทำความสะอาดให้เรียบร้อยหลังเสร็จงานทุกครั้ง เราตรวจน้ำยา วัดความเย็น และบอกราคาก่อนลงมือเสมอ ถ้าต้องเปลี่ยนอะไหล่เราจะให้ดูของเก่าและใบรับประกันของใหม่ งานล้างหนึ่งเครื่องใช้เวลาประมาณหนึ่งชั่วโมง ลูกค้าเลือกวันและเวลาได้เองทางโทรศัพท์ รวมถึงวันเสาร์และวันอาทิตย์ หากเครื่องไม่เย็นภายในสามสิบวันเรากลับไปแก้ไขให้โดยไม่คิดเงิน ลูกค้าใน${city}ไม่ต้องจ่ายค่าเดินทาง</p>`, { lang: 'th' }));
  const articles = [
    'パンを焼く前の晩に粉と水と少しの酵母を混ぜ、冷蔵庫でゆっくり寝かせます。朝になったら台に打ち粉をして生地をやさしく丸め、布をかけて三十分ほど休ませてください。オーブンは鉄鍋ごとよく温めておくと、皮がぱりっと仕上がります。焼き上がったらすぐに切らず、網の上で冷ますことが大切です。残ったパンは薄く切って凍らせれば、二週間はおいしさが続きます。',
    '冬の夜空を見るなら、月の出ていない日を選びましょう。まず東の空に並ぶ三つの星を探すと、そこから明るい星をたどっていけます。双眼鏡があれば、ぼんやりした雲のような星の集まりも見えてきます。目が暗さに慣れるまで十五分はかかるので、懐中電灯には赤い紙を貼っておくと便利です。厚い手袋と温かい飲み物があると長く楽しめます。',
    '金魚を飼い始めたら、水槽の水は一度に全部替えず、三分の一ずつ替えるようにします。新しい水は一日くみ置きして、温度をそろえてから静かに注ぎます。餌は二分で食べ切れる量にとどめ、食べ残しはすぐに取り除いてください。泳ぎ方が傾いてきたら、餌を一日休ませて様子を見ます。水草を入れると隠れる場所ができて、魚が落ち着きます。',
    '登山靴は夕方に選ぶのがよいと言われます。足は一日のうちに少しむくむからです。厚手の靴下をはいて試し、つま先に指一本分の余裕があるか、かかとが浮かないかを確かめましょう。買ったばかりの靴でいきなり長い道を歩くと、まめができやすくなります。近所の坂道で何度か慣らし、帰ったら泥を落として日陰で乾かすと長持ちします。',
    '古い地図を読むと、今はない川や橋の名前が見つかります。まず神社や寺のように動かない目印を探し、現在の地図と重ねてみてください。道の曲がり方が不自然な場所は、昔の水路の跡であることが多いものです。図書館では複写を頼めることもありますが、傷みやすい資料は係の人に相談してから広げましょう。歩いて確かめると、さらに発見があります。',
    '水彩画では、明るい色から先に塗り、暗い色をあとから重ねます。紙はたっぷりの水で湿らせ、板にテープで留めておくと波打ちません。筆は太いものと細いものの二本があれば十分です。失敗したと思っても、乾く前なら布で軽く押さえると色が抜けます。描き終えたら筆先を整え、穂を上にして立てておくと、毛が傷まずに済みます。',
  ].map((article, i) => readPage(`/yomimono/${i}`, `<nav>ホーム 読み物 店について お問い合わせ</nav><p>${article}</p><p>記事の内容についてのご質問は、お問い合わせのページからお寄せください。</p>`));
  const { stat, findings } = audit(ID, { pages: [...roofs, ...cooling, ...articles] });
  assert.deepEqual([stat.applicable, stat.failed], [3, 2]);
  const observed = findings.map((finding) => /** @type {{url_pattern: string, similar_pages: number, lowest_similarity: number}} */ (finding.evidence.observed));
  assert.deepEqual(observed.map((group) => [group.url_pattern, group.similar_pages]), [['/lang-air/*', 5], ['/shuuri/*', 6]]);
  for (const group of observed) assert.ok(group.lowest_similarity >= 0.8, `${group.url_pattern}: ${group.lowest_similarity}`);
});

test('reads only the excerpt, never the whole text a page keeps for internal link suggestions', () => {
  const excerptOnly = audit(ID, { pages: [...CITIES.map(cityPage), ...others] });
  const whole = CITIES.map((city, i) => ({ ...cityPage(city), body_text: `${cityPage(city).text_excerpt} ${`${city} story ${i} with words of its own `.repeat(200)}` }));
  const withWhole = audit(ID, { pages: [...whole, ...others] });
  assert.deepEqual(withWhole.findings.map((finding) => finding.evidence), excerptOnly.findings.map((finding) => finding.evidence));
  assert.deepEqual([withWhole.stat.applicable, withWhole.stat.failed], [1, 1]);
});
