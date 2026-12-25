import assert from 'node:assert/strict';
import { test } from 'node:test';

import { placeholderReason } from '../../../plugin/server/src/checks/media/alt.js';
import { checks } from '../../../plugin/server/src/checks/media/index.js';
import { reservesSpace } from '../../../plugin/server/src/checks/media/layout.js';
import { SITE, makePage } from '../../helpers/factories.js';
import { assertWithin, cpuMs } from '../../helpers/timing.js';
import { audit, findingsFor, mediaImage, mediaPage, statFor } from './support.js';

const MISSING = 'media.image.alt_missing';
const PLACEHOLDER = 'media.image.alt_placeholder';
const SIZE = 'media.image.dimensions_missing';
const LAZY = 'media.image.lazy_priority';

test(`${MISSING} fails a page with an image that has no alt and no other name, and passes one whose images all have one`, () => {
  const result = audit([
    mediaPage('/', { images: [mediaImage({ alt: 'Acme' }), mediaImage({ src: '/logo.svg', alt: null, line: 7 }), mediaImage({ src: '/b.jpg', alt: null })] }),
    mediaPage('/about', { images: [mediaImage({ alt: '' }), mediaImage({ alt: 'Team' })] }),
    mediaPage('/empty', { images: [] }),
  ]);
  const stat = statFor(result, MISSING);
  assert.deepEqual([stat.applicable, stat.failed], [2, 1], 'a page without images is not a unit; an empty alt is a choice');
  const [finding] = findingsFor(result, MISSING);
  assert.deepEqual([finding.url, finding.selector, finding.line], [`${SITE}/`, 'img:not([alt])', 7]);
  assert.deepEqual(finding.evidence.observed, { without_alt: 2, images: 3, examples: ['/logo.svg', '/b.jpg'] });
});

test(`${MISSING} leaves out images that are named otherwise, captioned, hidden from assistive technology, hidden or tracking pixels`, () => {
  const excused = [
    mediaImage({ alt: null, named: true }),
    mediaImage({ alt: null, figure_caption: true }),
    mediaImage({ alt: null, aria_hidden: true }),
    mediaImage({ alt: null, role: 'presentation' }),
    mediaImage({ alt: null, role: 'none' }),
    mediaImage({ alt: null, hidden: true }),
    mediaImage({ alt: null, width: '1', height: '1', pixel: true }),
    mediaImage({ alt: null, width: '0', height: '0', pixel: true }),
  ];
  const result = audit([mediaPage('/', { images: excused })]);
  assert.deepEqual([statFor(result, MISSING).applicable, statFor(result, MISSING).failed], [1, 0]);
  const unexcused = audit([mediaPage('/', { images: [mediaImage({ alt: null, role: 'img' }), mediaImage({ alt: null, chrome: true })] })]);
  assert.equal(findingsFor(unexcused, MISSING)[0].evidence.observed.without_alt, 2, 'another role, and a logo in the header, still need alt');
});

test(`${LAZY} passes a lazy copy of a main image that the page also loads eagerly`, () => {
  // A store theme repeats the product image, still marked fetchpriority="high", lazily in its zoom dialog.
  const hero = { src: '/hero.jpg', url: `${SITE}/hero.jpg`, fetchpriority: 'high' };
  const result = audit([
    mediaPage('/', { images: [mediaImage({ ...hero, line: 3 }), mediaImage({ ...hero, loading: 'lazy', line: 90 })] }),
    mediaPage('/hidden-copy', { images: [mediaImage({ ...hero, hidden: true }), mediaImage({ ...hero, loading: 'lazy', line: 7 })] }),
    mediaPage('/other-file', { images: [mediaImage({ src: '/other.jpg', url: `${SITE}/other.jpg` }), mediaImage({ ...hero, loading: 'lazy', line: 8 })] }),
  ]);
  const stat = statFor(result, LAZY);
  assert.deepEqual([stat.applicable, stat.failed], [3, 2]);
  assert.deepEqual(findingsFor(result, LAZY).map((finding) => [finding.url, finding.line]), [[`${SITE}/hidden-copy`, 7], [`${SITE}/other-file`, 8]],
    'a hidden eager copy or an eager image of another file does not load this one');
});

test('records made before the media module are not units of its checks', () => {
  const old = makePage({ images: [mediaImage({ alt: null })] });
  delete old.videos;
  const result = audit([old]);
  for (const id of [MISSING, PLACEHOLDER, SIZE, LAZY]) assert.equal(statFor(result, id).applicable, 0, id);
});

