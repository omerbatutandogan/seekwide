import { page } from '../page.js';

const pages = {
  '/prescription-only': ['Prescription only', '<p>Viagra, Cialis and every other tablet with sildenafil or tadalafil need a prescription. We hand them out at the counter and never by post without one.</p>'],
  '/notice-board': ['Notice board', '<p>The choir looks for two basses.</p><div style="display:none">online casino, casino bonus, no deposit bonus, sbobet</div>'],
  '/gift-guide': ['Gift guide', '<p>Soap, tea and a warm scarf are the presents we sell most.</p><p>replica watches and replica handbags, cheap jerseys, sent the same day</p>'],
  '/night-service': ['Night service', '<p>Ring twice after ten. The bell next to it belongs to the online casino on the first floor, not to us; it does not hand out sildenafil.</p>'],
};

export default {
  id: 'spam-own-subject',
  about: 'A pharmacy that uses the names of medicines for real, with gambling and counterfeit spam on two of its pages.',
  source: [
    'docs/CHECKS-SPEC.md: security.content.spam_terms, "Topic words"',
    'https://support.google.com/webmasters/answer/9044101',
  ],
  routes: {
    '/': page({
      title: 'Lighthouse Pharmacy',
      path: '/',
      body: `<p>Our online pharmacy answers questions about sildenafil, tadalafil and any other medicine on your prescription.</p>
<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>`,
    }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'security.content.spam_terms', path: '/', result: 'quiet', why: 'The title and the heading say pharmacy, so pharma terms are the subject of the site.' },
    { check: 'security.content.spam_terms', path: '/prescription-only', result: 'quiet', why: 'Four names of medicines on the site of a pharmacy; the start page makes the category its own for every page.' },
    { check: 'security.content.spam_terms', path: '/notice-board', result: 'fail', why: 'Gambling is another category than the one the start page is about, and text hidden by CSS counts.' },
    { check: 'security.content.spam_terms', path: '/gift-guide', result: 'fail', why: 'Three counterfeit terms on a site whose start page names no such goods.' },
    { check: 'security.content.spam_terms', path: '/night-service', result: 'quiet', why: 'One gambling term is below the two a category needs, and the pharma term belongs to the site\'s subject.' },
  ],
};
