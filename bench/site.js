// The website the speed benchmark audits: 200 pages of a made-up bicycle shop,
// built in memory and byte for byte the same on every call. It looks like a
// small business's site on a common CMS: one theme with inline styles, scripts
// and icons, a menu twice (wide and narrow screens), a cookie banner, product,
// category and blog templates, JSON-LD, forms, srcsets, 40 to 150 KB of HTML
// per page, a Turkish and a Japanese part. The mistakes are those such sites
// make: some in the theme, so on every page, most on single pages (the SLIPS
// tables), so that many checks have both something to pass and something to
// report, and the hash of the findings notices when one of them changes.

/** @typedef {import('./server.js').Route} Route */
/** @typedef {'en'|'tr'|'ja'} Lang */
/** @typedef {() => number} Random */
/** @typedef {{label: string, href: string}} Link */

/**
 * One page. Whatever is left out is what the theme does when nobody touches it.
 * @typedef {Object} Page
 * @property {string} path
 * @property {string} title                Empty leaves the element out.
 * @property {string} main                 The HTML of the page's own content.
 * @property {Lang} [lang]                 The language of the theme's texts.
 * @property {string} [langTag]            What the lang attribute says when not that; empty leaves it out.
 * @property {string|null} [description]   Null leaves the tag out.
 * @property {string[]} [canonicals]
 * @property {string} [early]              Markup a plugin puts before the tags of the head.
 * @property {string} [head]               More tags at the end of the head.
 * @property {string} [ogUrl]
 * @property {string|null} [ogImage]       Null leaves the tag out.
 * @property {string} [viewport]           Empty leaves the tag out.
 */

const SHOP = 'Halden Cycles';
const UPLOADS = '/wp-content/uploads';

/**
 * Numbers from 0 up to 1 that depend only on `seed` (FNV-1a to start, mulberry32 to go on).
 * @param {string} seed
 * @returns {Random}
 */
function seeded(seed) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ /** @type {number} */ (char.codePointAt(0)), 16777619) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** @template T @param {Random} random @param {T[]} list */
const pick = (random, list) => list[Math.floor(random() * list.length)];
/** @param {Random} random @param {number} low @param {number} high  Whole numbers, both ends included. */
const between = (random, low, high) => low + Math.floor(random() * (high - low + 1));
/** @template T @param {number} count @param {(i: number) => T} make */
const times = (count, make) => Array.from({ length: count }, (_, i) => make(i));
/** @param {string} text */
const slug = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// --- Text

/** Sentences with slots for words, so that every page has text of its own. @type {Record<Lang, Record<string, string[]>>} */
const WORDS = {
  en: {
    noun: ['frame', 'saddle', 'chain', 'front brake', 'rear hub', 'luggage rack', 'tyre', 'dynamo light', 'basket', 'bell', 'lock', 'floor pump', 'wheel', 'gear cable', 'pedal', 'handlebar', 'mudguard', 'battery'],
    quality: ['sturdy', 'light', 'second-hand', 'quiet', 'repairable', 'plain', 'waterproof', 'hand-built', 'reliable', 'well-worn'],
    place: ['the harbour', 'the old town', 'the ferry landing', 'the river path', 'the market square', 'the lighthouse', 'the station', 'the canal'],
    sentence: [
      'We check the {noun} and the {noun} of every bike before it leaves the workshop near {place}.',
      'A {quality} {noun} costs a little more, but it lasts through {n} winters on salted roads.',
      'If the {noun} rattles on the cobbles by {place}, bring it in and we look at it while you wait.',
      'Most riders notice the {noun} first; after {n} kilometres they talk about the {noun} instead.',
      'Our mechanics keep a {quality} {noun} in stock, because the original part can take {n} days to arrive.',
      'You can try it on the way to {place} and back, which is about {n} minutes with a {quality} {noun}.',
      'For a commute of {n} kilometres we suggest a {quality} {noun} and a {noun} that needs no tools.',
      'The {noun} is covered for {n} months, the {noun} for as long as you own the bike.',
      'Rain is no reason to stay at home: a {quality} {noun} and a dry {noun} do most of the work.',
      'When children ride along to {place}, the {noun} has to be {quality} and easy to reach.',
      'Nobody needs {n} gears in this town, but everybody needs a {noun} that stops in the wet.',
      'Ask for the {quality} version if you leave your bike at {place} overnight.',
      'We wrote down what we learned about the {noun} in {n} years, and we still add to it every spring.',
      'Clean the {noun} with warm water, let it dry, then put one drop of oil where the {noun} meets it.',
    ],
  },
  tr: {
    noun: ['kadro', 'sele', 'zincir', 'ön fren', 'arka göbek', 'bagaj', 'lastik', 'dinamo lambası', 'sepet', 'zil', 'kilit', 'pompa', 'jant', 'vites kablosu', 'pedal', 'gidon', 'çamurluk', 'batarya'],
    quality: ['sağlam', 'hafif', 'ikinci el', 'sessiz', 'tamiri kolay', 'sade', 'su geçirmez', 'el yapımı', 'güvenilir'],
    place: ['limana', 'eski şehre', 'vapur iskelesine', 'nehir yoluna', 'çarşıya', 'deniz fenerine', 'istasyona'],
    sentence: [
      'Atölyeden çıkan her bisiklette {noun} ve {noun} tek tek kontrol edilir.',
      'Daha {quality} bir {noun} biraz pahalıdır, ama {n} kış boyunca dayanır.',
      'Yolda {noun} ses yapıyorsa uğrayın, siz beklerken bakalım; {place} giderken yolumuzun üstündesiniz.',
      'Çoğu müşterimiz önce {noun} hakkında soru sorar, {n} kilometre sonra ise {noun} konuşulur.',
      'Yedek {noun} her zaman dükkânda bulunur, çünkü özgün parçanın gelmesi {n} gün sürebilir.',
      'Bisikleti denemek için {place} kadar gidip dönebilirsiniz; yol yaklaşık {n} dakika sürer.',
      'Günde {n} kilometre yol yapıyorsanız size {quality} bir {noun} öneririz.',
      'Yağmurlu günlerde {quality} bir {noun} ve kuru bir {noun} işin çoğunu görür.',
      'Çocuklarla {place} gidecekseniz {noun} hem {quality} olmalı hem de kolay ulaşılmalı.',
      'Temizlik için ılık su yeter; kuruduktan sonra {noun} üzerine bir damla yağ damlatın.',
    ],
  },
  ja: {
    noun: ['フレーム', 'サドル', 'チェーン', '前ブレーキ', '後輪ハブ', '荷台', 'タイヤ', 'ライト', 'かご', 'ベル', '鍵', '空気入れ', '車輪', '変速ワイヤー', 'ペダル', 'ハンドル', '泥よけ', 'バッテリー'],
    quality: ['丈夫な', '軽い', '中古の', '静かな', '直しやすい', '防水の', '手作りの', '信頼できる'],
    place: ['港', '旧市街', '船着き場', '川沿いの道', '市場', '灯台', '駅前'],
    sentence: [
      'お渡しの前に、すべての自転車の{noun}と{noun}を工房で点検しています。',
      '{quality}{noun}は少し高くなりますが、{n}回の冬を越えて長く使えます。',
      '{place}の石畳で{noun}の音が気になったら、お持ちください。お待ちの間に確認します。',
      '多くのお客様はまず{noun}を気にされますが、{n}キロ走ると{noun}の話になります。',
      '純正部品は届くまで{n}日かかることがあるため、{quality}{noun}を常に用意しています。',
      '{place}まで往復して試乗できます。およそ{n}分の道のりです。',
      '毎日{n}キロ走る方には、{quality}{noun}をおすすめします。',
      '雨の日でも、{quality}{noun}と乾いた{noun}があれば安心です。',
      'お子様と{place}へ出かけるなら、{noun}は手の届く場所に付けてください。',
      'ぬるま湯で洗い、よく乾かしてから、{noun}に油を一滴さしてください。',
    ],
  },
};

