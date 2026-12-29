import { page } from '../page.js';

const pages = {
  '/tides': { title: 'Tides', headers: { 'x-robots-tag': 'ai-grounding:disallowextended' } },
  '/pilots': { title: 'Pilots', headers: { 'x-robots-tag': 'Bingbot: ai-grounding:disallow' } },
  '/ropes': { title: 'Ropes', head: '<meta name="bingbot" content="nocache">' },
  '/sails': { title: 'Sails', head: '<meta name="googlebot" content="noarchive">' },
  '/buoys': { title: 'Buoys', headers: { 'x-robots-tag': 'googlebot: noarchive' } },
  '/anchors': { title: 'Anchors', head: '<meta name="robots" content="noarchive">\n<meta name="Bingbot" content="ai-training:disallow">' },
};

export default {
  id: 'bing-directives',
  about: 'Which preferences Bing reads: its AI directives in a header with and without a bot name, and noarchive or nocache given to Bing or to Google alone.',
  source: [
    'docs/CHECKS-SPEC.md: ai.bing.legacy_ai_directive, ai.bing.grounding_restricted',
    'https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, { title }]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, options]) => [path, page({ path, ...options })])),
  },
  expect: [
    { check: 'ai.bing.grounding_restricted', path: '/tides', result: 'fail', why: 'ai-grounding: in an X-Robots-Tag line is a directive and not the name of a bot, so the line holds for every crawler.' },
    { check: 'ai.bing.grounding_restricted', path: '/pilots', result: 'fail', why: 'The line names Bingbot and tells it not to ground answers in the page.' },
    { check: 'ai.bing.grounding_restricted', path: '/anchors', result: 'quiet', why: 'ai-training:disallow speaks about training only and does not restrict grounding.' },
    { check: 'ai.bing.legacy_ai_directive', path: '/ropes', result: 'fail', why: 'nocache in the bingbot tag, and no ai-training or ai-grounding directive next to it.' },
    { check: 'ai.bing.legacy_ai_directive', path: '/sails', result: 'quiet', why: 'Bing does not read the googlebot meta tag.' },
    { check: 'ai.bing.legacy_ai_directive', path: '/buoys', result: 'quiet', why: 'The header line speaks to Googlebot, not to Bing or to every crawler.' },
    { check: 'ai.bing.legacy_ai_directive', path: '/anchors', result: 'quiet', why: 'The page already states its preference in Bing\'s new form, with ai-training:disallow.' },
  ],
};
