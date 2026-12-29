# Labelled cases

A case is a tiny website and what an audit of it must say. `bench/accuracy.js` serves each case from a local server, crawls it with the real crawler, runs every check and compares the findings with the labels.

A label states what is right according to `docs/CHECKS-SPEC.md` and the official documentation it names. It is never copied from what Seekwide reports.

One file per case, `bench/cases/<module>/<id>.js`, with a default export:

```js
import { page } from '../page.js';

export default {
  id: 'html-lang',                       // the file name without .js, unique across all modules
  about: 'One page of two has no lang attribute.',
  source: ['docs/CHECKS-SPEC.md: seo.html.lang_missing'],   // what the labels rest on; add the URL of an official page when it decides a label
  routes: {                              // as test/helpers/http-server.js takes them; '{origin}' in a string body or header becomes the server's origin
    '/': page({ title: 'Harbour tours', path: '/', body: '<a href="/about">About us</a>' }),
    '/about': { headers: { 'x-robots-tag': 'noarchive' }, body: '<!doctype html>...' },
  },
  maxPages: 30,                          // optional, 30 by default
  expect: [
    { check: 'seo.html.lang_missing', path: '/about', result: 'fail', why: 'html has no lang attribute' },
    { check: 'seo.html.lang_missing', path: '/', result: 'quiet', why: 'lang="en" is set' },
  ],
};
```

`expect`:

- `check`: the id of a check in `docs/checks.md`.
- `path`: the path of the finding's `url` as it is served, with its query if it has one; `null` for a finding of the whole site that has no URL.
- `result`: `fail`, the audit must report the finding; `quiet`, it must not (the unit passes, or is not a unit at all).
- `match`: optional, for a page that can have several findings of one check: a text that must occur in the finding's selector, evidence or related URLs, where the server's origin is written `{origin}`. With `quiet`, no finding with that text may exist.
- `page`: `false` when `path` is not a crawled page (robots.txt, a sitemap file). Otherwise a path that was not crawled makes the case broken.
- `why`: the reason, in one sentence, with the rule it rests on.

Limits: the site is plain http on 127.0.0.1, so checks that need `live_site` do not run; nor do checks that need another service or a request of their own (`outbound`, `image_files`, `social_images`, `app_files`, `llms_txt`, `lab_data`, `field_data`, `lab_audits`, `wordpress_feed`, `page_targets`, `search_queries`, `page_queries`). Links to other hosts may be written (use names under `.test` or `.example`); nothing is requested there. The crawler starts at `/` and also reads `/robots.txt` and the sitemap when the case serves them.