/** @param {Random} random @param {Lang} lang */
const sentence = (random, lang) => pick(random, WORDS[lang].sentence)
  .replace(/\{(\w+)\}/g, (_, slot) => (slot === 'n' ? String(between(random, 3, 90)) : pick(random, WORDS[lang][slot])));
/** @param {Random} random @param {Lang} lang @param {number} [count] */
const prose = (random, lang, count = between(random, 3, 6)) => times(count, () => sentence(random, lang)).join(lang === 'ja' ? '' : ' ');
/** @param {Random} random @param {Lang} lang @param {number} count */
const paragraphs = (random, lang, count) => times(count, () => `<p class="wp-block-paragraph">${prose(random, lang)}</p>`).join('\n');

// --- What the shop sells and writes

const CATEGORIES = ['City bikes', 'Touring bikes', 'Kids bikes', 'E-bikes', 'Cargo bikes', 'Parts', 'Clothing', 'Accessories'];
const MODELS = ['Fjord', 'Skagen', 'Lofoten', 'Tern', 'Marlin', 'Osprey', 'Pilot', 'Beacon', 'Anker', 'Sund'];
const PRODUCTS = CATEGORIES.flatMap((category, c) => MODELS.map((model, i) => {
  const name = `${model} ${c + 2} ${category.replace(/s$/, '')}`;
  return { name, category, path: `/product/${slug(name)}/`, price: 24 + ((i * 7 + c * 13) % 40) * 35, id: 1000 + c * 100 + i };
}));
const POSTS = ['How to choose', 'When to replace', 'What we learned about', 'A winter with', 'Five mistakes with', 'Cleaning', 'Riding far with', 'The quiet history of', 'What it costs to repair', 'Buying second-hand:', 'Measuring', 'Questions we get about']
  .flatMap((start, s) => times(4, (i) => {
    const title = `${start} your ${WORDS.en.noun[(s * 4 + i) % 18]}${s > 5 ? ` on ${WORDS.en.place[(s + i) % 8]}` : ''}`;
    return { title, path: `/blog/${slug(title)}/`, day: `2026-${String(1 + ((s * 4 + i) % 9)).padStart(2, '0')}-${String(3 + ((s * 5 + i * 7) % 25)).padStart(2, '0')}` };
  }));
const SERVICES = ['Repair', 'Bike fitting', 'Winter storage', 'Rental', 'E-bike diagnostics', 'Pickup and delivery'];
const STATIC = ['About', 'Contact', 'Team', 'Services', 'FAQ', 'Shipping', 'Returns', 'Privacy', 'Terms', 'Gift cards', 'Careers'];
const DISTRICTS = ['Northfield', 'Eastgate', 'Millbrook', 'Westhaven', 'Southbank'];
const SHOPS = ['Harbour', 'Old Town', 'Station', 'University'];
const TR_PAGES = [['', 'Bisiklet dükkânı'], ['hakkimizda', 'Hakkımızda'], ['iletisim', 'İletişim'], ['servis', 'Bisiklet servisi'], ['kiralama', 'Bisiklet kiralama'], ['blog', 'Blog']];
const TR_POSTS = ['Kışın bisiklet bakımı', 'Zincir ne zaman değişir', 'Şehir için doğru bisiklet', 'Çocuk bisikleti seçimi', 'Elektrikli bisiklette batarya', 'Lastik basıncı nasıl ölçülür', 'Bisiklet kilidi alırken', 'Yağmurda sürüş'];
const JA_PAGES = [['', '港町の自転車店'], ['about', '私たちについて'], ['contact', 'お問い合わせ'], ['repair', '自転車の修理'], ['rental', 'レンタサイクル']];
const JA_POSTS = ['冬の自転車の手入れ', 'チェーンの交換時期', '街乗りに合う自転車', '雨の日の走り方'];

/** @type {Link[]} */
const TR_LINKS = [...TR_PAGES.map(([path, label]) => ({ label, href: path ? `/tr/${path}/` : '/tr/' })), ...TR_POSTS.map((label) => ({ label, href: `/tr/blog/${slug(label)}/` }))];
/** @type {Link[]} */
const JA_LINKS = [...JA_PAGES.map(([path, label]) => ({ label, href: path ? `/ja/${path}/` : '/ja/' })), ...JA_POSTS.map((label, i) => ({ label, href: `/ja/note-${i + 1}/` }))];
/** The pages that exist in all three languages. */
const TRANSLATED = [['/', '/tr/', '/ja/'], ['/about/', '/tr/hakkimizda/', '/ja/about/'], ['/contact/', '/tr/iletisim/', '/ja/contact/'], ['/services/repair/', '/tr/servis/', '/ja/repair/'], ['/services/rental/', '/tr/kiralama/', '/ja/rental/']];

// --- What went wrong on single pages
//
// `head` and `extra` are added to the template's head and content; any other
// value replaces the template's.

/** @typedef {Partial<Page> & {extra?: string, heading?: string, data?: Record<string, unknown>}} Slip */

/** An image cannot be in the head, so the tags after this one end up in the body. */
const PIXEL = '<img src="https://pixel.example/t.gif?id=7" width="1" height="1" alt="" style="display:none">';

/** By number of the product; `data` is merged into its Product markup. @type {Record<number, Slip>} */
const PRODUCT_SLIPS = {
  6: { data: { offers: undefined, aggregateRating: undefined } },
  17: { head: '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Bikes",}</script>' },
  24: { data: { offers: { '@type': 'Offer', priceCurrency: 'EUR', availability: 'https://schema.org/InStock' } } },
  29: { data: { offers: { '@type': 'Offer', price: '310', availability: 'https://schema.org/InStock' } } },
  31: { data: { offers: { '@type': 'Offer', price: '1.299,00 €', priceCurrency: 'EUR', availability: 'https://schema.org/InStock' } } },
  37: { data: { aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.6 } } },
  41: { title: `Touring bike | ${SHOP}`, description: 'A bike for every day, with a dry chain and good brakes, built in our workshop by the harbour.' },
  42: { title: `Touring bike | ${SHOP}`, description: 'A bike for every day, with a dry chain and good brakes, built in our workshop by the harbour.' },
  46: { data: { brand: undefined, sku: undefined, image: undefined } },
  50: { canonicals: ['{origin}/old-shop/'] },
  51: { canonicals: ['/shop/'] },
  52: { canonicals: [] },
  53: { canonicals: ['{origin}/product/marlin-7-part/', '{origin}/shop/parts/'] },
  60: { head: '<meta name="robots" content="noindex, follow">' },
  61: { extra: '<p>Compare it with <a href="/product/fjord-2019/">last year\'s model</a>.</p>' },
};

