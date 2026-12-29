import { page, prose } from '../page.js';

const LINKS = ['/crew', '/deck', '/galley', '/anchor', '/bridge', '/radio'];

/** @param {string} start everything before the title: the doctype, the html tag and the head tag */
const html = (path, start, title) => `${start}
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${title}</title>
<meta name="description" content="${title}, told by the people on board.">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<h1>${title}</h1>
${prose(title)}
<a href="/">Start</a>
</body>
</html>`;

export default {
  id: 'page-language',
  about: 'Ways to declare the language that do not count (an empty value, xml:lang, the body, a header, a comment), and ways that do.',
  source: [
    'docs/CHECKS-SPEC.md: seo.html.lang_missing',
    'https://www.w3.org/WAI/standards-guidelines/act/rules/b5c3f8/',
    'https://html.spec.whatwg.org/multipage/dom.html#the-lang-and-xml:lang-attributes',
  ],
  routes: {
    '/': page({ title: 'The training ship Shearwater', path: '/', body: `<ul>${LINKS.map((path) => `<li><a href="${path}">On board: ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/crew': { body: html('/crew', '<!doctype html>\n<html lang="">\n<head>', 'The crew of the ship') },
    '/deck': { body: html('/deck', '<!doctype html>\n<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">\n<head>', 'The deck and its rules') },
    '/galley': {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-language': 'en' },
      body: html('/galley', '<!doctype html>\n<html>\n<head>\n<meta http-equiv="content-language" content="en">', 'The galley and its cook').replace('<body>', '<body lang="en">'),
    },
    '/anchor': {
      body: html(
        '/anchor',
        `<!doctype html>
<!--[if IE 8]> <html class="no-js ie8" lang="en"> <![endif]-->
<!--[if gt IE 8]><!--> <html class="no-js"> <!--<![endif]-->
<head>`,
        'The anchor and its chain',
      ),
    },
    '/bridge': {
      body: html(
        '/bridge',
        `<!doctype html>
<!--[if IE 8]> <html class="no-js ie8" lang="en"> <![endif]-->
<!--[if gt IE 8]><!--> <html class="no-js" lang="en"> <!--<![endif]-->
<head>`,
        'The bridge at night',
      ),
    },
    '/radio': { body: html('/radio', `<!doctype html>\n<html data-layout="wide > narrow" class='no-js' LANG='en-GB'>\n<head>`, 'The radio room') },
  },
  expect: [
    { check: 'seo.html.lang_missing', path: '/crew', result: 'fail', why: 'An empty lang says that the language is unknown; the W3C rule asks for a value that is not empty.' },
    { check: 'seo.html.lang_missing', path: '/deck', result: 'fail', why: 'In an HTML document xml:lang has no effect on the language; the W3C rule lists a page with only xml:lang as failed.' },
    { check: 'seo.html.lang_missing', path: '/galley', result: 'fail', why: 'The body, a header and a meta tag name the language, but the html element has no lang attribute.' },
    { check: 'seo.html.lang_missing', path: '/anchor', result: 'fail', why: 'The html tag with a lang attribute is inside a comment for an old browser; the one that counts has none.' },
    { check: 'seo.html.lang_missing', path: '/bridge', result: 'quiet', why: 'The html tag outside the comment has lang="en".' },
    { check: 'seo.html.lang_missing', path: '/radio', result: 'quiet', why: 'LANG is a lang attribute in capitals; the > before it stands inside a quoted value.' },
  ],
};
