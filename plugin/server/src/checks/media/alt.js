/** @import { CheckDef, ImageRecord } from '../../types.js' */

import { clip } from '../../util/strings.js';
import { parseUrl } from '../../util/url.js';
import { DOCS, MAX_EXAMPLES, MEDIA, counted, imageName, isExposed, mediaPages, pageResults } from './helpers.js';

/** File extensions of images, at the end of an `alt` that is a file name. */
const IMAGE_EXTENSION = /\.(?:jpe?g|png|gif|webp|avif|svg|bmp|tiff?|heic|ico)$/;
/** Words that stand in for a description (WCAG F30 and the same kind), alone or followed by a number. */
const PLACEHOLDERS = new Set(['image', 'picture', 'photo', 'img', 'graphic', 'spacer', 'placeholder', 'untitled', 'alt text']);

/**
 * The text before a trailing number and the separators in front of it ("picture 1" → "picture").
 * @param {string} text  Lower-cased and trimmed.
 */
function withoutTrailingNumber(text) {
  let end = text.length;
  while (end > 0 && text[end - 1] >= '0' && text[end - 1] <= '9') end -= 1;
  if (end === text.length) return text;
  while (end > 0 && ' _-#'.includes(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

/**
 * What is added to a file's name when a copy of the image is made: a size, `-scaled`, `-rotated` or the time of an edit
 * (WordPress), `_800x` (Shopify), a density (`@2x`), a hash after a dot (webpack, Next.js). Three at most: without a
 * limit the time would grow with the square of a name made of them.
 */
const COPY_SUFFIX = /(?:[-_](?:\d+x\d*|x\d+|scaled|rotated|e\d{13})|@\dx|\.[0-9a-f]{8,}){1,3}$/;

/**
 * The last part of an address, decoded and without its extension; empty when it cannot be decoded.
 * @param {string} address
 */
function nameIn(address) {
  try {
    const [path] = address.split(/[?#]/, 1);
    const last = decodeURIComponent(path.slice(path.lastIndexOf('/') + 1));
    return last.replace(/(?<=.)\.[^.]*$/, '');
  } catch {
    return '';
  }
}

/**
 * The names an image's file goes by: the one in its address and the one in an address that an image service gets as a
 * parameter (`/_next/image?url=%2Fimg%2Fpier.jpg`), each also without what was added to it for a copy.
 * @param {string} address
 */
function fileNames(address) {
  const parameters = [...(parseUrl(address)?.searchParams.values() ?? [])];
  const images = parameters.filter((value) => IMAGE_EXTENSION.test(value.split(/[?#]/, 1)[0].toLowerCase()));
  return [address, ...images].map(nameIn).flatMap((path) => {
    // The last part can be a whole path or address, encoded (Firebase Storage, Cloudinary).
    const name = path.slice(path.lastIndexOf('/') + 1);
    return [name, name.replace(COPY_SUFFIX, '')];
  });
}

/** Letters and digits only, without accents: content systems write "Fête (1)" as Fete-1. @param {string} text */
const lettersOf = (text) => text.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Whether an `alt` that ends in an image extension is the name of a file. With a space in it, it can be a description
 * ("Folder with the new logo.svg"). It is a file name when a backslash makes it a path, or when the rest is a placeholder
 * ("Image 1.jpg") or part of the name of the image's own file, to which a system may have added a number or an id. A
 * space right before the extension names a format ("Button that saves as .png"), even on a file named after that sentence.
 * @param {string} name  The `alt` in small letters, without the extension.
 * @param {string} address
 */
function isFileName(name, address) {
  if (!name.includes(' ') || name.includes('\\') || PLACEHOLDERS.has(withoutTrailingNumber(name))) return true;
  const letters = lettersOf(name);
  return !name.endsWith(' ') && fileNames(address).some((own) => lettersOf(own).includes(letters));
}

/**
 * Whether an `alt` is the name of the image's file, as written, and looks machine-made. "Coca-Cola" on coca-cola.svg is
 * a brand name, "DSC_0423" on DSC_0423.jpg is the file name. A name that only a copy, a parameter or an encoded path
 * gives needs an underscore: "pot-au-feu" on pot-au-feu-600x400.jpg is a dish.
 * @param {string} written
 * @param {string} address
 */
function isOwnFileName(written, address) {
  if (written.includes(' ') || !/[\d_-]/.test(written)) return false;
  return written === nameIn(address) || (written.includes('_') && fileNames(address).includes(written));
}

/**
 * Why an `alt` is not a description, or null when it may be one.
 * @param {ImageRecord} image  An image whose `alt`, trimmed, is not empty.
 * @returns {string|null}
 */
export function placeholderReason(image) {
  const written = /** @type {string} */ (image.alt).trim().replace(/\s+/g, ' ');
  const alt = written.toLowerCase();
  const address = image.url ?? image.src;
  if (IMAGE_EXTENSION.test(alt) && isFileName(alt.replace(IMAGE_EXTENSION, ''), address)) return 'a file name';
  if (/^\d+$/.test(alt)) return 'a number';
  if (PLACEHOLDERS.has(withoutTrailingNumber(alt))) return 'a placeholder';
  return isOwnFileName(written, address) ? 'the file name' : null;
}

/**
 * An image with no text alternative at all: no alt attribute, no other name, no figure caption.
 * @param {ImageRecord} image  An exposed image.
 */
export function lacksAlt(image) {
  return image.alt === null && image.named !== true && image.figure_caption !== true;
}

/**
 * An exposed image with alt text that is not empty: a unit of the placeholder check.
 * @param {ImageRecord} image
 */
export function hasWrittenAlt(image) {
  return isExposed(image) && image.alt !== null && image.alt.trim() !== '';
}

/** @type {CheckDef} */
const altMissing = {
  ...MEDIA,
  id: 'media.image.alt_missing',
  title: 'Image without alt text',
  description:
    'Looks for images that have no alt attribute and no other text alternative (aria-label, aria-labelledby or title). Screen readers then read the file name or nothing, and Google, which calls alt text the most important metadata of an image, has no words for it. An empty alt (alt="") marks a decorative image on purpose and passes; so do images hidden from assistive technology and tracking pixels.',
  severity: 'medium',
  weight: 3,
  impact: 2,
  effort: 1,
  confidence: 'confirmed',
  scope: 'page',
  requires: [],
  doc_ref: DOCS.F65,
  recommendation:
    'Add an alt attribute to each listed image: a short description of what the image shows or does (for a linked image, where the link goes), or alt="" when the image is only decoration. Fix it in the template when the same image appears on many pages.',
  run(ctx) {
    return pageResults(
      mediaPages(ctx),
      (page) => page.images.filter(isExposed),
      lacksAlt,
      (failing, units) => ({
        line: failing[0].line,
        evidence: {
          observed: { without_alt: failing.length, images: units.length, examples: [...new Set(failing.map(imageName))].slice(0, MAX_EXAMPLES) },
          expected: 'An alt attribute on every image: a description, or alt="" for decoration',
          detail: `${failing.length} of ${counted(units.length, 'image', 'images')} on the page ${failing.length === 1 ? 'has' : 'have'} no alt attribute and no other text alternative. The first is ${imageName(failing[0])}${failing[0].line === null ? '' : ` (line ${failing[0].line})`}.`,
        },
      }),
      'img:not([alt])',
    );
  },
};

/** @type {CheckDef} */
const altPlaceholder = {
  ...MEDIA,
  id: 'media.image.alt_placeholder',
  title: 'Image alt text is a file name or a placeholder',
  description:
    'Looks for alt text that does not describe anything: a file name ("chart.jpg", "IMG_0423"), a number, or a placeholder word such as "image", "picture" or "spacer". WCAG lists these as text that is not an alternative, and the HTML standard asks tools not to use the file name.',
  severity: 'low',
  weight: 2,
  impact: 2,
  effort: 1,
  confidence: 'confirmed',
  scope: 'page',
  requires: [],
  doc_ref: DOCS.F30,
  last_verified: '2026-12-25',
  recommendation:
    'Replace the alt text with a short description of what the image shows, or with alt="" when the image is only decoration. Check the setting of your CMS or image component that fills alt text from the file name.',
  run(ctx) {
    return pageResults(
      mediaPages(ctx),
      (page) => page.images.filter(hasWrittenAlt),
      (image) => placeholderReason(image) !== null,
      (failing, units) => ({
        line: failing[0].line,
        evidence: {
          observed: {
            placeholder_alts: failing.length,
            images_with_alt: units.length,
            examples: failing.slice(0, MAX_EXAMPLES).map((image) => ({ src: imageName(image), alt: clip(/** @type {string} */ (image.alt).trim()) })),
          },
          expected: 'Alt text that describes the image',
          detail: `${counted(failing.length, 'image has', 'images have')} alt text that is ${placeholderReason(failing[0])}: "${clip(/** @type {string} */ (failing[0].alt).trim())}" on ${imageName(failing[0])}.`,
        },
      }),
      'img[alt]',
    );
  },
};

/** Checks of text alternatives. */
export const altChecks = [altMissing, altPlaceholder];