/** By number of the article. @type {Record<number, Slip>} */
const POST_SLIPS = {
  1: { canonicals: ['https://staging.halden.example/blog/when-to-replace/'] },
  3: { head: '<title>Halden Cycles</title><meta name="description" content="Bikes, repairs and rental.">' },
  4: { canonicals: ['http://'] },
  5: { early: PIXEL, head: '<meta name="apple-itunes-app" content="app-id=1234567890">' },
  7: { title: `The 2024 guide to tyres | ${SHOP}`, heading: 'The 2026 guide to tyres' },
  8: { extra: '<iframe src="https://counter.example/visit" width="1" height="1"></iframe>' },
  9: { extra: '<p>Members read <a rel="nofollow" href="/bike-repair/eastgate/">where our van stops</a> first.</p>' },
  // What a break-in leaves behind: links that no visitor sees.
  11: { extra: `<div style="position:absolute;left:-9999px">${['cheap viagra online', 'cialis without prescription', 'canadian pharmacy'].map((text, i) => `<a href="https://pills.example/${i}">${text}</a>`).join(' ')}</div>` },
  13: { head: '<meta name="robots" content="nosnippet">' },
  15: { head: '<meta name="robots" content="noarchive">' },
  16: { head: '<meta name="robots" content="max-snippet:40">' },
  17: { head: '<meta name="bingbot" content="ai-grounding:disallow">' },
  18: { extra: '<p>The <a href="/winter-sale/">winter sale</a> starts on Monday.</p>' },
  22: { ogImage: `{origin}${UPLOADS}/2026/01/deleted.png` },
  23: { ogImage: `{origin}${UPLOADS}/2026/01/camera.png` },
  24: { ogImage: null, head: `<meta name="twitter:card" content="photo"><meta name="twitter:image" content="{origin}${UPLOADS}/2026/01/share.png">` },
  25: { extra: `<video controls width="1280" height="720" src="${UPLOADS}/2026/05/chain.mp4" poster="${UPLOADS}/2026/05/chain.jpg"></video>`, head: `<script type="application/ld+json">{"@context":"https://schema.org","@type":"VideoObject","name":"Cleaning a chain","thumbnailUrl":"{origin}${UPLOADS}/2026/05/chain.jpg"}</script>` },
  27: { ogUrl: '{origin}/blog/?utm_source=newsletter&utm_medium=email' },
  30: { ogImage: `${UPLOADS}/2026/01/share.png` },
  31: { ogImage: `{origin}${UPLOADS}/2026/01/tiny.png` },
  32: { ogImage: null },
  33: { head: '<meta name="apple-itunes-app" content="app-argument=halden://club">' },
  35: { viewport: '' },
  36: { langTag: '' },
  37: { title: `| ${SHOP}` },
  38: { title: 'News 38' },
  39: { viewport: 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no' },
  40: { title: '' },
  41: { heading: '' },
};

/** By path of a page of plain text. @type {Record<string, Slip>} */
const TEXT_SLIPS = {
  '/contact/': {
    head: `${jsonld({ '@context': 'https://schema.org', '@type': 'Organization', '@id': '{origin}/#organization', name: 'Halden Bikes Ltd', url: '{origin}/' })}
${jsonld({ '@context': 'https://schema.org', '@type': 'BikeStore', '@id': '{origin}/shops/harbour/#shop', name: `${SHOP} Harbour`, telephone: '+358 9 765 4321', address: 'Kaivokatu 12, Halden' })}`,
    extra: `<p><a href="tel:call-us">Call us</a> or write to <a href="mailto:hello@halden.example">hello@halden.example</a>. <a href="/contact-us/">Older contact page</a></p>
<form class="account" method="post" action="/contact/"><label for="mail-2">Repeat your email</label><input id="mail-2" type="email" name="mail_2" autocomplete="nope" onpaste="return false"><button type="submit">Send</button></form>`,
  },
  '/privacy/': { extra: '<div data-nosnippet><h2>Your data</h2><p>We keep your address for as long as the guarantee runs.</p></div>' },
  '/tr/hakkimizda/': { title: 'Hakkımızda' },
  '/ja/rental/': { early: PIXEL },
  '/ja/note-3/': { title: `Town bikes | ${SHOP}` },
  '/ja/note-4/': { langTag: 'en' },
};

/** The place of a shop, and what its LocalBusiness markup says instead of the template's. @type {Record<string, Record<string, unknown>>} */
const SHOP_DATA = {
  Harbour: { streetAddress: 'Kaivokatu 12', geo: ['60.16952', '24.93545'], priceRange: 'From 4 euros for a bell to 7,900 euros for a cargo bike with a motor; most city bikes are between 490 and 1,200 euros' },
  'Old Town': { streetAddress: 'Tehtaankatu 4', geo: ['60.16', '24.95'] },
  Station: { streetAddress: 'Asemakatu 1', geo: ['60.17190', '24.94140'], telephone: '09 123 4567' },
  University: { streetAddress: 'Yliopistonkatu 7', geo: ['60.16980', '24.95030'], address: undefined },
};

// --- The theme: what every page repeats

/** The rules of a theme's inline style element. @param {Random} random @param {number} bytes */
function css(random, bytes) {
  let out = ':root{--wp--preset--color--ink:#14213d;--wp--preset--color--sand:#f4f1ea;--wp--preset--font-size--large:clamp(1.25rem,2vw,1.75rem)}';
  while (out.length < bytes) {
    const name = `${pick(random, ['header', 'menu', 'card', 'gallery', 'footer', 'cart', 'badge', 'form', 'post', 'hero'])}-${between(random, 1, 60)}`;
    out += `.hc-${name}{display:${pick(random, ['flex', 'grid', 'block'])};gap:${between(random, 4, 40)}px;padding:${between(random, 0, 48)}px ${between(random, 0, 48)}px;color:#${between(random, 0x111111, 0xeeeeee).toString(16)}}`;
    if (random() < 0.2) out += `@media (max-width:${between(random, 480, 1200)}px){.hc-${name}>li:not(:last-child){margin:0 0 ${between(random, 2, 24)}px}}`;
  }
  return out;
}
/** The code of an inline script. @param {Random} random @param {number} bytes */
function script(random, bytes) {
  let out = '/* <![CDATA[ */var wc_cart_params={"ajax_url":"\\/wp-admin\\/admin-ajax.php","cart_url":"{origin}\\/cart\\/","is_cart":""};';
  while (out.length < bytes) {
    const id = `m${between(random, 100, 999)}`;
    out += `!function(e,t){"use strict";var ${id}=t.querySelectorAll("[data-hc-${id}]");${id}.forEach(function(n){n.addEventListener("${pick(random, ['click', 'change', 'focusin'])}",function(r){if(n.dataset.open&&r.target<${between(random, 1, 99)})n.classList.toggle("is-open")},{passive:!0})})}(window,document);`;
  }
  return `${out}/* ]]> */`;
}
/** @param {Random} random @param {number} points @param {string} [name] */
const icon = (random, points, name = 'icon') => `<svg class="hc-icon hc-${name}" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M${times(points, () => `${between(random, 0, 24)}.${between(random, 0, 99)} ${between(random, 0, 24)}.${between(random, 0, 99)}`).join('c')}z"/></svg>`;
const STAR = '<svg class="star" width="16" height="16" viewBox="0 0 24 24"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';

const theme = seeded('theme');
const THEME_CSS = css(theme, 11_000);
const THEME_SCRIPT = script(theme, 7_000);
const TRACKING = script(theme, 2_500);
const SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${times(14, (i) => `<symbol id="i-${i}" viewBox="0 0 24 24">${icon(theme, 12)}</symbol>`).join('')}</svg>`;
const PAYMENTS = times(6, (i) => `<li>${icon(theme, 24, `pay-${i}`)}</li>`).join('');

/** @param {string} label @returns {Link} */
const categoryLink = (label) => ({ label, href: `/shop/${slug(label)}/` });
/** The menus: a heading with the links under it. @type {Record<Lang, (Link & {links: Link[]})[]>} */
const MENUS = {
  en: [
    ...CATEGORIES.map((label) => ({ ...categoryLink(label), links: PRODUCTS.filter((product) => product.category === label).slice(0, 5).map((product) => ({ label: product.name, href: product.path })) })),
    { label: 'Services', href: '/services/', links: SERVICES.map((label) => ({ label, href: `/services/${slug(label)}/` })) },
    { label: 'Magazine', href: '/blog/', links: POSTS.slice(0, 5).map((post) => ({ label: post.title, href: post.path })) },
    { label: 'About us', href: '/about/', links: [...['Team', 'Careers', 'Contact'].map((label) => ({ label, href: `/${slug(label)}/` })), ...SHOPS.map((label) => ({ label: `${label} shop`, href: `/shops/${slug(label)}/` }))] },
  ],
  tr: [{ label: 'Halden', href: '/tr/', links: TR_LINKS.slice(1, 6) }, { label: 'Blog', href: '/tr/blog/', links: TR_LINKS.slice(6) }, { label: 'Mağaza', href: '/shop/', links: CATEGORIES.map(categoryLink) }],
  ja: [{ label: 'ハルデン', href: '/ja/', links: JA_LINKS.slice(1, 5) }, { label: '読みもの', href: '/ja/note-1/', links: JA_LINKS.slice(5) }, { label: 'ショップ', href: '/shop/', links: CATEGORIES.map(categoryLink) }],
};
/** @type {Record<Lang, Record<'search'|'cookies'|'accept'|'news'|'email'|'send', string>>} */
const LABELS = {
  en: { search: 'Search products', cookies: 'We use cookies to keep your basket and to count visits.', accept: 'Accept all', news: 'News from the workshop, once a month', email: 'Your email address', send: 'Subscribe' },
  tr: { search: 'Ürün ara', cookies: 'Sepetinizi saklamak ve ziyaretleri saymak için çerez kullanıyoruz.', accept: 'Hepsini kabul et', news: 'Ayda bir atölyeden haberler', email: 'E-posta adresiniz', send: 'Abone ol' },
  ja: { search: '商品を検索', cookies: 'カートの保存と訪問数の計測のためにCookieを使用します。', accept: 'すべて許可', news: '月に一度、工房からのお知らせ', email: 'メールアドレス', send: '登録する' },
};

/** @param {Lang} lang @param {'desktop'|'mobile'} kind */
const menu = (lang, kind) => `<nav class="hc-nav hc-nav--${kind}" aria-label="${kind}">
<ul id="menu-${kind}" class="menu">
${MENUS[lang].map((group, g) => `<li id="menu-item-${kind}-${g}" class="menu-item menu-item-type-taxonomy menu-item-has-children">
  <a href="{origin}${group.href}" class="hc-menu-link" aria-haspopup="true"><span class="label">${group.label}</span></a>${kind === 'mobile' ? `<button type="button" class="toggle" aria-expanded="false" aria-controls="sub-${kind}-${g}"><span class="screen-reader-text">${group.label}</span></button>` : ''}
  <ul id="sub-${kind}-${g}" class="sub-menu">
${group.links.map((link, l) => `    <li class="menu-item menu-item-${g * 10 + l}"><a href="{origin}${link.href}">${link.label}</a></li>`).join('\n')}
  </ul>
</li>`).join('\n')}
</ul>
</nav>`;

/** @param {Lang} lang */
const header = (lang) => `${SPRITE}
<a class="skip-link screen-reader-text" href="#content">Skip to content</a>
<div class="hc-topbar"><p>${sentence(seeded(`topbar ${lang}`), lang)}</p><ul class="hc-languages"><li><a href="/" lang="en">English</a></li><li><a href="/tr/" lang="tr">Türkçe</a></li><li><a href="/ja/" lang="ja">日本語</a></li></ul></div>
<header id="masthead" class="site-header hc-header-1">
<a class="custom-logo-link" href="{origin}/" rel="home"><img class="custom-logo" src="${UPLOADS}/2025/01/halden-logo.png" width="180" height="48" alt="${SHOP}"></a>
<form role="search" method="get" class="search-form" action="{origin}/"><label class="screen-reader-text" for="s-${lang}">${LABELS[lang].search}</label><input id="s-${lang}" type="search" name="s" placeholder="${LABELS[lang].search}"><button type="submit">${icon(theme, 10, 'search')}<span class="screen-reader-text">${LABELS[lang].search}</span></button></form>
${menu(lang, 'desktop')}
<div class="hc-mobile" hidden>${menu(lang, 'mobile')}</div>
<a class="cart-contents" href="/cart/" rel="nofollow">${icon(theme, 10, 'cart')}<span class="count">0</span></a>
</header>`;

/** @param {Lang} lang */
function footer(lang) {
  const t = LABELS[lang];
  const list = (/** @type {Link[]} */ links) => links.map((link) => `<li><a href="${link.href}">${link.label}</a></li>`).join('\n');
  return `<footer id="colophon" class="site-footer hc-footer-1">
<div class="hc-footer-columns">
<section><h2 class="widget-title">${SHOP}</h2><ul>${list([...STATIC.map((label) => ({ label, href: `/${slug(label)}/` })), { label: 'Size guide', href: '/sizes' }])}</ul></section>
<section><h2 class="widget-title">Shop</h2><ul>${list(CATEGORIES.map(categoryLink))}</ul></section>
<section><h2 class="widget-title">${SHOPS.length} shops</h2>${SHOPS.map((name) => `<address><a href="/shops/${slug(name)}/">${name}</a><br>${SHOP_DATA[name].streetAddress}, Halden<br><a href="tel:+35891234567">+358 9 123 4567</a></address>`).join('\n')}</section>
<section><h2 class="widget-title">${t.news}</h2>
<form class="mc4wp-form" method="post" action="/newsletter/"><p><input type="email" name="EMAIL" placeholder="${t.email}" required><input type="checkbox" name="agree" value="1" id="agree-${lang}"><label for="agree-${lang}">${sentence(seeded(`agree ${lang}`), lang)}</label></p><input type="hidden" name="_mc4wp_timestamp" value="1767225600"><button type="submit">${t.send}</button></form>
<ul class="social"><li><a href="https://www.instagram.com/haldencyclesexample/" target="_blank" rel="noopener">${icon(theme, 18, 'instagram')}</a></li><li><a href="https://www.facebook.com/haldencyclesexample" target="_blank" rel="noopener" aria-label="Facebook">${icon(theme, 18, 'facebook')}</a></li><li><a href="https://cycling.example/halden" rel="nofollow noopener">Cycling map</a></li></ul></section>
</div>
<ul class="hc-payments">${PAYMENTS}</ul>
<p class="copyright">© 2026 ${SHOP} · <a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a> · <a href="#" class="cookie-settings">Cookies</a></p>
</footer>
<div id="cookie-banner" class="cky-banner" role="dialog" aria-label="Cookies"><p>${t.cookies} <a href="/privacy/">${sentence(seeded(`cookies ${lang}`), lang)}</a></p>
${['necessary', 'analytics', 'marketing'].map((name) => `<div class="cky-switch"><input type="checkbox" id="cky-${name}" ${name === 'necessary' ? 'checked disabled' : ''}><label for="cky-${name}">${name}</label><div class="cky-detail" style="display:none">${prose(seeded(`cookie ${name} ${lang}`), lang, 3)}</div></div>`).join('\n')}
<button type="button" class="cky-accept">${t.accept}</button><button type="button" class="cky-close">${icon(theme, 6, 'close')}</button></div>`;
}
/** @type {Record<Lang, {header: string, footer: string}>} */
const FRAME = { en: { header: header('en'), footer: footer('en') }, tr: { header: header('tr'), footer: footer('tr') }, ja: { header: header('ja'), footer: footer('ja') } };

/** @param {unknown} data */
function jsonld(data) {
  return `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
}
/** @param {Link[]} trail */
const breadcrumbs = (trail) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: trail.map((step, i) => ({ '@type': 'ListItem', position: i + 1, name: step.label, item: `{origin}${step.href}` })),
});
const ORGANIZATION = {
  '@context': 'https://schema.org', '@type': 'Organization', '@id': '{origin}/#organization', name: SHOP, url: '{origin}/',
  logo: { '@type': 'ImageObject', url: `{origin}${UPLOADS}/2025/01/halden-logo.png`, width: 180, height: 48 },
  sameAs: ['https://www.facebook.com/haldencyclesexample'], contactPoint: { '@type': 'ContactPoint', telephone: '+358 9 123 4567', contactType: 'customer service' },
};