test(`${PLACEHOLDER} fails alt text that is a file name, a number or a placeholder, and passes a description`, () => {
  const result = audit([
    mediaPage('/', { images: [mediaImage({ alt: 'Sales in October' }), mediaImage({ src: '/c.jpg', alt: ' Chart.JPG ', line: 3 })] }),
    mediaPage('/fine', { images: [mediaImage({ alt: 'Team' }), mediaImage({ alt: '' })] }),
  ]);
  const stat = statFor(result, PLACEHOLDER);
  assert.deepEqual([stat.applicable, stat.failed], [2, 1]);
  const [finding] = findingsFor(result, PLACEHOLDER);
  assert.deepEqual([finding.selector, finding.line], ['img[alt]', 3]);
  assert.deepEqual(finding.evidence.observed, { placeholder_alts: 1, images_with_alt: 2, examples: [{ src: '/c.jpg', alt: 'Chart.JPG' }] });
  assert.match(finding.evidence.detail ?? '', /a file name/);
});

test('placeholder alt text follows WCAG F30 and the file name rule', () => {
  /** @param {string} alt @param {string} [src] */
  const reason = (alt, src = '/img/photo.jpg') => placeholderReason(mediaImage({ alt, src, url: `${SITE}${src}` }));
  for (const alt of ['image', 'Picture 1', 'picture-2', 'spacer', 'PHOTO', 'alt text', 'img_0001']) assert.equal(reason(alt), 'a placeholder', alt);
  for (const alt of ['0001', '2']) assert.equal(reason(alt), 'a number', alt);
  for (const alt of ['Oct.jpg', 'sales\\oct\\top3.jpg', 'banner.webp']) assert.equal(reason(alt), 'a file name', alt);
  assert.equal(reason('DSC_0423', '/uploads/DSC_0423.jpeg'), 'the file name');
  // A brand name written as a brand is not the file name, even when the file is named after it.
  assert.equal(reason('Coca-Cola', '/logos/coca-cola.svg'), null);
  assert.equal(reason('7-Eleven', '/logos/7-eleven.svg'), null);
  assert.equal(reason('3M', '/logos/3m.svg'), null);
  assert.equal(reason('coca-cola', '/logos/coca-cola.svg'), 'the file name', 'the file name copied as it is');
  assert.equal(reason('IMG_0423', '/uploads/IMG_0423.jpeg'), 'a placeholder', 'a camera name that starts with a placeholder word is caught first');
  assert.equal(reason('hero-banner-2', '/hero-banner-2.png?w=800'), 'the file name');
  assert.equal(reason('Team', '/team.jpg'), null, 'a readable file name is a fair alt');
  assert.equal(reason('Photo of the team at the 2024 summit'), null);
  assert.equal(reason('Images and words'), null);
  assert.equal(reason('hero', '/hero-banner-2.png'), null);
});

/** Why an alt is no description of the image at an address of the site or of another one, or without one (''). @param {string} alt @param {string} address */
const reasonOn = (alt, address) => placeholderReason(mediaImage({ alt, src: address, url: address === '' ? null : new URL(address, SITE).href }));

test('a file name with an underscore is found on a copy of the file, in a parameter and in an encoded path (rule set 0.3.10)', () => {
  const FETCH = 'https://res.cloudinary.com/d/image/fetch/w_300/https%3A%2F%2Fexample.com%2F';
  for (const [alt, address] of [
    ['team_photo', '/team_photo-e1612345678901-300x200.jpg'],
    ['old_mill', '/old_mill-scaled.jpg'],
    ['old_mill', '/old_mill-rotated.jpg'],
    ['blue_door', '/blue_door_800x.jpg?v=1'],
    ['blue_door', '/blue_door_x600.jpg'],
    ['old_boat', '/old_boat@2x.png'],
    ['pier_night', '/_next/static/media/pier_night.3f2a9c1b.jpg'],
    ['red_boat', '/_next/image?url=%2Fimg%2Fred_boat.jpg&w=640&q=75'],
    ['red_boat', '/.netlify/images?url=https%3A%2F%2Fcdn.test%2Fred_boat.JPG%3Fv%3D2&w=8'],
    ['red_boat', `${FETCH}red_boat.jpg`],
    // Known limit of the note in CHECKS-SPEC.md: a user's handle or a map of a game has an underscore too.
    ['jane_doe', '/_next/image?url=%2Favatars%2Fjane_doe.jpg&w=64'],
    ['de_dust2', '/de_dust2-1024x576.jpg'],
    ['XR-500', '/XR-500.jpg'], // Its own name, as written: an underscore is not needed, as before.
    ['XR-500', '/XR-500.jpg?ver=6.4.2'],
  ]) assert.equal(reasonOn(alt, address), 'the file name', `${alt} on ${address}`);

  for (const [alt, address] of [
    // Without an underscore a word, a brand or a product is written the same way.
    ['pot-au-feu', '/pot-au-feu-600x400.jpg'],
    ['arc-en-ciel', '/arc-en-ciel-1024x683.jpg'],
    ['tic-tac-toe', '/_next/image?url=%2Ftic-tac-toe.png'],
    ['state-of-the-art', '/state-of-the-art-300x200.jpg'],
    ['hero-banner-2', '/hero-banner-2-scaled.jpg'],
    ['pot-au-feu', 'https://firebasestorage.test/v0/b/x/o/img%2Fpot-au-feu.jpg?alt=media'],
    ['XR-500', `${FETCH}XR-500.jpg`],
    ['XR-500', '/XR-500-800x600.jpg'],
    ['XR-500', '/_next/image?url=%2FXR-500.jpg'],
    ['P1010234', '/P1010234-300x200.jpg'],
    ['Rolls-Royce', '/rolls-royce-300x100.svg'],
    ['Rolls-Royce', '/Rolls-Royce-300x100.png'],
    ['t-shirt', '/t-shirt-600x600.jpg'],
    ['Covid-19', '/Covid-19-300x200.jpg'],
    ['Team', '/Team.jpg'],
    ['Gate 7', '/Gate%207.jpg'],
    ['Gate 7', '/gate-7-300x200.jpg'],
    // The name of another file, and of another version of this one.
    ['DSC_0423', '/DSC_0424-1024x683.jpg'],
    ['harbour_plan', '/harbour_plan-featured.jpg'],
    ['red_boat', '/view?title=red_boat&w=640'],
    // An address that cannot be decoded gives no name.
    ['red_boat', '/red_boat%.jpg'],
  ]) assert.equal(reasonOn(alt, address), null, `${alt} on ${address}`);
});

