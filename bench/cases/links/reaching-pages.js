/** A German page of about 80 words. */
const seite = ({ title, path, thema, body = '' }) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title}: Preise, Zeiten und Ansprechpartner am Nordkai.">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<main>
<h1>${title}</h1>
<p>Auf dieser Seite geht es um ${thema}. Das Bootshaus am Nordkai vermietet seit vielen Jahren Boote und gibt Kurse für Anfänger. Hier steht, was es kostet, wann es stattfindet und wen man anruft, wenn das Wetter umschlägt.</p>
<p>Wer schon einmal da war, findet nur die neuen Preise; alle anderen lesen am besten bis zum Ende. Fragen beantwortet das Büro am Steg täglich von neun bis achtzehn Uhr, auch an Feiertagen.</p>
${body}
</main>
${path === '/de/' ? '' : '<footer><a href="/de/">Bootshaus am Nordkai</a></footer>'}
</body>
</html>`,
});

const pages = [
  '/de/', '/de/boote', '/de/boote/jollen', '/de/boote/jollen/holz', '/de/boote/jollen/holz/pflege',
  '/de/boote/jollen/holz/pflege/lack', '/de/kurse', '/de/kurse/segeln', '/de/kurse/segeln/termine',
  '/de/kurse/segeln/termine/mai', '/de/charter/', '/de/winterlager', '/de/presse',
];

export default {
  id: 'reaching-pages',
  about: 'A small site whose start page redirects to its language folder: pages no link leads to, and pages four and five clicks away.',
  source: [
    'docs/CHECKS-SPEC.md: links.orphan.sitemap_only, links.depth.deep',
    'docs/checks.md: links.depth.deep ("pages that take more than 4 clicks to reach from the start page")',
    'https://developers.google.com/search/docs/crawling-indexing/links-crawlable',
  ],
  routes: {
    '/': { status: 302, headers: { location: '/de/' } },
    '/de/': seite({
      title: 'Bootshaus am Nordkai',
      path: '/de/',
      thema: 'das Bootshaus und alles, was dazugehört',
      body: `<nav aria-label="Bereiche">
<a href="/de/boote">Boote zum Mieten</a>
<a href="/de/kurse">Kurse für Anfänger</a>
<a href="/de/charter">Charter mit Skipper</a>
</nav>
<label for="mehr">Weitere Seiten</label>
<select id="mehr" onchange="if (this.value) location.href = this.value">
<option value="">Bitte wählen</option>
<option value="/de/winterlager">Winterlager</option>
</select>`,
    }),
    '/de/boote': seite({ title: 'Boote zum Mieten', path: '/de/boote', thema: 'die Boote, die man mieten kann', body: '<a href="/de/boote/jollen">Jollen für zwei</a>' }),
    '/de/boote/jollen': seite({ title: 'Jollen für zwei', path: '/de/boote/jollen', thema: 'kleine Segelboote für zwei Personen', body: '<a href="/de/boote/jollen/holz">Jollen aus Holz</a>' }),
    '/de/boote/jollen/holz': seite({ title: 'Jollen aus Holz', path: '/de/boote/jollen/holz', thema: 'unsere alten Holzboote', body: '<a href="/de/boote/jollen/holz/pflege">Pflege von Holzbooten</a>' }),
    '/de/boote/jollen/holz/pflege': seite({ title: 'Pflege von Holzbooten', path: '/de/boote/jollen/holz/pflege', thema: 'die Pflege von Holz am Wasser', body: '<a href="/de/boote/jollen/holz/pflege/lack">Welcher Lack hält</a>' }),
    '/de/boote/jollen/holz/pflege/lack': seite({ title: 'Welcher Lack hält', path: '/de/boote/jollen/holz/pflege/lack', thema: 'Lacke, die Salzwasser aushalten' }),
    '/de/kurse': seite({ title: 'Kurse für Anfänger', path: '/de/kurse', thema: 'Kurse auf dem Wasser und an Land', body: '<a href="/kurse/segeln">Segeln in einer Woche</a>' }),
    '/kurse/segeln': { status: 301, headers: { location: '/de/kurse/segeln' } },
    '/de/kurse/segeln': seite({ title: 'Segeln in einer Woche', path: '/de/kurse/segeln', thema: 'den Segelkurs in einer Woche', body: '<a href="/de/kurse/segeln/termine">Termine der Segelkurse</a>' }),
    '/de/kurse/segeln/termine': seite({ title: 'Termine der Segelkurse', path: '/de/kurse/segeln/termine', thema: 'die Termine der Segelkurse', body: '<a href="/de/kurse/segeln/termine/mai">Segelkurse im Mai</a>' }),
    '/de/kurse/segeln/termine/mai': seite({ title: 'Segelkurse im Mai', path: '/de/kurse/segeln/termine/mai', thema: 'die Segelkurse im Mai' }),
    '/de/charter': { status: 301, headers: { location: '/de/charter/' } },
    '/de/charter/': seite({ title: 'Charter mit Skipper', path: '/de/charter/', thema: 'Fahrten mit einem unserer Skipper' }),
    '/de/winterlager': seite({ title: 'Winterlager in der Halle', path: '/de/winterlager', thema: 'das Winterlager in der Halle' }),
    '/de/presse': seite({ title: 'Bilder für die Presse', path: '/de/presse', thema: 'Bilder und Texte für die Presse', body: '<h2 id="kontakt">Kontakt</h2>\n<p>Für Rückfragen: <a href="{origin}/de/presse#kontakt">Pressestelle am Nordkai</a>.</p>' }),
    '/robots.txt': { headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'User-agent: *\nDisallow:\n\nSitemap: {origin}/sitemap.xml\n' },
    '/sitemap.xml': {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((path) => `<url><loc>{origin}${path}</loc></url>`).join('\n')}
</urlset>`,
    },
  },
  expect: [
    { check: 'links.orphan.sitemap_only', path: '/de/winterlager', result: 'fail', why: 'Only an option of a select names it, and Google can crawl a link only if it is an a element with an href.' },
    { check: 'links.orphan.sitemap_only', path: '/de/presse', result: 'fail', why: 'The only link to it stands on the page itself, and a link from a page to itself does not count.' },
    { check: 'links.orphan.sitemap_only', path: '/de/charter/', result: 'quiet', why: 'The start page links to /de/charter, which redirects here; a link to a redirect counts for its destination.' },
    { check: 'links.depth.deep', path: '/de/boote/jollen/holz/pflege/lack', result: 'fail', why: 'It takes five clicks from the start page, more than four.' },
    { check: 'links.depth.deep', path: '/de/boote/jollen/holz/pflege', result: 'quiet', why: 'It takes four clicks from the start page, which is /de/ after the redirect of /.' },
    { check: 'links.depth.deep', path: '/de/kurse/segeln/termine/mai', result: 'quiet', why: 'It takes four clicks; the redirect behind the second link is no click of its own.' },
  ],
};