/** @param {Page} page @returns {string} */
function html({ path, title, main, lang = 'en', langTag = lang, description = sentence(seeded(`description ${path}`), lang), canonicals = [`{origin}${path}`], early = '', head = '', ogUrl = `{origin}${path}`, ogImage = `{origin}${UPLOADS}/2026/01/share.png`, viewport = 'width=device-width, initial-scale=1' }) {
  const random = seeded(path);
  return `<!DOCTYPE html>
<html${langTag && ` lang="${langTag}"`} class="no-js">
<head>
<meta charset="UTF-8">
${early}
${viewport && `<meta name="viewport" content="${viewport}">`}
${title && `<title>${title}</title>`}
${description === null ? '' : `<meta name="description" content="${description}"><meta property="og:description" content="${description}">`}
${canonicals.map((href) => `<link rel="canonical" href="${href}">`).join('\n')}
<meta property="og:locale" content="${lang}"><meta property="og:type" content="website"><meta property="og:site_name" content="${SHOP}">
<meta property="og:title" content="${title}"><meta property="og:url" content="${ogUrl}">
${ogImage === null ? '' : `<meta property="og:image" content="${ogImage}"><meta name="twitter:card" content="summary_large_image">`}
<meta name="generator" content="WordPress 6.9.1">
<link rel="preload" href="/wp-content/themes/halden/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" id="halden-style-css" href="{origin}/wp-content/themes/halden/style.css?ver=4.2.0" media="all">
${['contact-form-7', 'woocommerce', 'cookie-law-info'].map((plugin) => `<link rel="stylesheet" id="${plugin}-css" href="{origin}/wp-content/plugins/${plugin}/css/styles.css?ver=6.1" media="all">\n<script src="{origin}/wp-content/plugins/${plugin}/js/index.js?ver=6.1" defer></script>`).join('\n')}
<script src="{origin}/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script>
<style id="halden-inline-css">${THEME_CSS}</style>
<script>${TRACKING}</script>
${jsonld(ORGANIZATION)}
${head}
</head>
<body class="wp-theme-halden page-${slug(path) || 'home'}">
${FRAME[lang].header}
<main id="content" class="site-main">
${main}
</main>
${FRAME[lang].footer}
<script>${THEME_SCRIPT}</script>
<script>${script(random, 1_500 + between(random, 0, 2_500))}</script>
</body>
</html>`;
}

