import { page } from '../page.js';

/** @param {[string, string][]} entries hreflang value and address, as the page writes them */
const alternates = (entries) => entries.map(([code, href]) => `<link rel="alternate" hreflang="${code}" href="${href}">`).join('\n');

export default {
  id: 'hreflang-codes',
  about: 'Codes that look wrong and are right (uk is Ukrainian, eu is Basque, be is Belarusian), and codes that look right and are wrong.',
  source: [
    'docs/CHECKS-SPEC.md: seo.hreflang.invalid_code, seo.hreflang.not_absolute, seo.hreflang.x_default_missing',
    'https://developers.google.com/search/docs/specialty/international/localized-versions',
  ],
  routes: {
    '/': page({
      title: 'Seamen’s mission: choose your language',
      path: '/',
      head: alternates([
        ['x-default', '{origin}/'],
        ['EN-gb', '{origin}/'],
        ['uk', 'https://ukrainian.mission.example/'],
        ['eu', 'https://basque.mission.example/'],
        ['be', 'https://belarusian.mission.example/'],
        ['sr-Latn', 'https://serbian.mission.example/lat/'],
        ['zh-Hant-HK', 'https://chinese.mission.example/hk/'],
      ]),
      body: '<a href="/contact">Contact</a> <a href="/about">About the mission</a>',
    }),
    '/contact': page({
      title: 'Contact the seamen’s mission',
      path: '/contact',
      head: alternates([
        ['x-default', '{origin}/contact'],
        ['en-uk', '{origin}/contact'],
        ['es-419', 'https://spanish.mission.example/contacto'],
        ['pt_br', 'https://portuguese.mission.example/contato'],
        ['jp', 'https://japanese.mission.example/renraku'],
      ]),
    }),
    '/about': page({
      title: 'About the seamen’s mission',
      path: '/about',
      head: alternates([
        ['x-default', '{origin}/about'],
        ['en', '{origin}/about'],
        ['fr', '//french.mission.example/a-propos'],
      ]),
    }),
  },
  expect: [
    { check: 'seo.hreflang.invalid_code', path: '/', result: 'quiet', why: 'uk, eu and be are the ISO 639-1 codes of Ukrainian, Basque and Belarusian, a script code may stand in the middle, and letter case does not matter.' },
    { check: 'seo.hreflang.x_default_missing', path: '/', result: 'quiet', why: 'The start page names itself as x-default.' },
    { check: 'seo.hreflang.invalid_code', path: '/contact', match: 'en-uk', result: 'fail', why: 'UK is reserved in ISO 3166-1 and not assigned; Google names it as a code without effect. The region is GB.' },
    { check: 'seo.hreflang.invalid_code', path: '/contact', match: 'es-419', result: 'fail', why: 'Google names es-419 as a code that is not supported: 419 is no ISO 3166-1 alpha-2 region.' },
    { check: 'seo.hreflang.invalid_code', path: '/contact', match: 'pt_br', result: 'fail', why: 'The two codes are separated by a dash, not by an underscore.' },
    { check: 'seo.hreflang.invalid_code', path: '/contact', match: 'jp', result: 'fail', why: 'jp is a region; the language code of Japanese is ja.' },
    { check: 'seo.hreflang.not_absolute', path: '/about', match: '//french.mission.example/a-propos', result: 'fail', why: 'Google asks for the transport method in the address and gives //example.com/foo as the example of what not to write.' },
    { check: 'seo.hreflang.invalid_code', path: '/about', result: 'quiet', why: 'x-default, en and fr are all supported values.' },
  ],
};
