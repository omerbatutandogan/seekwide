import { page } from '../page.js';

export default {
  id: 'robots-syntax',
  about: 'A valid robots.txt whose lines end with a lone carriage return, with odd spacing, letter case and comments that start right after a value.',
  source: [
    'docs/CHECKS-SPEC.md: ai.access.search_bot_blocked, ai.robots.own_group_drops_general_rules, ai.robots.unlisted_token',
    'https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2',
    'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: '<p><a href="/prices">Prices</a></p>' }),
    '/prices': page({ title: 'Prices', path: '/prices', body: '<p><a href="/">Home</a></p>' }),
    '/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: [
        '# robots.txt of the harbour office, last changed in May',
        'User-agent: *',
        'Disallow: /attic/',
        '',
        'USER-AGENT : perplexitybot   # answer engine',
        'Disallow:/# no quotes, please',
        '',
        'User-agent: OAI-SearchBot',
        'Disallow: # nothing is closed',
        '',
        '# anthropic-ai had a group of its own until last year',
        'User-agent: claude-web',
        'Disallow: /attic/',
        '',
      ].join('\r'),
    },
  },
  expect: [
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'PerplexityBot', result: 'fail', why: 'CR alone ends a line, tokens match in any letter case, and a # starts a comment even right after the path, so the rule reads Disallow: /.' },
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'OAI-SearchBot', result: 'quiet', why: 'Without its comment the rule is an empty Disallow, which closes nothing.' },
    { check: 'ai.robots.own_group_drops_general_rules', path: '/robots.txt', page: false, match: 'OAI-SearchBot', result: 'fail', why: 'Its own group closes nothing, so the general Disallow: /attic/ does not hold for it.' },
    { check: 'ai.robots.own_group_drops_general_rules', path: '/robots.txt', page: false, match: 'PerplexityBot', result: 'quiet', why: 'Its own group closes the whole site and with it /attic/.' },
    { check: 'ai.robots.unlisted_token', path: '/robots.txt', page: false, match: 'Claude-Web', result: 'fail', why: 'A User-agent line names Claude-Web, in lower case, and Anthropic\'s page does not list that token.' },
    { check: 'ai.robots.unlisted_token', path: '/robots.txt', page: false, match: 'anthropic-ai', result: 'quiet', why: 'The token stands in a comment only; no User-agent line names it.' },
  ],
};