// --- The templates

/** What a request for an image file is answered, by path. @type {Record<string, Route>} */
const files = {};

/**
 * An image as the CMS writes it: a size in the file's name, a srcset (hero pictures have none), lazy unless it is the page's first.
 * @param {string} name @param {{alt?: string|null, width?: number, height?: number, main?: boolean, lazy?: boolean, sized?: boolean, type?: string}} [options]
 */
function image(name, { alt = name.replaceAll('-', ' '), width = 800, height = 600, main = false, lazy = !main, sized = true, type = 'jpg' } = {}) {
  const at = (/** @type {number} */ w) => `${UPLOADS}/2026/03/${name}-${w}x${Math.round((w * height) / width)}.${type}`;
  const number = Math.floor(seeded(name)() * 9000);
  const hero = name.endsWith('-hero');
  const srcset = hero ? '' : ` srcset="${[300, 600, width, 1200, 1536].map((w) => `{origin}${at(w)} ${w}w`).join(', ')}" sizes="(max-width: ${width}px) 100vw, ${width}px"`;
  // One file in 20 is gone.
  files[at(width)] = number % 20 === 0
    ? { status: 404, body: 'Not found' }
    : { headers: { 'content-type': `image/${type === 'jpg' ? 'jpeg' : type}`, 'content-length': String(hero ? 940_000 : 40_000 + number * 9) }, body: '' };
  return `<img ${sized ? `width="${width}" height="${height}" class="attachment-large size-large wp-image-${number}"` : `class="wp-image-${number}"`} src="{origin}${at(width)}"${alt === null ? '' : ` alt="${alt}"`} decoding="async"${main ? ' fetchpriority="high"' : ''}${lazy ? ' loading="lazy"' : ''}${srcset}>`;
}

/** @param {typeof PRODUCTS[number]} product @param {Random} random */
const card = (product, random) => `<li class="product type-product post-${product.id} instock product_cat-${slug(product.category)}">
  <div class="product-thumb"><a href="{origin}${product.path}" class="woocommerce-LoopProduct-link">${image(slug(product.name), { width: 450, height: 450 })}</a>
    <a href="javascript:void(0)" class="quick-view" data-product="${product.id}">${icon(random, 6, 'eye')}</a></div>
  <h2 class="woocommerce-loop-product__title"><a href="{origin}${product.path}">${product.name}</a></h2>
  <div class="star-rating" role="img" aria-label="Rated ${between(random, 38, 50) / 10} out of 5">${STAR.repeat(5)}<span class="count">(${between(random, 2, 140)})</span></div>
  <span class="price"><del aria-hidden="true"><span class="amount"><bdi><span class="symbol">€</span>${product.price + 40}</bdi></span></del> <ins><span class="amount"><bdi><span class="symbol">€</span>${product.price}</bdi></span></ins></span>
  <a href="?add-to-cart=${product.id}" data-quantity="1" class="button add_to_cart_button ajax_add_to_cart" data-product_id="${product.id}" data-product_sku="HC-${product.id}" aria-label="Add ${product.name} to your basket" rel="nofollow">Add to basket</a>
</li>`;
/** A row of product cards. @param {string} heading @param {typeof PRODUCTS} products @param {Random} random */
const shelf = (heading, products, random) => `<section class="products-shelf"><h2>${heading}</h2>\n<ul class="products columns-4">\n${products.map((product) => card(product, random)).join('\n')}\n</ul></section>`;
/** Some products, from a place in the list on. @param {number} from @param {number} count */
const some = (from, count) => times(count, (i) => PRODUCTS[(from + i * 7) % PRODUCTS.length]);
/** @param {Link[]} trail */
const trailNav = (trail) => `<nav class="woocommerce-breadcrumb" aria-label="Breadcrumb">${trail.map((step) => `<a href="{origin}${step.href}">${step.label}</a>`).join(' / ')}</nav>`;
/** A field with its label. @param {string} id @param {string} label @param {string} control  Its tag, without id and name. */
const field = (id, label, control) => {
  const end = control.indexOf('>');
  return `<p class="form-row"><label for="${id}">${label} <abbr class="required" title="required">*</abbr></label>${control.slice(0, end)} id="${id}" name="${id}"${control.slice(end)}</p>`;
};

