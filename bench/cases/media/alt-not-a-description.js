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

const home = '<p><a href="/">Nordkai workshop</a></p>';

export default {
  id: 'alt-not-a-description',
  about: 'Alt text that is only a file name or a placeholder word, as content systems and editors leave it, next to alt text that looks like one but describes the image.',
  source: [
    'docs/CHECKS-SPEC.md: media.image.alt_placeholder',
    'https://www.w3.org/WAI/WCAG22/Techniques/failures/F30',
  ],
  routes: {
    '/': page({
      title: 'Nordkai workshop',
      path: '/',
      body: `<ul>
<li><a href="/launch">Launch of the new pilot boat</a></li>
<li><a href="/fleet">The boats we look after</a></li>
<li><a href="/de/anreise">Anreise zum Nordkai</a></li>
<li><a href="/ja/sunset">港の夕暮れ</a></li>
<li><a href="/manual">Saving pictures for the web</a></li>
<li><a href="/partners">Who we work with</a></li>
<li><a href="/pier">Where the workshop is</a></li>
<li><a href="/de/atelier">Zu Besuch im Atelier</a></li>
</ul>`,
    }),
    '/launch': page({
      title: 'Launch of the new pilot boat',
      path: '/launch',
      body: `<figure class="wp-block-image size-large"><img fetchpriority="high" decoding="async" width="1024" height="683" src="{origin}/wp-content/uploads/2026/03/DSC_0481-1024x683.jpg" alt="DSC_0481" class="wp-image-214" srcset="{origin}/wp-content/uploads/2026/03/DSC_0481-1024x683.jpg 1024w, {origin}/wp-content/uploads/2026/03/DSC_0481-300x200.jpg 300w, {origin}/wp-content/uploads/2026/03/DSC_0481.jpg 1800w" sizes="(max-width: 1024px) 100vw, 1024px"/></figure>
${home}`,
    }),
    '/fleet': page({
      title: 'The boats we look after',
      path: '/fleet',
      body: `<img alt="hero_quay_final-2" width="1920" height="800" decoding="async" data-nimg="1" src="/_next/image?url=%2Fimages%2Fhero_quay_final-2.jpg&amp;w=3840&amp;q=75" srcset="/_next/image?url=%2Fimages%2Fhero_quay_final-2.jpg&amp;w=1920&amp;q=75 1x, /_next/image?url=%2Fimages%2Fhero_quay_final-2.jpg&amp;w=3840&amp;q=75 2x" style="color:transparent">
${home}`,
    }),
    '/de/anreise': foreign({
      lang: 'de',
      title: 'Anreise zum Nordkai',
      path: '/de/anreise',
      body: `<p>Vom Bahnhof sind es zwölf Minuten mit der Straßenbahn bis zur Endstation. Von dort führt der Weg am Kran vorbei zum Tor.</p>
<img src="/img/tor-am-kran.jpg" width="1200" height="800" alt="Bild 3">`,
    }),
    '/ja/sunset': foreign({
      lang: 'ja',
      title: '港の夕暮れ',
      path: '/ja/sunset',
      body: `<p>冬の夕方、北埠頭のクレーンの向こうに日が沈みます。晴れた日は四時ごろがいちばんきれいです。</p>
<img src="/img/yuugure.jpg" width="1200" height="800" alt="画像">`,
    }),
    '/manual': page({
      title: 'Saving pictures for the web',
      path: '/manual',
      body: `<p>Open the export dialog and pick the smallest file type your readers can see.</p>
<img src="/img/export-dialog.png" width="900" height="560" alt="Export dialog with the file type set to .webp">
${home}`,
    }),
    '/partners': page({
      title: 'Who we work with',
      path: '/partners',
      body: `<p>Our sails come from a loft that has sewn for this harbour for three generations.</p>
<img src="/img/varn-hollis.svg" width="240" height="80" alt="Varn-Hollis">
${home}`,
    }),
    '/pier': page({
      title: 'Where the workshop is',
      path: '/pier',
      body: `<p>Walk past the crane until the numbers on the sheds reach fourteen.</p>
<img src="/img/pier-14.jpg" width="1200" height="800" alt="Pier 14">
${home}`,
    }),
    '/de/atelier': foreign({
      lang: 'de',
      title: 'Zu Besuch im Atelier',
      path: '/de/atelier',
      body: `<p>In der alten Segelmacherei arbeitet seit dem Frühjahr eine Bildhauerin. Ihre Figuren stehen bald an der Kaimauer.</p>
<img src="/img/atelier.jpg" width="1200" height="800" alt="Bildhauerin an der Werkbank">`,
    }),
  },
  expect: [
    { check: 'media.image.alt_placeholder', path: '/launch', result: 'fail', why: 'DSC_0481 is the name the camera gave the file; the size WordPress adds to the copy it shows does not make it a description (F30, file names).' },
    { check: 'media.image.alt_placeholder', path: '/fleet', result: 'fail', why: 'The alt is the name of the image file, which the image service carries in its url parameter (F30, file names).' },
    { check: 'media.image.alt_placeholder', path: '/manual', result: 'quiet', why: 'The alt describes the screenshot in a sentence that happens to end in .webp; it is not the name of a file.' },
    { check: 'media.image.alt_placeholder', path: '/partners', result: 'quiet', why: 'The name as the brand writes it is the right text for its logo, though the file is named after it (the spec\'s Coca-Cola example).' },
    { check: 'media.image.alt_placeholder', path: '/pier', result: 'quiet', why: '"Pier 14" says what the picture shows; it is not the file name pier-14 as written.' },
    { check: 'media.image.alt_placeholder', path: '/de/atelier', result: 'quiet', why: 'The word "Bildhauerin" (sculptor) starts with "Bild", but the alt describes the picture.' },
  ],
};
