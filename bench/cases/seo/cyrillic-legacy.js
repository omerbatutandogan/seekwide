/** A clean page in Russian. `charset`: the tag that declares the encoding, as the page writes it. */
const html = ({ charset, title, h1, description, links = '' }) => `<!doctype html>
<html lang="ru">
<head>
${charset}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
</head>
<body>
<h1>${h1}</h1>
<p>Здесь собраны ответы на вопросы, которые нам задают чаще всего. Тема этой страницы: ${h1}. Наша касса стоит у старого маяка, рядом с рыбным рынком. Мы открыты каждый день с девяти утра до семи вечера, а в дождь закрываемся на час раньше.</p>
<p>Билеты можно купить в кассе или у матроса на причале. Дети до семи лет плывут бесплатно, собаки тоже, если они не боятся воды. Возьмите тёплую куртку: на палубе ветрено даже в июле. Чай и пироги продают на нижней палубе.</p>
<p>Если рейс отменят из-за погоды, мы вернём деньги в тот же день. Позвоните нам утром, и дежурный скажет, выходит ли лодка. Место встречи отмечено на карте у входа на причал; от вокзала до него пятнадцать минут пешком.</p>
${links}
<p><a href="/">На главную</a></p>
</body>
</html>`;

/** Bytes in windows-1251: ASCII, the letters from А to я in one row, and ё and Ё apart. */
const cp1251 = (text) =>
  Buffer.from(
    [...text].map((char) => {
      const code = char.codePointAt(0);
      if (code < 0x80) return code;
      if (code >= 0x410 && code <= 0x44f) return code - 0x350;
      return { ё: 0xb8, Ё: 0xa8 }[char];
    }),
  );

const OLD = '<meta http-equiv="Content-Type" content="text/html; charset=windows-1251">';
const UTF8 = '<meta charset="utf-8">';

/** A page as the old site stored it. The canonical URL is in the header, which stays plain ASCII. */
const legacy = (path, content, contentType = 'text/html') => ({
  headers: { 'content-type': contentType, link: `<{origin}${path}>; rel="canonical"` },
  body: cp1251(html(content)),
});
const modern = (path, content) => ({
  headers: { 'content-type': 'text/html; charset=utf-8', link: `<{origin}${path}>; rel="canonical"` },
  body: html({ charset: UTF8, ...content }),
});

export default {
  id: 'cyrillic-legacy',
  about: 'A Russian site half moved to UTF-8: old pages are in windows-1251, which a meta tag or the HTTP header declares.',
  source: [
    'docs/CHECKS-SPEC.md: seo.title.duplicate, seo.meta_description.duplicate',
    'https://html.spec.whatwg.org/multipage/parsing.html#determining-the-character-encoding (the HTTP header first, then the meta tag)',
  ],
  routes: {
    '/': modern('/', {
      title: 'Прогулки на лодке по заливу',
      h1: 'Прогулки на лодке',
      description: 'Прогулки по заливу для семей и рыбаков.',
      links: `<ul>
<li><a href="/zima">Зима</a></li>
<li><a href="/leto">Лето</a></li>
<li><a href="/ceny">Цены</a></li>
<li><a href="/ceny-2026">Цены этого года</a></li>
<li><a href="/parom">Паром</a></li>
<li><a href="/parom-ostrov">Паром на остров</a></li>
</ul>`,
    }),
    '/zima': legacy('/zima', {
      charset: OLD,
      title: 'Зимние туры по заливу',
      h1: 'Туры зимой',
      description: 'Расписание зимних туров, цены и место встречи.',
    }),
    '/leto': legacy('/leto', {
      charset: OLD,
      title: 'Летние туры по заливу',
      h1: 'Туры летом',
      description: 'Расписание летних туров, цены и место встречи.',
    }),
    '/ceny': legacy('/ceny', { charset: OLD, title: 'Цены на лодочные прогулки', h1: 'Старый прейскурант', description: 'Что стоила прогулка в прошлые годы.' }),
    '/ceny-2026': modern('/ceny-2026', { title: 'Цены на лодочные прогулки', h1: 'Цены этого года', description: 'Что стоит прогулка в этом году.' }),
    '/parom': legacy(
      '/parom',
      { charset: UTF8, title: 'Паром до острова и обратно', h1: 'Старый паром', description: 'Как ходил старый паром и где он теперь стоит.' },
      'text/html; charset=windows-1251',
    ),
    '/parom-ostrov': modern('/parom-ostrov', { title: 'Паром до острова и обратно', h1: 'Новый паром', description: 'Когда ходит новый паром и сколько он берёт машин.' }),
  },
  expect: [
    { check: 'seo.title.duplicate', path: '/zima', result: 'quiet', why: 'Зимние and Летние are different words; they only look alike when the windows-1251 bytes are read as UTF-8 and every letter becomes a replacement character.' },
    { check: 'seo.meta_description.duplicate', path: '/zima', result: 'quiet', why: 'The description says зимних where that of /leto says летних.' },
    { check: 'seo.title.duplicate', path: '/ceny', result: 'fail', why: 'Read as windows-1251, as its meta tag says, the title is the one of /ceny-2026.' },
    { check: 'seo.title.duplicate', path: '/parom', result: 'fail', why: 'The HTTP header says windows-1251 and goes before the outdated meta tag, so the title is the one of /parom-ostrov.' },
  ],
};