/** @param {typeof PRODUCTS[number]} product @param {number} p @returns {Page} */
function productPage(product, p) {
  const { data = {}, head = '', extra = '', ...slip } = PRODUCT_SLIPS[p] ?? {};
  const random = seeded(product.path);
  const name = slug(product.name);
  const trail = [{ label: 'Home', href: '/' }, categoryLink(product.category), { label: product.name, href: product.path }];
  const markup = {
    '@context': 'https://schema.org', '@type': 'Product', name: product.name, sku: `HC-${product.id}`, image: [`{origin}${UPLOADS}/2026/03/${name}-1-900x900.jpg`], description: prose(random, 'en', 2), brand: { '@type': 'Brand', name: SHOP },
    offers: { '@type': 'Offer', url: `{origin}${product.path}`, price: String(product.price), priceCurrency: 'EUR', availability: 'https://schema.org/InStock' }, aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.6, reviewCount: between(random, 3, 90) }, ...data,
  };
  // Every so often a main image that waits, an image without alt text or with its file name for it, a gallery without sizes.
  const gallery = times(between(random, 5, 8), (i) => `<div class="woocommerce-product-gallery__image" data-thumb="${i}">${image(`${name}-${i + 1}`, {
    width: 900, height: 900, main: i === 0, lazy: i > 0 || p % 12 === 5, sized: p % 10 !== 6,
    alt: i === 1 && p % 7 === 3 ? null : i === 2 && p % 11 === 4 ? `IMG_${2000 + p}.jpg` : `${product.name}, view ${i + 1}`,
  })}</div>`).join('\n');
  const reviews = times(between(random, 4, 11), (i) => `<li class="review" id="comment-${product.id}${i}"><div class="comment_container"><img class="avatar" src="https://secure.gravatar.example/avatar/${between(random, 1e6, 9e6)}?s=60" width="60" height="60" alt="" loading="lazy"><div class="comment-text"><div class="star-rating">${STAR.repeat(between(random, 3, 5))}</div><p class="meta"><strong>${pick(random, ['Aino', 'Mehmet', 'Yuki', 'Clara', 'Jonas', 'Elif', 'Pavel'])}</strong> <time datetime="2026-0${between(random, 1, 9)}-1${between(random, 0, 9)}">${between(random, 2, 11)} months ago</time></p><div class="description"><p>${prose(random, 'en', between(random, 1, 4))}</p></div></div></div></li>`).join('\n');
  return {
    path: product.path,
    title: `${product.name} | ${SHOP}`,
    description: p % 14 === 9 ? null : undefined,
    head: `${jsonld(breadcrumbs(trail))}${jsonld(markup)}${head}`,
    main: `${trailNav(trail)}
<div class="product type-product">
<div class="woocommerce-product-gallery">${gallery}</div>
<div class="summary entry-summary">
<h1 class="product_title entry-title">${product.name}</h1>
<p class="price"><span class="amount"><bdi><span class="symbol">€</span>${product.price}</bdi></span></p>
<div class="short-description"><p>${prose(random, 'en', 3)}</p></div>
<form class="variations_form cart" method="post" enctype="multipart/form-data">
<table class="variations"><tbody>${['Frame size', 'Colour', 'Saddle'].map((label, i) => `<tr><th class="label"><label for="pa-${i}">${label}</label></th><td class="value"><select id="pa-${i}" name="attribute_${i}"><option value="">Choose an option</option>${times(between(random, 3, 8), (o) => `<option value="${o}">${pick(random, WORDS.en.quality)} ${o + 1}</option>`).join('')}</select></td></tr>`).join('\n')}</tbody></table>
<div class="quantity"><label class="screen-reader-text" for="qty">Quantity</label><input type="number" id="qty" name="quantity" value="1" min="1" max="9" step="1"></div>
<button type="submit" name="add-to-cart" value="${product.id}" class="single_add_to_cart_button">Add to basket</button></form>
<p class="product_meta">SKU <span class="sku">HC-${product.id}</span> in <a href="${categoryLink(product.category).href}" rel="tag">${product.category}</a>. ${p % 16 === 8 ? `<a class="sizes" onclick="openSizes(${product.id})">Size chart</a>` : '<a href="/sizes">Which size fits?</a>'}</p>
</div>
<div class="woocommerce-tabs"><ul class="tabs" role="tablist"><li><a href="#tab-description">Description</a></li><li><a href="#tab-specs">Specifications</a></li><li><a href="#tab-reviews">Reviews</a></li></ul>
<div id="tab-description"><h2>Description</h2>${paragraphs(random, 'en', between(random, 4, 8))}<h3>In the box</h3><ul>${times(between(random, 4, 9), () => `<li>One ${pick(random, WORDS.en.quality)} ${pick(random, WORDS.en.noun)}</li>`).join('')}</ul>${extra}</div>
<div id="tab-specs"><h2>Specifications</h2><table class="shop_attributes"><tbody>${WORDS.en.noun.map((noun) => `<tr><th scope="row">${noun}</th><td><p>${pick(random, WORDS.en.quality)}, ${between(random, 90, 990)} g</p></td></tr>`).join('\n')}</tbody></table></div>
<div id="tab-reviews"><h2>${product.name}: what riders say</h2><ol class="commentlist">${reviews}</ol></div></div>
${shelf('Goes well with', some(p + 3, 6), random)}
</div>`,
    ...slip,
  };
}

/** A page of a category, or the shop's front page (`category` null). @param {string|null} category @param {number} number @returns {Page} */
function categoryPage(category, number) {
  const first = category === null ? '/shop/' : categoryLink(category).href;
  const path = number > 1 ? `${first}page/${number}/` : first;
  const random = seeded(path);
  const name = category ?? 'All products';
  const listed = category === null ? some(2, 24) : [...PRODUCTS.filter((product) => product.category === category).slice((number - 1) * 5, number * 5), ...some(CATEGORIES.indexOf(category) * 9 + number, 19)];
  const trail = [{ label: 'Home', href: '/' }, { label: 'Shop', href: '/shop/' }, ...(category === null ? [] : [categoryLink(category)])];
  const filters = ['colour', 'size', 'brand'].map((filter) => `<fieldset class="filter"><legend>${filter}</legend><ul>${times(12, (i) => `<li><input type="checkbox" id="f-${filter}-${i}" name="filter_${filter}" value="${i}"><label for="f-${filter}-${i}">${pick(random, WORDS.en.quality)} ${i}</label> <a href="${path}?filter_${filter}=${i}" rel="nofollow">(${between(random, 1, 40)})</a></li>`).join('')}</ul></fieldset>`).join('\n');
  return {
    path,
    title: `${name} | ${SHOP}`,
    // The second page names the first as its canonical, as many themes do.
    canonicals: [`{origin}${first}`],
    head: `${jsonld(breadcrumbs(trail))}${jsonld({ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: listed.map((product, i) => ({ '@type': 'ListItem', position: i + 1, url: `{origin}${product.path}`, name: product.name })) })}`,
    main: `${trailNav(trail)}<h1 class="page-title">${name}</h1><div class="term-description">${paragraphs(random, 'en', 2)}</div>
<aside class="shop-sidebar"><form class="filters" method="get">${filters}<label for="orderby">Order</label><select name="orderby" id="orderby"><option>popular</option><option>price</option></select></form></aside>
${shelf(name, listed, random)}
<nav class="woocommerce-pagination"><ul><li><a class="page-numbers" href="${first}">1</a></li>${category === null ? '' : `<li><a class="page-numbers" href="${first}page/2/">2</a></li>`}<li><a href="${path}?orderby=price">By price</a></li></ul></nav>
<section class="seo-text"><h2>About our ${name.toLowerCase()}</h2>${paragraphs(random, 'en', 5)}</section>`,
  };
}

/** The text of an article: sections with pictures, lists and links. @param {Random} random @param {Lang} lang @param {number} sections @param {number} at */
function article(random, lang, sections, at) {
  const link = () => { const product = pick(random, PRODUCTS); return `<a href="${product.path}">${at % 5 === 1 ? pick(random, ['click here', 'read more']) : product.name}</a>`; };
  const level = at % 8 === 3 ? 4 : 2;
  return times(sections, (s) => `<h${s === 0 ? 2 : level} class="wp-block-heading">${s + 1}. ${pick(random, WORDS[lang].quality)} ${pick(random, WORDS[lang].noun)}</h${s === 0 ? 2 : level}>
${paragraphs(random, lang, between(random, 2, 4))}
<p>${sentence(random, lang)} ${link()} ${sentence(random, lang)}</p>
${s % 3 === 1 ? `<figure class="wp-block-image size-large">${image(`article-${at}-${s}`, { alt: at % 9 === 2 ? null : sentence(random, lang), type: at % 2 ? 'webp' : 'jpg' })}<figcaption>${sentence(random, lang)}</figcaption></figure>` : ''}
${s % 3 === 2 ? `<ul class="wp-block-list">${times(between(random, 3, 7), () => `<li>${sentence(random, lang)}</li>`).join('\n')}</ul>` : ''}
${s % 4 === 3 ? `<blockquote class="wp-block-quote"><p>${sentence(random, lang)}</p><cite>${SHOP}</cite></blockquote>` : ''}`).join('\n');
}

