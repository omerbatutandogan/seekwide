import { page } from '../page.js';

const pages = {
  '/prices': 'Prices',
  '/~crew/list': 'The crew',
  '/~crew/rota': 'Who sails when',
  '/guides/print': 'The guide to print',
  '/guides/printing': 'How we print the guide',
};

export default {
  id: 'robots-precedence',
  about: 'Rules that contradict each other: the start page alone is opened, an allow as long as the disallow, a path with an escaped tilde, and a wildcard with an end anchor.',
  source: [
    'docs/CHECKS-SPEC.md: ai.access.search_bot_blocked, ai.access.search_bot_partial',
    'https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2.2',
    'https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2.3',
    'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, title]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, title]) => [path, page({ title, path })])),
    '/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: `User-agent: *
Disallow: /cellar/

User-agent: OAI-SearchBot
Disallow: /
Allow: /$

User-agent: Claude-SearchBot
Disallow: /
Allow: /

User-agent: PerplexityBot
Disallow: /cellar/
Disallow: /%7Ecrew/
Allow: /~crew/rota

User-agent: DuckAssistBot
Disallow: /cellar/
Disallow: /*/print$
`,
    },
  },
  expect: [
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'OAI-SearchBot', result: 'quiet', why: 'Allow: /$ is longer than Disallow: / and matches exactly the start page.' },
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'Claude-SearchBot', result: 'quiet', why: 'An allow rule and a disallow rule of the same length: the allow rule is used, in whatever order they stand.' },
    { check: 'ai.access.search_bot_partial', path: '/prices', match: 'OAI-SearchBot', result: 'fail', why: 'Allow: /$ opens the start page only; every other page falls to Disallow: /.' },
    { check: 'ai.access.search_bot_partial', path: '/prices', match: 'Claude-SearchBot', result: 'quiet', why: 'Allow: / is as long as Disallow: / and wins for every page.' },
    { check: 'ai.access.search_bot_partial', path: '/~crew/list', match: 'PerplexityBot', result: 'fail', why: '%7E is an escaped unreserved character and is decoded before the comparison, so the rule closes /~crew/.' },
    { check: 'ai.access.search_bot_partial', path: '/~crew/rota', match: 'PerplexityBot', result: 'quiet', why: 'Allow: /~crew/rota is the longer match for this page.' },
    { check: 'ai.access.search_bot_partial', path: '/guides/print', match: 'DuckAssistBot', result: 'fail', why: '/*/print$ matches any path that ends in /print.' },
    { check: 'ai.access.search_bot_partial', path: '/guides/printing', match: 'DuckAssistBot', result: 'quiet', why: 'The $ ends the match, so a path that goes on after /print is not closed.' },
  ],
};
