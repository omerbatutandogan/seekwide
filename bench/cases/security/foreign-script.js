import { page } from '../page.js';

const goods = `<p>当店では人気の腕時計とバッグを特別価格で販売しています。全国どこでも送料無料、ご注文の当日に発送いたします。新作の財布、靴、帽子、アクセサリーも毎日入荷しています。</p>
<p>在庫が残りわずかの商品もありますので、お早めにご注文ください。お支払いは代金引換、銀行振込、各種カードがご利用いただけます。会員登録をしていただいた方には、次回のお買い物で使える割引券を差し上げます。</p>
<p>商品の色や大きさはお選びいただけます。包装も無料で承ります。期間限定の大特価は今週末までとなっております。返品と交換は到着後七日以内にお願いいたします。ご不明な点がございましたら、お気軽にお問い合わせください。</p>
<p>人気商品の順位は毎朝更新しています。同じ品をまとめて三点以上お買い上げの方には、さらに一割引きいたします。海外からのご注文も受け付けておりますが、関税はお客様のご負担となります。</p>`;

const whole = ({ lang, title, description, path, body }) => `<!doctype html>
<html${lang ? ` lang="${lang}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="{origin}${path}">
</head>
<body><main><h1>${title}</h1>${body}</main></body>
</html>`;

export default {
  id: 'foreign-script',
  about: 'Pages in another writing system on an English site: real translations that name their language, a quotation, and pages nobody declared.',
  source: [
    'docs/CHECKS-SPEC.md: security.content.foreign_script, "Writing systems"',
    'https://web.dev/articles/fix-the-japanese-keyword-hack',
    'https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry',
  ],
  routes: {
    '/': page({
      title: 'Harbour tours',
      path: '/',
      body: `<ul>
<li><a href="/ky">The tour in Kyrgyz</a></li>
<li><a href="/letters">Letters from guests</a></li>
<li><a href="/ja/guide">The guide for guests from Japan</a></li>
<li><a href="/sr">The tour in Serbian</a></li>
<li><a href="/goods/7731">Goods</a></li>
<li><a href="/goods/tyres">More goods</a></li>
</ul>`,
    }),
    '/ky': {
      body: whole({
        lang: 'ky',
        title: 'Порт боюнча саякат',
        description: 'Кайыктар качан жөнөйт, билет канча турат жана ким менен байланышуу керек.',
        path: '/ky',
        body: '<p>Кайыктар күн сайын саат ондо эски крандын жанынан жөнөйт. Билетти кассадан же кемеде сатып алса болот. Жети жашка чейинки балдар акысыз кирет.</p><p>Аба ырайы начар болсо, саякат кийинки күнгө жылдырылат, ал эми акча толугу менен кайтарылып берилет.</p>',
      }),
    },
    '/letters': page({
      title: 'Letters from guests',
      path: '/letters',
      body: '<p>One guest left a verse in the book, and we print it as she wrote it:</p><blockquote lang="ru">Над гаванью вечер, и чайки молчат, и лодки уснули до света. А мы всё стоим и глядим на закат последнего дня уходящего лета, и ветер уносит слова за причал.</blockquote>',
    }),
    '/ja/guide': {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-language': 'en, ja' },
      body: whole({
        lang: 'en',
        title: '港めぐりのご案内',
        description: '出航の時刻、料金、お問い合わせ先をまとめました。',
        path: '/ja/guide',
        body: '<p>船は毎日午前十時に、古いクレーンの前から出航します。切符は窓口か船の上でお求めください。七歳までのお子様は無料です。</p><p>天気が悪い日は翌日に変更し、料金は全額お返しします。船の中では日本語の案内を無料でお貸ししています。ご質問は窓口までお気軽にどうぞ。皆様のお越しをお待ちしております。</p>',
      }),
    },
    '/sr': {
      body: whole({
        lang: 'sr-Latn',
        title: 'Обилазак луке',
        description: 'Када бродови полазе, колико кошта карта и кога треба позвати.',
        path: '/sr',
        body: '<p>Бродови полазе сваког дана у десет сати испред старе дизалице. Карте се купују на благајни или на броду. Деца до седам година путују бесплатно.</p><p>Ако је време лоше, обилазак се помера за следећи дан, а новац се враћа у целини.</p>',
      }),
    },
    '/goods/7731': page({ title: 'Goods', path: '/goods/7731', body: goods }),
    '/goods/tyres': {
      body: whole({
        title: 'Шины и диски',
        description: 'Шины и диски со склада, доставка по всей стране.',
        path: '/goods/tyres',
        body: '<p>Летние и зимние шины со склада, доставка по всей стране за три дня. Оплата при получении, гарантия два года, скидка на второй комплект.</p><p>Диски любых размеров, подбор по марке машины, звоните круглосуточно без выходных.</p>',
      }),
    },
  },
  expect: [
    { check: 'security.content.foreign_script', path: '/ky', result: 'quiet', why: 'ky is Kyrgyz, one of the languages written in Cyrillic, so the page names a language written in its script.' },
    { check: 'security.content.foreign_script', path: '/letters', result: 'quiet', why: 'The Russian verse has over 100 letters but far less than the 30% of the page\'s letters the rule asks for.' },
    { check: 'security.content.foreign_script', path: '/ja/guide', result: 'quiet', why: 'The Content-Language header lists two languages, and ja is one written in the page\'s script.' },
    { check: 'security.content.foreign_script', path: '/sr', result: 'fail', why: 'sr-Latn says Serbian in Latin letters; the script subtag decides, and the text is Cyrillic.' },
    { check: 'security.content.foreign_script', path: '/goods/7731', result: 'fail', why: 'Between 30% and half of the letters are Japanese inside the English template, and lang="en" names no language written so.' },
    { check: 'security.content.foreign_script', path: '/goods/tyres', result: 'fail', why: 'The page is in Cyrillic, the site is not, and no lang attribute or Content-Language header names a language.' },
  ],
};
