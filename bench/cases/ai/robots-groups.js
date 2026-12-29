import { page } from '../page.js';

export default {
  id: 'robots-groups',
  about: 'A robots.txt whose groups are easy to misread: a crawl-delay and a blank line between two user-agent lines, one crawler named in two groups, and a crawler that follows the Googlebot group.',
  source: [
    'docs/CHECKS-SPEC.md: ai.access.search_bot_blocked, ai.robots.own_group_drops_general_rules, ai.robots.training_preference_invalid',
    'https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2.1',
    'https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2.4',
    'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
    'https://support.apple.com/en-us/119829',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: '<p><a href="/prices">Prices</a></p>' }),
    '/prices': page({ title: 'Prices', path: '/prices', body: '<p><a href="/">Home</a></p>' }),
    '/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: `# robots.txt of the harbour office
User-agent: *
Content-Signal: search=yes, ai-train=no
Content-Usage: train-ai=no
Disallow: /drafts/

User-agent: PerplexityBot
Crawl-delay: 10

User-agent: GPTBot
Disallow: /

User-agent: OAI-SearchBot

# two search crawlers, one set of rules
User-agent: Claude-SearchBot
Disallow: /drafts/

User-agent: DuckAssistBot
Disallow: /drafts/

User-agent: DuckAssistBot
Disallow: /

User-agent: Googlebot
Disallow: /
`,
    },
  },
  expect: [
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'PerplexityBot', result: 'fail', why: 'Crawl-delay is no rule of RFC 9309 and does not end the list of user agents, so PerplexityBot shares the GPTBot group and its Disallow: /.' },
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'DuckAssistBot', result: 'fail', why: 'Two groups name DuckAssistBot; their rules are combined into one group, and the second has Disallow: /.' },
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'Applebot', result: 'fail', why: 'robots.txt names Googlebot and not Applebot, and Apple says its crawler then follows the Googlebot rules.' },
    { check: 'ai.access.search_bot_blocked', path: '/', match: 'OAI-SearchBot', result: 'quiet', why: 'Its group closes /drafts/ only, so the start page is open to it.' },
    { check: 'ai.robots.own_group_drops_general_rules', path: '/robots.txt', page: false, match: 'OAI-SearchBot', result: 'quiet', why: 'Blank lines and comments do not end the list of user agents, so OAI-SearchBot shares the group below it, which repeats the general Disallow: /drafts/.' },
    { check: 'ai.robots.training_preference_invalid', path: '/robots.txt', page: false, match: 'content-usage[', result: 'fail', why: 'train-ai takes y or n; "no" is not a value of the label.' },
    { check: 'ai.robots.training_preference_invalid', path: '/robots.txt', page: false, match: 'content-signal[', result: 'quiet', why: 'search=yes and ai-train=no are signals and values that Cloudflare documents.' },
  ],
};
