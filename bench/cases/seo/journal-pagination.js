import { page } from '../page.js';

/** Pages 1 to 3 of the journal, each with the posts it lists. */
const LISTS = [
  { path: '/journal/', posts: ['/journal/the-old-crane-2/', '/journal/spring-paint/'] },
  { path: '/journal/page/2/', posts: ['/journal/fog-bell/', '/journal/the-old-crane/'] },
  { path: '/journal/page/3/', posts: ['/journal/first-ferry/', '/journal/harbour-cats/'] },
];

const POSTS = {
  '/journal/the-old-crane/': page({
    title: 'The old crane &#8211; Quayside Inn',
    path: '/journal/the-old-crane/',
    h1: 'The old crane',
    description: 'Who built the crane and why it still stands on the quay.',
    body: '<p>The crane was built in the year the harbour wall was finished. It lifted barrels first, then engines, then nothing at all.</p>',
  }),
  '/journal/the-old-crane-2/': page({
    title: 'The old crane &#8211; Quayside Inn',
    path: '/journal/the-old-crane-2/',
    h1: 'The old crane gets a new coat',
    description: 'Four painters, two weeks and one very steep ladder.',
    body: '<p>This spring the crane was painted red again. We brought the painters coffee and took the pictures you see here.</p>',
  }),
  '/journal/spring-paint/': page({ title: 'Fresh paint for the shutters', path: '/journal/spring-paint/' }),
  '/journal/fog-bell/': page({ title: 'The fog bell rings again', path: '/journal/fog-bell/' }),
  '/journal/first-ferry/': page({ title: 'On the first ferry of the year', path: '/journal/first-ferry/' }),
  '/journal/harbour-cats/': page({ title: 'The cats of the harbour', path: '/journal/harbour-cats/' }),
};

const list = ({ path, posts }, i) =>
  page({
    title: 'Journal &#8211; Quayside Inn',
    path,
    h1: 'Journal',
    description: 'Notes from the quay: the weather, the boats and what the kitchen is cooking.',
    head: [
      i > 0 && `<link rel="prev" href="{origin}${LISTS[i - 1].path}">`,
      i < LISTS.length - 1 && `<link rel="next" href="{origin}${LISTS[i + 1].path}">`,
    ].filter(Boolean).join('\n'),
    body: `${posts.map((post) => `<article class="post"><h2><a href="${post}">${post.split('/')[2].replaceAll('-', ' ')}</a></h2><p>First lines of the post about ${post.split('/')[2].replaceAll('-', ' ')}.</p></article>`).join('\n')}
<nav class="pagination" aria-label="Posts pagination">
${LISTS.map((other, n) => (n === i ? `<span aria-current="page" class="page-numbers current">${n + 1}</span>` : `<a class="page-numbers" href="${other.path}">${n + 1}</a>`)).join('\n')}
</nav>`,
  });

export default {
  id: 'journal-pagination',
  about: 'The three pages of a blog list share one title and description, which Google allows for a paginated sequence; two posts share a title, and their addresses only look like a sequence.',
  source: [
    'docs/CHECKS-SPEC.md: seo.title.duplicate, seo.meta_description.duplicate',
    'https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading ("You can use the same titles and descriptions for all pages in the sequence.")',
  ],
  routes: {
    '/': page({ title: 'Quayside Inn, rooms and kitchen', path: '/', body: '<a href="/journal/">Journal</a>' }),
    ...Object.fromEntries(LISTS.map((entry, i) => [entry.path, list(entry, i)])),
    ...POSTS,
  },
  expect: [
    { check: 'seo.title.duplicate', path: '/journal/', result: 'quiet', why: 'Only the other pages of the same paginated sequence share the title, and Google says they may.' },
    { check: 'seo.title.duplicate', path: '/journal/page/2/', result: 'quiet', why: 'Only the other pages of the same paginated sequence share the title, and Google says they may.' },
    { check: 'seo.meta_description.duplicate', path: '/journal/page/3/', result: 'quiet', why: 'Only the other pages of the same paginated sequence share the description, and Google says they may.' },
    { check: 'seo.title.duplicate', path: '/journal/the-old-crane-2/', result: 'fail', why: 'Another post, not an earlier page of this one, has the same title; the 2 only keeps the addresses apart.' },
  ],
};