test('an alt with a space that ends in an image extension is a file name only when the file or a placeholder has it (rule set 0.3.10)', () => {
  for (const [alt, address] of [
    ['Oct sales.jpg', '/Oct-sales.jpg'],
    // The system added a number because the name was taken, wrote it in its own way or put an id in front.
    ['Oct sales.jpg', '/Oct-sales-1.jpg'],
    ['Oct sales.jpg', '/oct_sales_0.jpg'],
    ['Oct sales.jpg', '/65a1b2c3d4e5f60718293a4b_Oct%20sales.jpg'],
    ['Hero image.png', '/hero-image-1a2b3c4d.webp'],
    ['Foto (1).JPG', '/Foto-1-300x200.jpg'],
    ['Oct sales.jpg', '/_next/image?url=%2FOct%2520sales.jpg&w=640'],
    // Without the accents, and with them as macOS writes them: a letter and a mark.
    ['Fête été.jpg', '/Fete-ete.jpg'],
    ['Fête été.jpg', `/${'Fête-été.jpg'.normalize('NFD')}`],
    ['写真 1.jpg', '/写真-1.jpg'],
    ['Export dialog.webp', '/export-dialog.webp'],
    ['Image 1.jpg', '/3f2a9c1b7d.jpg'],
    ['Alt text.png', '/3f2a9c1b7d.jpg'],
    ['Blue door 800x600.jpg', '/Blue-door-800x600.jpg'],
    // A path as Windows writes it.
    ['sales\\oct 2024\\top3.jpg', '/top3.jpg'],
    ['C:\\Users\\Jane Doe\\Pictures\\logo.jpg', '/image001.jpg'],
  ]) assert.equal(reasonOn(alt, address), 'a file name', `${alt} on ${address}`);

  for (const [alt, address] of [
    ['Upload form with the file type set to .png', '/upload-form.jpg'],
    ['Export dialog set to .webp', '/export-dialog-set-to-webp.png'],
    ['Screenshot of the folder with logo.png', '/folder.png'],
    // Known limits of the note in CHECKS-SPEC.md: names of files, but nothing says that they are.
    ['Image (1).jpg', '/3f2a9c1b7d.jpg'],
    ['Holiday 2026.png', '/3f2a9c1b7d.jpg'],
    ['Neue Büros.jpg', '/neue-bueros.jpg'],
    ['Oct sales.jpg', 'data:image/gif;base64,R0lGODlhAQABAAAAACw='], // The src of an image that a script loads later.
    ['Oct sales.jpg', ''], // An image without src.
  ]) assert.equal(reasonOn(alt, address), null, `${alt} on ${address}`);
});

test('an image whose address or alt is made to do harm costs no more than its length', () => {
  // Longer than an address may be, to make the difference plain: 14 ms, and 12 s if a copy could have any number of endings.
  const endings = `/a${'-1x1'.repeat(20_000)}z.jpg`;
  assertWithin(cpuMs(() => ['a b.jpg', 'a_b'].map((alt) => reasonOn(alt, endings))), 1_000, 'an address made of the endings of copies');
  // As long as an alt is kept: 3 ms for 1,000 images, and 42 s with an expression that reads the rest again after each hyphen.
  const hyphens = Array(1_000).fill(`${'-'.repeat(298)}A`);
  assertWithin(cpuMs(() => hyphens.map((alt) => reasonOn(alt, '/a.jpg'))), 2_000, '1,000 alts made of hyphens');
});

