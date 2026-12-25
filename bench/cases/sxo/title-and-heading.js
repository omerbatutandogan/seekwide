const SITE = 'Bootshaus Nordkai';

/** `title` is the part before the site name; `h1` is markup. */
const seite = ({ lang = 'de', title, h1, path, body }) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | ${SITE}</title>
<meta name="description" content="${title}: Zeiten, Preise und Ansprechpartner.">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<main>
<h1>${h1}</h1>
${body}
${path === '/' ? '' : `<p><a href="/">${SITE}</a></p>`}
</main>
</body>
</html>`,
});

export default {
  id: 'title-and-heading',
  about: 'Headings whose words are those of the title but hyphenated, broken into lines or set in Turkish capitals, next to headings that share no word with it.',
  source: [
    'docs/CHECKS-SPEC.md: sxo.title.no_heading_overlap',
    'https://html.spec.whatwg.org/multipage/text-level-semantics.html#the-br-element',
    'https://www.unicode.org/Public/UCD/latest/ucd/SpecialCasing.txt',
  ],
  routes: {
    '/': seite({
      title: 'Kajaks, Kanus und Kurse',
      h1: 'Bootshaus Nordkai',
      path: '/',
      body: `<p>Am Nordkai gibt es Boote für einen Nachmittag und Kurse für eine ganze Woche. Wer noch nie gepaddelt ist, fängt im Hafenbecken an.</p>
<ul>
<li><a href="/rundfahrten">Mit der Barkasse durch den Hafen</a></li>
<li><a href="/fahrplan">Wann die Fähre im Winter fährt</a></li>
<li><a href="/tr/kurslar">Balıkçılık kursları</a></li>
<li><a href="/preise">Was ein Boot kostet</a></li>
<li><a href="/anfahrt">So kommen Sie zu uns</a></li>
</ul>`,
    }),
    '/rundfahrten': seite({
      title: 'Hafenrundfahrten',
      h1: 'Hafen&shy;rund&shy;fahrten',
      path: '/rundfahrten',
      body: '<p>Die Barkasse legt jede volle Stunde am Steg ab und fährt an den Docks, den Speichern und dem alten Leuchtturm vorbei. Die Fahrt dauert fünfzig Minuten, erzählt wird auf Deutsch und Englisch.</p>',
    }),
    '/fahrplan': seite({
      title: 'Fahrplan im Winter',
      h1: 'Winter<br>Fahrplan',
      path: '/fahrplan',
      body: '<p>Von November bis März fährt die kleine Fähre nur alle zwei Stunden. Bei Eis auf dem Fluss fällt sie aus; das steht dann bis acht Uhr morgens auf dieser Seite.</p>',
    }),
    '/tr/kurslar': seite({
      lang: 'tr',
      title: 'Balıkçılık kursları',
      h1: 'BALIKÇILIK KURSLARI',
      path: '/tr/kurslar',
      body: '<p>Olta atmayı, ağ onarmayı ve denizin dilini öğrenmek isteyenler için bir haftalık dersler. Gruplar en çok sekiz kişidir, malzemeyi biz veririz ve her sabah iskelede buluşuruz.</p>',
    }),
    '/preise': seite({
      title: 'Mietpreise',
      h1: 'Bootshaus Nordkai',
      path: '/preise',
      body: '<p>Ein Kajak kostet in der Stunde zwölf Euro, ein Kanu für drei Personen achtzehn. Ab vier Stunden gilt der Tagespreis, Westen und Paddel sind immer dabei.</p>',
    }),
    '/anfahrt': seite({
      title: 'Anfahrt mit Bahn und Bus',
      h1: 'Herzlich willkommen am Wasser',
      path: '/anfahrt',
      body: '<p>Vom Hauptbahnhof sind es zwölf Minuten mit der Linie drei bis zur Endstation. Von dort gehen Sie am Kran vorbei, bis die Schuppen aufhören und der Steg anfängt.</p>',
    }),
  },
  expect: [
    { check: 'sxo.title.no_heading_overlap', path: '/', result: 'quiet', why: 'On the start page a heading that is the site name passes, because every word of it is in the title.' },
    { check: 'sxo.title.no_heading_overlap', path: '/rundfahrten', result: 'quiet', why: 'Soft hyphens only say where the word may break; the heading reads Hafenrundfahrten like the title.' },
    { check: 'sxo.title.no_heading_overlap', path: '/fahrplan', result: 'quiet', why: 'The br is a line break between two words, Winter and Fahrplan, and both are in the title.' },
    { check: 'sxo.title.no_heading_overlap', path: '/tr/kurslar', result: 'quiet', why: 'In Turkish the lower case of I is ı, so the heading is the title in capitals.' },
    { check: 'sxo.title.no_heading_overlap', path: '/preise', result: 'fail', why: 'The heading of this inner page is only the site name and shares no word with what is left of the title.' },
    { check: 'sxo.title.no_heading_overlap', path: '/anfahrt', result: 'fail', why: 'The heading is a greeting and shares no word of four or more letters with the title.' },
  ],
};
