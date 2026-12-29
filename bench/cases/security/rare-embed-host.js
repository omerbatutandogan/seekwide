import { page } from '../page.js';

// 51 berths and the start page: the check needs 50 html pages or more.
const extra = {
  7: '<script src="https://count-visits.test/c.js" async></script>',
  12: '<script type="text/plain" data-consent="ads" src="https://ads-later.test/t.js"></script>',
  20: '<script src="https://chat-desk.test/w.js" defer></script>',
  33: '<iframe src="https://chat-desk.test/box" title="Chat with the harbour office" width="320" height="420"></iframe>',
  40: '<iframe src="//tide-box.test/now" title="Tide now" width="320" height="180"></iframe>',
  44: '<link rel="preload" as="script" href="https://fast-files.test/next.js">',
};
const shared = '<script src="https://quay-assets.test/site.js" defer></script>';
const numbers = Array.from({ length: 51 }, (_, i) => i + 1);

export default {
  id: 'rare-embed-host',
  about: 'A site of 52 pages where a script and a frame come from hosts no other page uses, next to a blocked consent tag, a preload and a host that two pages use in two ways.',
  source: ['docs/CHECKS-SPEC.md: security.embeds.rare_host, "Embed"', 'https://web.dev/articles/hacked-with-malware'],
  maxPages: 60,
  routes: {
    '/': page({ title: 'Berths', path: '/', body: `<ul>${numbers.map((n) => `<li><a href="/berths/${n}">Berth ${n}</a></li>`).join('')}</ul>${shared}` }),
    ...Object.fromEntries(numbers.map((n) => [`/berths/${n}`, page({ title: `Berth ${n}`, path: `/berths/${n}`, body: `${extra[n] ?? ''}${shared}` })])),
  },
  expect: [
    { check: 'security.embeds.rare_host', path: '/berths/7', match: 'count-visits.test', result: 'fail', why: 'No other of the 52 pages loads anything from this host.' },
    { check: 'security.embeds.rare_host', path: '/berths/40', match: 'tide-box.test', result: 'fail', why: 'An address that starts with // names a host as well, and no other page loads anything from it.' },
    { check: 'security.embeds.rare_host', path: '/berths/7', match: 'quay-assets.test', result: 'quiet', why: 'Every page loads this script, so its host is not rare.' },
    { check: 'security.embeds.rare_host', path: '/berths/12', match: 'ads-later.test', result: 'quiet', why: 'type="text/plain" is no JavaScript type: the tag waits for consent and loads nothing.' },
    { check: 'security.embeds.rare_host', path: '/berths/20', match: 'chat-desk.test', result: 'quiet', why: 'Another page loads a frame from the same host, and scripts and frames count together.' },
    { check: 'security.embeds.rare_host', path: '/berths/44', match: 'fast-files.test', result: 'quiet', why: 'A preload link is neither a script nor a frame.' },
  ],
};
