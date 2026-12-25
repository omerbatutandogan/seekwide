import { page } from '../page.js';

const PATHS = ['/lamp', '/rope', '/anchor', '/compass', '/flag', '/bell', '/buoy'];
const IMG = 'https://img.tidemark.example';
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

export default {
  id: 'shop-json-ld',
  about: 'Product markup as shop systems write it: a price in priceSpecification, variants of a ProductGroup, a local price format, an empty price, a free product, a complete product in unusual forms.',
  source: [
    'docs/CHECKS-SPEC.md: seo.product.required_missing, .price_missing, .price_format, .currency_missing, .merchant_fields_missing',
    'https://developers.google.com/search/docs/appearance/structured-data/product-snippet',
    'https://developers.google.com/search/docs/appearance/structured-data/product-variants',
    'https://schema.org/price',
  ],
  routes: {
    '/': page({ title: 'Tidemark, things for boats', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Buy: ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/lamp': page({
      title: 'Cabin lamp',
      path: '/lamp',
      head: jsonLd({
        '@context': 'https://schema.org/',
        '@graph': [
          { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Lamps', item: '{origin}/' }] },
          {
            '@type': 'Product',
            '@id': '{origin}/lamp#product',
            name: 'Cabin lamp',
            url: '{origin}/lamp',
            description: 'A brass lamp for the cabin.',
            image: `${IMG}/lamp.jpg`,
            sku: 'CL-7',
            offers: [
              {
                '@type': 'Offer',
                priceSpecification: [{ '@type': 'UnitPriceSpecification', price: '24.00', priceCurrency: 'GBP', valueAddedTaxIncluded: true, validThrough: '2027-12-31' }],
                availability: 'https://schema.org/InStock',
                url: '{origin}/lamp',
              },
            ],
          },
        ],
      }),
    }),
    '/rope': page({
      title: 'Mooring rope in two lengths',
      path: '/rope',
      head: jsonLd({
        '@context': 'http://schema.org/',
        '@id': '/rope#product',
        '@type': 'ProductGroup',
        brand: { '@type': 'Brand', name: 'Tidemark' },
        name: 'Mooring rope',
        description: 'Three strands, spliced by hand.',
        productGroupID: '8231',
        url: '{origin}/rope',
        hasVariant: [10, 20].map((metres) => ({
          '@id': `/rope?variant=${metres}#variant`,
          '@type': 'Product',
          name: `Mooring rope - ${metres} m`,
          image: `${IMG}/rope-${metres}.jpg`,
          sku: `MR-${metres}`,
          offers: { '@id': `/rope?variant=${metres}#offer`, '@type': 'Offer', availability: 'http://schema.org/InStock', price: `${metres}.50`, priceCurrency: 'GBP', url: `{origin}/rope?variant=${metres}` },
        })),
      }),
    }),
    '/anchor': page({
      title: 'Folding anchor in two weights',
      path: '/anchor',
      head: jsonLd({
        '@context': 'https://schema.org',
        '@type': 'ProductGroup',
        name: 'Folding anchor',
        description: 'Folds flat for small lockers.',
        productGroupID: '8240',
        variesBy: ['https://schema.org/weight'],
        hasVariant: [
          { '@type': 'Product', name: 'Folding anchor - 4 kg', sku: 'FA-4', image: `${IMG}/anchor-4.jpg`, offers: { '@type': 'Offer', price: 39, priceCurrency: 'GBP', availability: 'https://schema.org/InStock' } },
          { '@type': 'Product', name: 'Folding anchor - 8 kg', sku: 'FA-8', image: `${IMG}/anchor-8.jpg` },
        ],
      }),
    }),
    '/compass': page({
      title: 'Deck compass',
      path: '/compass',
      head: jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'Deck compass',
        image: [`${IMG}/compass.jpg`],
        offers: { '@type': 'Offer', price: '1.299,90', priceCurrency: 'TL', availability: 'https://schema.org/InStock' },
      }),
    }),
    '/flag': page({
      title: 'Signal flags',
      path: '/flag',
      head: jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'Signal flags',
        image: `${IMG}/flags.jpg`,
        offers: { '@type': 'Offer', price: null, priceCurrency: 'GBP', availability: 'https://schema.org/OutOfStock' },
      }),
    }),
    '/bell': page({
      title: 'Sound of our ship bell, free download',
      path: '/bell',
      head: jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'Sound of our ship bell',
        image: `${IMG}/bell.jpg`,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'GBP', availability: 'https://schema.org/InStock' },
      }),
    }),
    '/buoy': page({
      title: 'Mooring buoy',
      path: '/buoy',
      head: jsonLd({
        '@context': 'https://schema.org/',
        '@type': ['Product'],
        name: 'Mooring buoy',
        description: 'Orange, with a steel ring on both ends.',
        image: { '@type': 'ImageObject', contentUrl: `${IMG}/buoy.jpg` },
        brand: 'Tidemark',
        gtin13: 4000000000006,
        offers: [
          { '@type': 'Offer', name: 'One buoy', price: 45, priceCurrency: 'GBP', availability: 'InStock' },
          { '@type': 'Offer', name: 'Four buoys', price: '160', priceCurrency: 'GBP', availability: 'http://schema.org/PreOrder' },
        ],
      }),
    }),
  },
  expect: [
    { check: 'seo.product.price_missing', path: '/lamp', result: 'quiet', why: 'The offer gives its price in priceSpecification, which Google accepts in place of price.' },
    { check: 'seo.product.required_missing', path: '/rope', result: 'quiet', why: 'Both variants have a name and an offer; the ProductGroup around them is no product of its own.' },
    { check: 'seo.product.required_missing', path: '/anchor', result: 'fail', why: 'The 8 kg variant has a name but no offer, review or rating, and its group gives none to share.' },
    { check: 'seo.product.price_format', path: '/compass', result: 'fail', why: '1.299,90 has a thousands separator and a decimal comma; schema.org asks for a full stop and no separators.' },
    { check: 'seo.product.currency_missing', path: '/compass', result: 'fail', why: 'TL is no three-letter ISO 4217 code; the Turkish lira is TRY.' },
    { check: 'seo.product.price_missing', path: '/flag', result: 'fail', why: 'The price is null, which in JSON-LD is the same as no price.' },
    { check: 'seo.product.price_missing', path: '/bell', result: 'quiet', why: 'The price is 0, which is how Google asks for a product "available without payment".' },
    { check: 'seo.product.merchant_fields_missing', path: '/buoy', result: 'quiet', why: 'Nothing is missing: the image is an ImageObject, the brand a text, the identifier a number, and each offer has a price and an availability.' },
  ],
};
