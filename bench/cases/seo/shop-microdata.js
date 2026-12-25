import { page } from '../page.js';

const PATHS = ['/plate', '/bowl', '/vase', '/cup', '/tray', '/jug', '/shelf'];
const IMG = 'https://img.potters.example';

const offer = (inside) => `<div itemprop="offers" itemscope itemtype="https://schema.org/Offer">${inside}<link itemprop="availability" href="https://schema.org/InStock"></div>`;

export default {
  id: 'shop-microdata',
  about: 'Microdata as shop themes write it: a plain price next to a formatted one, a price with its currency sign, a brand name that is not the product name, an offer elsewhere on the page.',
  source: [
    'docs/CHECKS-SPEC.md: seo.product.required_missing, .price_format, .currency_missing, .rating_incomplete',
    'https://schema.org/price',
    'https://html.spec.whatwg.org/multipage/microdata.html#attr-itemref',
    'https://developers.google.com/search/docs/appearance/structured-data/review-snippet',
  ],
  routes: {
    '/': page({ title: 'Potters on the pier', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Pottery: ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/plate': page({
      title: 'Stoneware plate',
      path: '/plate',
      body: `<div itemscope itemtype="http://schema.org/Product">
<h2 itemprop="name">Stoneware plate</h2>
<img itemprop="image" src="${IMG}/plate.jpg" alt="Grey plate with a blue rim" width="600" height="600">
${offer('<span class="price" itemprop="price" content="1450.00">£1,450.00</span> for a set of forty<meta itemprop="priceCurrency" content="GBP">')}
</div>`,
    }),
    '/bowl': page({
      title: 'Soup bowl with two ears',
      path: '/bowl',
      body: `<div itemscope itemtype="https://schema.org/Product">
<h2 itemprop="name">Soup bowl</h2>
${offer('<span class="price" itemprop="price">£18.00</span><meta itemprop="priceCurrency" content="GBP">')}
</div>`,
    }),
    '/vase': page({
      title: 'Tall vase for long stems',
      path: '/vase',
      body: `<div itemscope itemtype="https://schema.org/Product">
<h2 itemprop="name">Tall vase</h2>
${offer('<span class="price" itemprop="price" content="32.00">£32.00</span>')}
</div>`,
    }),
    '/cup': page({
      title: 'Enamel cup for the boat',
      path: '/cup',
      body: `<div itemscope itemtype="https://schema.org/Product">
<h2>Enamel cup</h2>
<p>Made by <span itemprop="brand" itemscope itemtype="https://schema.org/Brand"><span itemprop="name">Potters on the pier</span></span></p>
${offer('<meta itemprop="price" content="9.00"><meta itemprop="priceCurrency" content="GBP">£9.00')}
</div>`,
    }),
    '/tray': page({
      title: 'Oak tray with handles',
      path: '/tray',
      body: `<div itemscope itemtype="https://schema.org/Product">
<h2 itemprop="name">Oak tray</h2>
<p itemprop="aggregateRating" itemscope itemtype="https://schema.org/AggregateRating"><span itemprop="ratingValue">4.6</span> of <span itemprop="bestRating">5</span> stars</p>
${offer('<meta itemprop="price" content="27.00"><meta itemprop="priceCurrency" content="GBP">£27.00')}
</div>`,
    }),
    '/jug': page({
      title: 'Water jug for two litres',
      path: '/jug',
      body: `<div itemscope itemtype="https://schema.org/Product" itemref="buy-box">
<h2 itemprop="name">Water jug</h2>
</div>
<p>Holds two litres and pours without a drip.</p>
<div id="buy-box">${offer('<meta itemprop="price" content="21.00"><meta itemprop="priceCurrency" content="GBP">£21.00')}</div>`,
    }),
    '/shelf': page({
      title: 'Everything on the shelf',
      path: '/shelf',
      body: `<ul itemscope itemtype="https://schema.org/ItemList">
<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><meta itemprop="position" content="1"><div itemprop="item" itemscope itemtype="https://schema.org/Product"><a itemprop="url" href="/bowl"><span itemprop="name">Soup bowl</span></a></div></li>
<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><meta itemprop="position" content="2"><div itemprop="item" itemscope itemtype="https://schema.org/Product"><a itemprop="url" href="/vase"><span itemprop="name">Tall vase</span></a></div></li>
</ul>`,
    }),
  },
  expect: [
    { check: 'seo.product.price_format', path: '/plate', result: 'quiet', why: 'The price is the content attribute, 1450.00; schema.org shows this way of pairing a plain value with a formatted text.' },
    { check: 'seo.product.price_format', path: '/bowl', result: 'fail', why: 'The price is the text £18.00, and schema.org asks for no currency sign in the value.' },
    { check: 'seo.product.currency_missing', path: '/vase', result: 'fail', why: 'The offer has a price and no priceCurrency; the sign in the text is not read.' },
    { check: 'seo.product.required_missing', path: '/cup', result: 'fail', why: 'The only name belongs to the brand item inside the product; the product itself has none.' },
    { check: 'seo.product.rating_incomplete', path: '/tray', result: 'fail', why: '"At least one of ratingCount or reviewCount is required", and the rating gives neither.' },
    { check: 'seo.product.required_missing', path: '/jug', result: 'quiet', why: 'itemref adds the offer in #buy-box to the product, so it has a name and an offer.' },
    { check: 'seo.product.required_missing', path: '/shelf', result: 'quiet', why: 'The products are entries of an ItemList, not the subject of the page.' },
  ],
};
