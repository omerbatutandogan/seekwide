import { page } from '../page.js';

const pages = {
  '/embargo': { title: 'Under embargo', headers: { 'x-robots-tag': 'unavailable_after: 2031-06-25T15:00:00+00:00, nosnippet' } },
  '/notes': { title: 'Notes from the quay', head: '<meta name="robots" content="index, follow">\n<meta name="robots" content="max-snippet:0">' },
  '/diary': { title: 'Diary', head: '<meta name="googlebot-news" content="nosnippet">' },
  '/shop': { title: 'Shop', headers: { 'x-robots-tag': ['noarchive', 'otherbot: nosnippet'] } },
  '/terms': { title: 'Terms', head: '<meta name="robots" content="noindex, nosnippet">' },
  '/guide': { title: 'Guide', head: '<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1">' },
  '/prices': { title: 'Prices', head: '<meta name="GOOGLEBOT" content="Max-Snippet:50">' },
};

export default {
  id: 'snippet-scope',
  about: 'Snippet rules in meta tags and headers: some hold for Google Search, some for Google News, for another bot or for a page that is not indexed anyway.',
  source: [
    'docs/CHECKS-SPEC.md: ai.snippet.nosnippet, ai.snippet.max_snippet_set, ai.bing.legacy_ai_directive',
    'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, { title }]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, options]) => [path, page({ path, ...options })])),
  },
  expect: [
    { check: 'ai.snippet.nosnippet', path: '/embargo', result: 'fail', why: 'unavailable_after is a rule with a date and not the name of a bot, so nosnippet after it holds for every crawler.' },
    { check: 'ai.snippet.nosnippet', path: '/notes', result: 'fail', why: 'Several robots meta tags are combined, and max-snippet:0 is the same as nosnippet.' },
    { check: 'ai.snippet.nosnippet', path: '/diary', result: 'quiet', why: 'googlebot-news speaks to Google News only; Google Search may still show a snippet.' },
    { check: 'ai.snippet.nosnippet', path: '/shop', result: 'quiet', why: 'The header line with nosnippet names another bot.' },
    { check: 'ai.snippet.nosnippet', path: '/terms', result: 'quiet', why: 'The page is noindex, and only indexable pages are units.' },
    { check: 'ai.bing.legacy_ai_directive', path: '/shop', result: 'fail', why: 'The first header line gives noarchive to every crawler, Bing included, with no ai-training or ai-grounding directive.' },
    { check: 'ai.snippet.max_snippet_set', path: '/prices', result: 'fail', why: 'max-snippet:50 for Googlebot limits the snippet; names and values are not case-sensitive.' },
    { check: 'ai.snippet.max_snippet_set', path: '/guide', result: 'quiet', why: 'max-snippet:-1 sets no limit.' },
  ],
};
