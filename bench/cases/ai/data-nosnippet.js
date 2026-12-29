import { page } from '../page.js';

const start = '<p>The tour starts at the old crane at ten and ends at the fish market an hour later. The boat is open, so bring a jacket; the crew lends blankets on cold mornings.</p>';
const price = '<p>Tickets cost nine euros for adults and five for children over seven. Families of four pay twenty-two euros together, and dogs sail free as long as they stay off the benches.</p>';
const wind = '<p>In strong wind the tour is moved to the next day, and nobody loses money. The office writes to everyone who left a number, usually before eight in the morning.</p>';
const group = '<p>Schools and clubs can have the boat to themselves on Mondays. Please write two weeks ahead, say how many you are and whether anyone needs the ramp.</p>';
const crew = '<p>The crew has sailed this harbour for thirty years and knows every stone in it.</p>';
const home = '<p><a href="/">All pages</a></p>';

/** A page without the shared prose, so that the case decides how many words are marked. */
const own = (path, title, body) => ({
  body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title}: when the boat leaves, what it costs and what happens in bad weather.">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
${body}
${home}
</body>
</html>`,
});

const pages = {
  '/charter': ['Charter', `<main><h1>Charter</h1>${start}${price}<div data-nosnippet><h2>Small print</h2><section data-nosnippet>${wind}${group}</section></div>${crew}</main>`],
  '/regatta': ['Regatta day', `<main><h1>Regatta day</h1><div data-nosnippet>${start}</div><div data-nosnippet>${price}</div>${group}<section data-nosnippet>${wind}</section></main>`],
  '/season': ['The new season', `<div data-nosnippet="false"><h1>The new season</h1>${start}${price}${wind}</div>`],
  '/history': ['History of the tour', `<main><div data-nosnippet><h1>History of the tour</h1></div>${start}${price}${wind}${group}</main>`],
  '/faq': ['Questions', `<header data-nosnippet><h1>Questions</h1><p>Answers from the office.</p></header><main>${start}${price}${wind}</main>`],
  '/club-rules': ['Club rules', `<article data-nosnippet><h1>Club rules</h1>${start}${price}${wind}${group}</article>`],
  '/contact': ['Contact', `<div data-nosnippet><p>This site keeps no cookies.</p></div><main><h1>Contact</h1>${start}${group}<p>In an emergency call <span data-nosnippet>the bridge on channel twelve</span>.</p>${wind}</main>`],
};

export default {
  id: 'data-nosnippet',
  about: 'data-nosnippet on a part of the page, on most of it in several pieces, inside itself, with a value, and on elements Google does not honour it on.',
  source: [
    'docs/CHECKS-SPEC.md: ai.snippet.data_nosnippet_main',
    'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag#data-nosnippet-attr',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, own(path, title, body)])),
  },
  expect: [
    { check: 'ai.snippet.data_nosnippet_main', path: '/charter', result: 'quiet', why: 'The section lies inside the marked div, so its words count once: about 40% of the page, and not the h1.' },
    { check: 'ai.snippet.data_nosnippet_main', path: '/regatta', result: 'fail', why: 'Three marked elements hold well over half of the visible words together, though each alone holds less.' },
    { check: 'ai.snippet.data_nosnippet_main', path: '/season', result: 'fail', why: 'data-nosnippet is a boolean attribute whose value Google ignores, "false" too, and the div holds the h1 and nearly all words.' },
    { check: 'ai.snippet.data_nosnippet_main', path: '/history', result: 'fail', why: 'The marked div holds the first h1, which is enough although it has only a few words.' },
    { check: 'ai.snippet.data_nosnippet_main', path: '/faq', result: 'quiet', why: 'Google honours the attribute on span, div and section only; a header is none of them.' },
    { check: 'ai.snippet.data_nosnippet_main', path: '/club-rules', result: 'quiet', why: 'An article with the attribute is not a span, div or section, so the page has no marked element that counts.' },
    { check: 'ai.snippet.data_nosnippet_main', path: '/contact', result: 'quiet', why: 'Only a notice and a few words are marked, far less than half, and not the heading.' },
  ],
};
