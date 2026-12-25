// Which addresses are pages of one paginated list, and which of the pages like a page count then (rule set 0.3.10).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { listsAsOnePage } from '../../plugin/server/src/util/pagination.js';

const SITE = 'https://example.test';
/** Those of `others` that count for the page at `path`; only an address on another host is a whole one. @param {string} path @param {string[]} others */
const counted = (path, others) => listsAsOnePage()(new URL(path, SITE).href, others.map((other) => new URL(other, SITE).href)).map((url) => url.replace(SITE, ''));

test('two addresses are pages of one list when the address calls the number that tells them apart a page', () => {
  for (const [what, a, b] of [
    ['WordPress and Ghost', '/', '/page/2/'],
    ['Jekyll', '/blog', '/blog/page2/'],
    ['Jekyll, a list on the start page', '/', '/page2/'],
    ['XenForo', '/threads/x.12/', '/threads/x.12/page-2'],
    ['TYPO3 in German', '/de/news', '/de/news/seite-2'],
    ['TYPO3 with an ending for every page', '/news', '/news/page-2.html'],
    ['the shorter ending', '/news/page/2.htm', '/news/page/3.htm'],
    ['WordPress with a translated word', '/archivio/pagina/2/', '/archivio/pagina/3/'],
    ['the same word in a parameter', '/archivio', '/archivio?pagina=2'],
    ['a Turkish shop', '/laptop?sort=new', '/laptop?sayfa=2&sort=new'],
    ['the same word in a path', '/laptop', '/laptop/sayfa/2'],
    ['the German word in a parameter', '/news?seite=2', '/news?seite=3'],
    ['WordPress without permalinks', '/?cat=3', '/?cat=3&paged=2'],
    ['TYPO3 without routes', '/news', '/news?tx_news_pi1%5BcurrentPage%5D=2&cHash=ab12'],
    ['two lists on one page of TYPO3, the second one turned', '/start?tx_news_pi1%5BcurrentPage%5D=2&tx_dates%5BcurrentPage%5D=2', '/start?tx_news_pi1%5BcurrentPage%5D=2&tx_dates%5BcurrentPage%5D=3'],
    ['Google\'s example', '/kettles?page=2', '/kettles?page=3'],
    ['Drupal, which counts from 0', '/x?page=0', '/x?page=1'],
    // Known limits of the note in CHECKS-SPEC.md: the address alone does not show that these are something else.
    ['the first page twice, or the second page of a system that counts from 0', '/x', '/x?page=1'],
    ['a page that is itself called page-2', '/', '/page-2/'],
    ['two issues with such names', '/magazine/page-1', '/magazine/page-2'],
    ['the id of an article', '/index.php?page=12', '/index.php?page=13'],
    ['the id of an article in a path', '/page/12', '/page/13'],
  ]) assert.deepEqual([counted(a, [b]), counted(b, [a])], [[], []], `${what}: ${a} and ${b}`);
});

test('two addresses both count when they are one page, are in two lists or have a number that is not called a page\'s', () => {
  for (const [what, a, b] of [
    ['one page with and without a slash', '/blog', '/blog/'],
    ['the second page with and without one', '/blog/page/2', '/blog/page/2/'],
    ['the first page with and without its number', '/blog/', '/blog/page/1'],
    ['the first page of TYPO3 with and without it', '/news', '/news/page-1'],
    ['the first page of Drupal, which counts from 0', '/x', '/x?page=0'],
    ['a bare number', '/blog/1/', '/blog/2/'],
    ['a number after a page', '/kettle', '/kettle/2'],
    ['a name that was taken', '/red-kite/', '/red-kite-2/'],
    ['a name that ends in the word', '/landing-page/', '/landing-page-2/'],
    ['pages made by hand', '/page1.html', '/page2.html'],
    ['another word joined to the number', '/seite1', '/seite2'],
    ['an underscore', '/blog/page_2', '/blog/page_3'],
    ['more after the number', '/blog/page/2/x', '/blog/page/3/x'],
    ['articles of WordPress', '/?p=12', '/?p=13'],
    ['pages of WordPress', '/?page_id=2', '/?page_id=3'],
    ['a position', '/f?start=0', '/f?start=25'],
    ['one list shown twice', '/c?per_page=24', '/c?per_page=48'],
    ['names of pages', '/index.php?page=about', '/index.php?page=team'],
    ['a value that only starts with a number', '/c?page=2', '/c?page=2a'],
    ['two lists', '/shoes?page=2', '/hats?page=3'],
    ['a list in two languages', '/de/page/2/', '/en/page/3/'],
    ['two filters', '/c?color=red&page=2', '/c?color=blue&page=3'],
    ['lists of two hosts', '/news', 'https://shop.example.test/news/page/2/'],
    ['a checksum without a page number', '/n?cHash=1', '/n?cHash=2'],
    // Known limits of the note in CHECKS-SPEC.md: lists in forms that are not read, reported as before.
    ['a parameter with a capital', '/x', '/x?Page=2'],
    ['a colon', '/x', '/x/page:2'],
    ['a parameter in brackets', '/x?page%5Bnumber%5D=1', '/x?page%5Bnumber%5D=2'],
    ['a query block of WordPress', '/x', '/x?query-1-page=2'],
    ['pages of comments', '/post', '/post/comment-page-2/'],
    ['TYPO3\'s first page with an ending', '/news.html', '/news/page-2.html'],
  ]) assert.deepEqual([counted(a, [b]), counted(b, [a])], [[b], [a]], `${what}: ${a} and ${b}`);
});

test('another list counts as one page and is named by the address of its first page', () => {
  assert.deepEqual(counted('/about', ['/j/', '/j/page/2/', '/j/page/3/']), ['/j/']);
  assert.deepEqual(counted('/about', ['/j/page/2/', '/j/page/3/']), ['/j/page/2/'], 'its first address when there is none without a number');
  assert.deepEqual(counted('/about', ['/c?page=2&sort=new', '/c?sort=new']), ['/c?sort=new'], 'wherever it stands in the order');
  assert.deepEqual(counted('/about', ['/j', '/j/', '/j/page/2/']), ['/j', '/j/'], 'two addresses of the first page are two pages');
  assert.deepEqual(counted('/j/page/2/', ['/about', '/j/', '/j/page/3/', '/k/', '/k/page/2/']), ['/about', '/k/'], 'a page of a list leaves out its own');
});