/** @param {typeof POSTS[number]} post @param {number} b @returns {Page} */
function postPage(post, b) {
  const { head = '', extra = '', heading = post.title, ...slip } = POST_SLIPS[b] ?? {};
  const random = seeded(post.path);
  const comments = times(between(random, 6, 18), (i) => `<li id="comment-${b}-${i}" class="comment depth-${1 + (i % 3)}"><article class="comment-body"><footer class="comment-meta"><img alt="" src="https://secure.gravatar.example/avatar/${between(random, 1e6, 9e6)}?s=48" class="avatar" height="48" width="48" loading="lazy"><b class="fn">${pick(random, ['Aino', 'Mehmet', 'Yuki', 'Clara', 'Jonas'])}</b> <time datetime="${post.day}">${post.day}</time></footer><div class="comment-content"><p>${prose(random, 'en', between(random, 1, 3))}</p></div><div class="reply"><a rel="nofollow" class="comment-reply-link" href="#comment-${b}-${i}">Reply</a></div></article></li>`).join('\n');
  const data = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, datePublished: b % 10 === 6 ? undefined : post.day, dateModified: post.day, image: `{origin}${UPLOADS}/2026/01/share.png`,
    author: b % 9 === 4 ? undefined : { '@type': 'Person', name: 'Ingrid Halden', url: b % 4 === 0 ? '{origin}/team/' : undefined }, publisher: { '@id': '{origin}/#organization' }, mainEntityOfPage: `{origin}${post.path}`,
  };
  return {
    path: post.path,
    title: `${post.title} | ${SHOP}`,
    description: b % 12 === 10 ? null : b % 12 === 9 ? prose(random, 'en', 5) : undefined,
    head: `${jsonld(data)}${head}`,
    main: `${trailNav([{ label: 'Home', href: '/' }, { label: 'Magazine', href: '/blog/' }])}
<article class="post type-post">${heading && `<h1 class="entry-title">${heading}</h1>`}${b % 6 === 2 ? `<h1>${SHOP} magazine</h1>` : ''}
<p class="byline">By <a href="/team/" rel="author">Ingrid Halden</a>, <time datetime="${post.day}">${post.day}</time></p>
<figure class="post-thumbnail">${image(slug(post.title), { width: 1200, height: 675, main: true, alt: post.title })}</figure>
<div class="entry-content">${article(random, 'en', between(random, 7, 16), b)}${extra}</div></article>
<section class="comments-area"><h2>Comments</h2><ol class="comment-list">${comments}</ol>
<form action="/wp-comments-post.php" method="post" class="comment-form">${field('comment', 'Comment', '<textarea cols="45" rows="8"></textarea>')}${field('author', 'Name', '<input type="text" size="30">')}${field('email', 'Email', '<input type="text" size="30">')}<button type="submit">Post comment</button></form></section>
<aside class="widget-area"><h2>Recent articles</h2><ul>${times(10, (i) => { const other = POSTS[(b + i * 3 + 1) % POSTS.length]; return `<li><a href="${other.path}">${other.title}</a> <span class="post-date">${other.day}</span></li>`; }).join('\n')}</ul></aside>`,
    ...slip,
  };
}

/** @param {number} number @returns {Page} */
function blogIndex(number) {
  const path = number === 1 ? '/blog/' : `/blog/page/${number}/`;
  const random = seeded(path);
  return {
    path,
    title: `Magazine${number === 1 ? '' : ` (page ${number})`} | ${SHOP}`,
    main: `<h1>Magazine</h1>\n${POSTS.slice((number - 1) * 10, number * 10).map((post) => `<article class="post"><a href="${post.path}">${image(slug(post.title), { width: 1200, height: 675, alt: '' })}</a><h2><a href="${post.path}">${post.title}</a></h2><p>${prose(random, 'en', 4)} <a class="more-link" href="${post.path}">Read more</a></p></article>`).join('\n')}
<nav class="pagination">${times(5, (i) => `<a class="page-numbers" href="${i === 0 ? '/blog/' : `/blog/page/${i + 1}/`}">${i + 1}</a>`).join(' ')}</nav>`,
  };
}

/** hreflang links to a page's other languages, with a slip in most groups. @param {string} path */
function alternates(path) {
  const group = TRANSLATED.find((paths) => paths.includes(path)) ?? [];
  return group.map((href, i) => {
    if (path === '/ja/repair/' && i === 1) return '';
    if (path === '/ja/contact/' && i === 2) return '';
    const code = path === '/services/rental/' && i === 0 ? 'en-UK' : ['en', 'tr', 'ja'][i];
    const to = path === '/services/rental/' && i === 1 ? '/old-shop/' : href;
    return `<link rel="alternate" hreflang="${code}" href="${path === '/tr/hakkimizda/' ? '' : '{origin}'}${to}">`;
  }).join('\n');
}

/** A page of text blocks: about, services, terms, the Turkish and Japanese pages. @param {string} path @param {string} name @param {Lang} [lang] @param {string} [seed]  Pages with the same one get the same text. @returns {Page} */
function textPage(path, name, lang = 'en', seed = path) {
  const { head = '', extra = '', ...slip } = TEXT_SLIPS[path] ?? {};
  const random = seeded(seed);
  const at = between(random, 0, 40) * 5;
  const faq = times(between(random, 5, 12), () => ({ question: sentence(random, lang), answer: prose(random, lang) }));
  const faqData = jsonld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) });
  return {
    path, lang, title: `${name} | ${SHOP}`, head: `${alternates(path)}${path === '/faq/' ? faqData : ''}${head}`,
    main: `<h1 class="entry-title">${name}</h1><div class="entry-content">${image(`${slug(path) || 'home'}-hero`, { width: 1600, height: 700, main: true, alt: name })}
${article(random, lang, between(random, 3, 7), at)}
<div class="wp-block-columns">${times(3, () => `<div class="wp-block-column">${icon(random, 30)}<h3>${pick(random, WORDS[lang].noun)}</h3><p>${prose(random, lang, 2)}</p><a class="wp-block-button__link" href="${pick(random, MENUS[lang]).href}">${pick(random, WORDS[lang].noun)}</a></div>`).join('\n')}</div>
<section class="faq">${faq.map((item) => `<details><summary>${item.question}</summary><p>${item.answer}</p></details>`).join('\n')}</section>
${path === '/contact/' ? `<form class="wpcf7-form" action="/contact/#sent" method="post">${field('your-name', 'Name', '<input type="text" size="40">')}${field('your-email', 'Email', '<input type="email" size="40">')}${field('your-tel', 'Phone', '<input type="text" size="40">')}
<p><input type="text" name="company" placeholder="Company"><select name="subject"><option>Repair</option><option>Order</option></select></p>${field('your-message', 'Message', '<textarea cols="40" rows="10"></textarea>')}<button type="submit">Send</button></form>` : ''}${extra}</div>`,
    ...slip,
  };
}

