import { page } from '../page.js';

const pages = {
  '/specialists': ['Specialists on the quay', '<p>A specialist checks the ropes, a specialist checks the engine, and a third specialist checks both specialists. The socialist choir of the dockers sings on Fridays; its leader, a retired socialist councillor, is a specialist for sea songs.</p>'],
  '/guest-book-rules': ['Guest book rules', `<p>An entry with a word from our block list is not shown.</p>
<script>window.blockedWords = ["viagra", "cialis", "online casino", "casino bonus", "replica watches", "replica handbags"];</script>
<script type="application/json" id="block-list">{"words":["kamagra","levitra","judi online","slot gacor"]}</script>`],
  '/price-list': ['Price list', '<table><tbody><tr><td>viagra</td><td>19</td></tr><tr><td>cialis</td><td>24</td></tr><tr><td>levitra</td><td>21</td></tr></tbody></table>'],
  '/readers-links': ['Links from readers', '<p>Two readers sent us an address: <a href="https://open-market.test/viagra-generic/">the first one</a> and <a href="https://open-market.test/shop/buy-cialis/">the second one</a>.</p>'],
  '/parish-news': ['Parish news', '<p>The council turned down the online casino that had asked for a berth. The chemist reports that sildenafil was out of stock for a week in May.</p>'],
  '/night-events': ['Night events', '<p>Play at the online casino tonight, take the casino bonus first, then the no deposit bonus.</p>'],
  '/duyuru': ['Notice of the week', '<p lang="tr">CANLI BAHİS VE KAÇAK BAHİS ADRESLERİ, DENEME BONUSU VEREN SAYFALAR</p>'],
};

export default {
  id: 'spam-words',
  about: 'Spam terms in cells, in link addresses and in Turkish capitals, next to pages that hold the same letters inside other words, in a script, or one term of two kinds.',
  source: [
    'docs/CHECKS-SPEC.md: security.content.spam_terms, "Spam terms"',
    'https://support.google.com/webmasters/answer/9044101',
  ],
  routes: {
    '/': page({
      title: 'Harbour district',
      path: '/',
      body: `<p>The walk starts at the old casino, a listed building that has been the public library since 1974.</p>
<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>`,
    }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'security.content.spam_terms', path: '/specialists', result: 'quiet', why: 'Terms count as whole words only; "specialist" and "socialist" merely contain the letters of one.' },
    { check: 'security.content.spam_terms', path: '/guest-book-rules', result: 'quiet', why: 'The terms stand only in script elements, a block list against spam; only visible text and link addresses are read.' },
    { check: 'security.content.spam_terms', path: '/price-list', result: 'fail', why: 'Each table cell shows its word on its own, so the visible text has three whole pharma terms, although no space stands between the tags.' },
    { check: 'security.content.spam_terms', path: '/readers-links', result: 'fail', why: 'The words of the addresses of links to other sites count, and the two addresses name two pharma terms.' },
    { check: 'security.content.spam_terms', path: '/parish-news', result: 'quiet', why: 'One gambling term and one pharma term: no category has the two matches the rule asks for.' },
    { check: 'security.content.spam_terms', path: '/night-events', result: 'fail', why: 'Three gambling terms, and the start page names a casino only in its text, not in its title, description or headings, so gambling is not its subject.' },
    { check: 'security.content.spam_terms', path: '/duyuru', result: 'fail', why: '"CANLI BAHİS", "KAÇAK BAHİS" and "DENEME BONUSU" are listed terms in Turkish capitals; I and İ match as i.' },
  ],
};