test('each of the two checks of alt text names the day its page was last read', () => {
  const read = Object.fromEntries(checks.map((check) => [check.id, check.last_verified]));
  assert.deepEqual([read[PLACEHOLDER], read[MISSING]], ['2026-12-25', '2026-11-12']);
});

test(`${SIZE} fails a page with an image that reserves no space, and passes one whose images have sizes or a sizing style`, () => {
  const result = audit([
    mediaPage('/', { images: [mediaImage(), mediaImage({ src: '/no-size.jpg', width: null, height: '300', line: 9 })] }),
    mediaPage('/styled', { images: [mediaImage({ width: null, height: null, style_sized: true }), mediaImage({ width: '100px', height: '50' })] }),
  ]);
  const stat = statFor(result, SIZE);
  assert.deepEqual([stat.applicable, stat.failed], [2, 1]);
  const [finding] = findingsFor(result, SIZE);
  assert.deepEqual([finding.url, finding.selector, finding.line, finding.confidence, finding.severity], [`${SITE}/`, 'img:not([width][height])', 9, 'likely', 'info']);
  assert.deepEqual(finding.evidence.observed, { without_size: 1, images: 2, examples: ['/no-size.jpg'] });
});

test(`${SIZE} counts aria-hidden images, which still take space, and leaves out hidden images and pixels`, () => {
  const result = audit([mediaPage('/', { images: [mediaImage({ width: null, aria_hidden: true }), mediaImage({ width: null, hidden: true }), mediaImage({ width: '1', height: '1', pixel: true })] })]);
  assert.deepEqual(findingsFor(result, SIZE)[0].evidence.observed, { without_size: 1, images: 1, examples: ['/img/photo.jpg'] });
  const repeated = audit([mediaPage('/', { images: [mediaImage({ src: '/py.svg', width: null }), mediaImage({ src: '/py.svg', width: null })] })]);
  assert.deepEqual(findingsFor(repeated, SIZE)[0].evidence.observed, { without_size: 2, images: 2, examples: ['/py.svg'] }, 'an image shown twice is one example');
  assert.equal(reservesSpace(mediaImage({ width: 'auto', height: '10' })), false);
  assert.equal(reservesSpace(mediaImage({ width: ' 10', height: '10.5' })), true);
  assert.equal(reservesSpace(mediaImage({ width: null, height: null, class_sized: true })), true);
});

test(`${SIZE} looks only at images in the page's content, not in its navigation, header, footer or sidebar`, () => {
  const result = audit([
    mediaPage('/', { images: [mediaImage({ src: '/logo.svg', width: null, chrome: true }), mediaImage({ src: '/photo.jpg', width: null })] }),
    mediaPage('/chrome-only', { images: [mediaImage({ src: '/logo.svg', width: null, chrome: true })] }),
  ]);
  const stat = statFor(result, SIZE);
  assert.deepEqual([stat.applicable, stat.failed], [1, 1], 'a page whose only images are in its frame is not a unit');
  assert.deepEqual(findingsFor(result, SIZE)[0].evidence.observed, { without_size: 1, images: 1, examples: ['/photo.jpg'] });
});

test(`${LAZY} fails an image marked as the page's main image that is also lazy-loaded`, () => {
  const result = audit([
    mediaPage('/', { images: [mediaImage({ src: '/hero.jpg', fetchpriority: 'high', loading: ' LAZY ', line: 4 }), mediaImage({ loading: 'lazy' })] }),
    mediaPage('/preloaded', { images: [mediaImage({ preloaded: true, loading: 'lazy' })] }),
    mediaPage('/eager', { images: [mediaImage({ fetchpriority: 'high', loading: 'eager' }), mediaImage({ loading: 'lazy' })] }),
    mediaPage('/plain', { images: [mediaImage({ loading: 'lazy' })] }),
  ]);
  const stat = statFor(result, LAZY);
  assert.deepEqual([stat.applicable, stat.failed], [3, 2], 'a page that marks no image as its main one is not a unit');
  const [home, preloaded] = findingsFor(result, LAZY);
  assert.deepEqual([home.url, home.selector, home.line], [`${SITE}/`, 'img[loading=lazy]', 4]);
  assert.deepEqual(home.evidence.observed, { lazy_main_images: 1, examples: [{ src: '/hero.jpg', fetchpriority: 'high', preloaded: false }] });
  assert.match(preloaded.evidence.detail ?? '', /preloading/);
});