/** @param {string} name @returns {Page} */
function shopPage(name) {
  const { streetAddress, geo, ...slip } = SHOP_DATA[name];
  const [latitude, longitude] = /** @type {string[]} */ (geo);
  const path = `/shops/${slug(name)}/`;
  const page = textPage(path, `${name} shop`);
  return {
    ...page,
    head: jsonld({
      '@context': 'https://schema.org', '@type': 'BikeStore', '@id': `{origin}${path}#shop`, name: `${SHOP} ${name}`, telephone: '+358 9 123 4567', openingHours: 'Mo-Sa 09:00-18:00', priceRange: '€€',
      address: { '@type': 'PostalAddress', streetAddress, addressLocality: 'Halden', addressCountry: 'FI' }, geo: { '@type': 'GeoCoordinates', latitude, longitude }, ...slip,
    }),
    main: `${page.main}<iframe src="https://maps.example/embed?q=${latitude},${longitude}" width="600" height="450" loading="lazy" title="Map"></iframe>
<table class="hours"><tbody>${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day) => `<tr><th>${day}</th><td>9:00 to 18:00</td></tr>`).join('')}</tbody></table>`,
  };
}

/** @returns {Page} */
function homePage() {
  const random = seeded('/');
  return {
    path: '/', title: `${SHOP}: bikes, repairs and rental by the harbour`,
    head: `${alternates('/')}${jsonld({ '@context': 'https://schema.org', '@type': 'WebSite', url: '{origin}/', name: SHOP, potentialAction: { '@type': 'SearchAction', target: '{origin}/?s={search_term_string}', 'query-input': 'required name=search_term_string' } })}`,
    main: `<section class="hero">${image('home-hero', { width: 1600, height: 800, main: true, alt: 'Bikes outside the harbour shop' })}<h1>Bikes that stay on the road</h1><p>${prose(random, 'en', 3)}</p><a class="button" href="/shop">See all bikes</a></section>
${shelf('Favourites this week', some(1, 12), random)}
${shelf('New in the workshop', some(40, 8), random)}
<section class="services"><h2>Services</h2>${SERVICES.map((service) => `<div class="service">${icon(random, 30)}<h3><a href="/services/${slug(service)}/">${service}</a></h3><p>${prose(random, 'en', 3)}</p></div>`).join('\n')}</section>
<section class="areas"><h2>We come to you</h2><p>${DISTRICTS.map((name) => `<a href="/bike-repair/${slug(name)}/">Bike repair in ${name}</a>`).join(', ')}</p></section>
<section class="latest"><h2>From the magazine</h2>${POSTS.slice(0, 6).map((post) => `<article><h3><a href="${post.path}">${post.title}</a></h3><p>${prose(random, 'en', 3)} <a href="${post.path}">Read more</a></p></article>`).join('\n')}</section>
${article(random, 'en', 4, 45)}`,
  };
}

/** Every page of the site. @returns {Page[]} */
function pages() {
  const posts = POSTS.map(postPage);
  // An article copied to a second address, text, title and all.
  posts[21] = { ...posts[20], path: posts[21].path };
  return [
    homePage(),
    categoryPage(null, 1),
    ...CATEGORIES.flatMap((category) => [categoryPage(category, 1), categoryPage(category, 2)]),
    ...PRODUCTS.map(productPage),
    ...times(5, (i) => blogIndex(i + 1)),
    ...posts,
    ...STATIC.map((name) => textPage(`/${slug(name)}/`, name)),
    ...SERVICES.map((name) => textPage(`/services/${slug(name)}/`, name)),
    // One text for every district, only the name differs.
    ...DISTRICTS.map((name) => textPage(`/bike-repair/${slug(name)}/`, `Bike repair in ${name}`, 'en', 'bike repair')),
    ...SHOPS.map(shopPage),
    ...TR_LINKS.map(({ label, href }) => textPage(href, label, 'tr')),
    ...JA_LINKS.map(({ label, href }) => textPage(href, label, 'ja')),
  ];
}

// --- What a server answers

/** A sharing image: a PNG's signature and header, which is all the audit reads. @param {number} width @param {number} height @param {number} [bytes]  The size of the whole file. @returns {Route} */
function png(width, height, bytes = 2048) {
  const body = Buffer.alloc(2048);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(body);
  body.writeUInt32BE(width, 16);
  body.writeUInt32BE(height, 20);
  return { status: 206, headers: { 'content-type': 'image/png', 'content-range': `bytes 0-2047/${bytes}` }, body };
}
/** @param {string} body @returns {Route} */
const xml = (body) => ({ headers: { 'content-type': 'application/xml; charset=utf-8' }, body: `<?xml version="1.0" encoding="UTF-8"?>\n${body}` });
/** @param {string[]} paths */
const sitemap = (paths) => xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((path) => `<url><loc>{origin}${path}</loc><lastmod>2026-09-01T08:00:00+00:00</lastmod></url>`).join('\n')}\n</urlset>`);

const ROBOTS = `User-agent: *
Disallow: /wp-admin/
Allow: /wp-admin/admin-ajax.php
Disallow: /cart/
Disallow: /checkout/
Disallow: /*?add-to-cart=
Disallow: /*?filter_
Disallow: /*?orderby=
Disallow: /*?s=
Content-Usage: train-ai=no

User-agent: GPTBot
User-agent: CCBot
User-agent: anthropic-ai
User-agent: Google-Extended
Disallow: /

User-agent: PerplexityBot
Disallow: /blog/

Sitemap: {origin}/sitemap_index.xml
`;

/**
 * The routes of the whole site for bench/server.js: 200 pages, and the
 * redirects, missing pages, image files, sitemaps and robots.txt around them.
 * @returns {{routes: Record<string, Route>, pages: number}}
 */
export function buildSite() {
  const headers = { 'content-type': 'text/html; charset=UTF-8', 'x-powered-by': 'PHP/8.2.30', 'cache-control': 'max-age=0' };
  /** @type {Record<string, Route>} */
  const routes = Object.fromEntries(pages().map((page) => [page.path, { headers, body: html(page) }]));
  const paths = Object.keys(routes);
  const under = (/** @type {string} */ folder) => paths.filter((path) => path.startsWith(folder));
  return {
    pages: paths.length,
    routes: {
      ...files,
      ...routes,
      [`${UPLOADS}/2025/01/halden-logo.png`]: { headers: { 'content-type': 'image/png', 'content-length': '9100' }, body: '' },
      [`${UPLOADS}/2026/01/share.png`]: png(1200, 630),
      [`${UPLOADS}/2026/01/tiny.png`]: png(120, 120),
      [`${UPLOADS}/2026/01/camera.png`]: png(6000, 3150, 7_400_000),
      '/shop': { status: 301, redirect: '/shop/' },
      '/sizes': { status: 301, redirect: '/bike-sizes' },
      '/bike-sizes': { status: 301, redirect: '/services/bike-fitting/' },
      '/contact-us/': { status: 302, redirect: '/contact/' },
      '/old-shop/': { status: 301, redirect: '/shop/' },
      '/winter-sale/': { status: 301, redirect: '/winter-sale-2024/' },
      '/events/': { status: 503, body: '<!doctype html><title>Error establishing a database connection</title><h1>Error establishing a database connection</h1>' },
      '/robots.txt': { headers: { 'content-type': 'text/plain; charset=utf-8' }, body: ROBOTS },
      '/sitemap_index.xml': xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['page', 'product', 'post', 'news'].map((name) => `<sitemap><loc>{origin}/${name}-sitemap.xml</loc></sitemap>`).join('')}</sitemapindex>`),
      '/page-sitemap.xml': sitemap([...paths.filter((path) => !/^\/(?:product|blog)\//.test(path)), '/events/', '/old-shop/']),
      '/product-sitemap.xml': sitemap(under('/product/')),
      '/post-sitemap.xml': sitemap([...under('/blog/'), '/blog/summer-ride-2021/']),
    },
  };
}
