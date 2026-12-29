import { page, prose } from '../page.js';

export default {
  id: 'html-lang',
  about: 'One page of two has no lang attribute.',
  source: ['docs/CHECKS-SPEC.md: seo.html.lang_missing'],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: '<a href="/about">About us</a>' }),
    '/about': {
      body: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>About the harbour office</title></head><body><h1>About us</h1>${prose('The harbour office')}<a href="/">Home</a></body></html>`,
    },
  },
  expect: [
    { check: 'seo.html.lang_missing', path: '/about', result: 'fail', why: 'The html element has no lang attribute.' },
    { check: 'seo.html.lang_missing', path: '/', result: 'quiet', why: 'lang="en" is set.' },
  ],
};
