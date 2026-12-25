import { page } from '../page.js';

/** A page in another language; the shared helper writes English text. */
const foreign = ({ lang, title, path, body }) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title}">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<main>
<h1>${title}</h1>
${body}
</main>
</body>
</html>`,
});

const home = '<p><a href="/">Nordkai harbour news</a></p>';

export default {
  id: 'generic-words',
  about: 'Link text that says nothing about the page it leads to, in several languages and spellings, next to texts that only contain such words.',
  source: [
    'docs/CHECKS-SPEC.md: links.anchor.generic',
    'https://developers.google.com/search/docs/crawling-indexing/links-crawlable',
    'https://developers.google.com/search/docs/crawling-indexing/links-crawlable?hl=pt-br',
    'https://developers.google.com/search/docs/crawling-indexing/links-crawlable?hl=ja',
    'https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA7',
  ],
  routes: {
    '/': page({
      title: 'Nordkai harbour news',
      path: '/',
      body: `<ul>
<li><a href="/pt/mares">Marés de março no cais norte</a></li>
<li><a href="/ja/ferry">夜行フェリーのご案内</a></li>
<li><a href="/ja/tides">北埠頭の潮位</a></li>
<li><a href="/tr/kis-bakimi">Tekneler için kış bakımı</a></li>
<li><a href="/locks">When the lock opens</a></li>
<li><a href="/storm-log">Storm log</a></li>
<li><a href="/news">News from the quay</a></li>
<li><a href="/blog">Notes from the boat shed</a></li>
</ul>`,
    }),
    '/pt/mares': foreign({
      lang: 'pt-BR',
      title: 'Marés de março no cais norte',
      path: '/pt/mares',
      body: `<p>Em março a maré mais alta chega ao cais norte pouco antes do meio-dia, e os barcos pequenos saem uma hora depois. Quem vem de longe deve telefonar antes, porque o portão fecha quando o vento passa de quarenta nós.</p>
<p>A tabela completa traz também as marés da noite. <a href="/pt/mares/tabela">Leia mais</a></p>`,
    }),
    '/pt/mares/tabela': foreign({
      lang: 'pt-BR',
      title: 'Tabela das marés da noite',
      path: '/pt/mares/tabela',
      body: '<p>As marés da noite de março, dia por dia, com a hora e a altura da água no cais norte.</p>',
    }),
    '/ja/ferry': foreign({
      lang: 'ja',
      title: '夜行フェリーのご案内',
      path: '/ja/ferry',
      body: `<p>夜行フェリーは毎晩二十一時に北埠頭を出港し、翌朝六時に島の港へ着きます。乗船の受付は出港の一時間前に始まります。</p>
<p>冬の時刻は<a href="/ja/timetable">こちら</a>をご覧ください。</p>`,
    }),
    '/ja/timetable': foreign({
      lang: 'ja',
      title: '冬の時刻表',
      path: '/ja/timetable',
      body: '<p>十二月から二月までの出港と到着の時刻です。風の強い日は欠航することがあります。</p>',
    }),
    '/ja/tides': foreign({
      lang: 'ja',
      title: '北埠頭の潮位',
      path: '/ja/tides',
      body: `<p>北埠頭の潮位計は五分おきに水面の高さを測り、記録を残しています。</p>
<p><a href="/ja/tides/march">三月の潮見表はこちら</a></p>`,
    }),
    '/ja/tides/march': foreign({
      lang: 'ja',
      title: '三月の潮見表',
      path: '/ja/tides/march',
      body: '<p>三月の満潮と干潮の時刻と高さを、日ごとにまとめました。</p>',
    }),
    '/tr/kis-bakimi': foreign({
      lang: 'tr',
      title: 'Tekneler için kış bakımı',
      path: '/tr/kis-bakimi',
      body: `<p>Kasım ayında tekneleri sudan çıkarıp kuzey iskeledeki hangara alıyoruz. Motor, yelken ve halatlar tek tek gözden geçiriliyor, bahara kadar her tekne kuru kalıyor.</p>
<p><a class="btn btn-primary" href="/tr/kis-bakimi/ucretler">DEVAMINI OKU</a></p>`,
    }),
    '/tr/kis-bakimi/ucretler': foreign({
      lang: 'tr',
      title: 'Kış bakımı ücretleri',
      path: '/tr/kis-bakimi/ucretler',
      body: '<p>Ücret teknenin boyuna göre değişir; altı metreye kadar olan tekneler için en düşük ücret geçerlidir.</p>',
    }),
    '/locks': page({
      title: 'When the lock opens',
      path: '/locks',
      body: `<p>The lock opens on the hour. The times for public holidays are on our <a href="/locks/holidays">website</a>.</p>
${home}`,
    }),
    '/locks/holidays': page({ title: 'Lock times on public holidays', path: '/locks/holidays', body: home }),
    '/storm-log': page({
      title: 'Storm log',
      path: '/storm-log',
      body: `<div class="summary-content">
<h2>The night the crane moved</h2>
<p>At two in the morning the wind turned north and the big crane began to roll.</p>
<a class="summary-read-more-link w-inline-block" href="/storm-log/crane">Read more &rarr;</a>
</div>
${home}`,
    }),
    '/storm-log/crane': page({ title: 'The night the crane moved', path: '/storm-log/crane', body: home }),
    '/news': page({
      title: 'News from the quay',
      path: '/news',
      body: `<article>
<h2 id="quay-wall">The quay wall is whole again</h2>
<p>Divers closed the last gap on Friday. <a id="quay-wall-more" href="/news/quay-wall" aria-labelledby="quay-wall-more quay-wall">Read more</a></p>
</article>
${home}`,
    }),
    '/news/quay-wall': page({ title: 'The quay wall is whole again', path: '/news/quay-wall', body: home }),
    '/blog': page({
      title: 'Notes from the boat shed',
      path: '/blog',
      body: `<article class="post-214 post type-post hentry">
<h2 class="entry-title"><a href="{origin}/blog/winter-shed" rel="bookmark">Where a boat spends the winter</a></h2>
<div class="entry-content"><p>A dry shed is cheaper than a new hull. <a href="{origin}/blog/winter-shed#more-214" class="more-link">Continue reading</a></p></div>
</article>
${home}`,
    }),
    '/blog/winter-shed': page({ title: 'Where a boat spends the winter', path: '/blog/winter-shed', body: home }),
  },
  expect: [
    { check: 'links.anchor.generic', path: '/tr/kis-bakimi', result: 'fail', why: 'In Turkish the lower case of DEVAMINI OKU is "devamını oku", which is on the list.' },
    { check: 'links.anchor.generic', path: '/locks', result: 'fail', why: 'Google\'s page names "website" as link text that is too generic, in a sentence just like this one.' },
    { check: 'links.anchor.generic', path: '/storm-log', result: 'fail', why: 'The text is "Read more"; the arrow behind it says no more about the page it leads to.' },
    { check: 'links.anchor.generic', path: '/ja/tides', result: 'quiet', why: 'The whole text is "the tide table for March is here", which names the page.' },
    { check: 'links.anchor.generic', path: '/blog', result: 'quiet', why: 'The title above links to the same address (a fragment does not change it) with descriptive text.' },
  ],
};
