import { page } from '../page.js';

const XML = { 'content-type': 'application/xml; charset=utf-8' };

export default {
  id: 'sitemap-files',
  about: 'Every kind of sitemap in one robots.txt: an index, a list with images, CDATA and a comment, an RSS feed, a file with a bare ampersand, a text file with a heading.',
  source: [
    'docs/CHECKS-SPEC.md: seo.sitemap.file_error, seo.sitemap.url_not_ok, seo.indexing.noindex_in_sitemap',
    'https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap (tag values must be entity escaped; "Google accepts RSS 2.0 and Atom 1.0 feeds."; "Don\'t put anything other than URLs in the sitemap file")',
    'https://developers.google.com/search/docs/crawling-indexing/sitemaps/image-sitemaps',
    'https://www.w3.org/TR/xml/#sec-cdata-sect',
  ],
  routes: {
    '/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: `User-agent: *
Disallow: /office/

sitemap: {origin}/sitemap_index.xml
Sitemap: {origin}/feed.xml
Sitemap: {origin}/shop-sitemap.xml
Sitemap: {origin}/pages.txt
`,
    },
    '/sitemap_index.xml': {
      headers: XML,
      body: `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="{origin}/sitemap.xsl"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
	<sitemap>
		<loc>{origin}/page-sitemap.xml</loc>
		<lastmod>2026-12-01T08:15:00+00:00</lastmod>
	</sitemap>
	<sitemap>
		<loc>{origin}/event-sitemap.xml</loc>
	</sitemap>
</sitemapindex>
<!-- written by the site software -->`,
    },
    '/page-sitemap.xml': {
      headers: XML,
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
	<url>
		<loc>{origin}/</loc>
		<image:image>
			<image:loc>{origin}/photos/pier.jpg</image:loc>
		</image:image>
	</url>
	<url>
		<loc><![CDATA[{origin}/draft]]></loc>
	</url>
	<url>
		<loc>
			{origin}/moved
		</loc>
	</url>
	<!-- <url><loc>{origin}/retired</loc></url> -->
</urlset>`,
    },
    '/feed.xml': {
      headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>News from the pier</title>
<link>{origin}/</link>
<atom:link href="{origin}/feed.xml" rel="self" type="application/rss+xml" />
<description>What happens on the pier</description>
<item>
<title>Fog bell repaired</title>
<link>{origin}/news/fog-bell</link>
<guid isPermaLink="true">{origin}/news/fog-bell</guid>
<pubDate>Tue, 01 Dec 2026 08:00:00 +0000</pubDate>
<description>The bell rings again.</description>
</item>
</channel>
</rss>`,
    },
    '/shop-sitemap.xml': {
      headers: XML,
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>{origin}/shop?type=map&size=large</loc></url>
</urlset>`,
    },
    '/pages.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: 'All pages of our site:\n{origin}/\n{origin}/news/fog-bell\n',
    },
    '/': page({
      title: 'The pier of Brackwater',
      path: '/',
      body: '<ul><li><a href="/news/fog-bell">News</a></li><li><a href="/draft">Plans</a></li><li><a href="/moved">Boat house</a></li><li><a href="/retired">Old cinema</a></li><li><a href="/shop?type=map&amp;size=large">Maps</a></li></ul>',
    }),
    '/news/fog-bell': page({ title: 'Fog bell repaired', path: '/news/fog-bell' }),
    '/draft': page({ title: 'Plans for a longer pier', path: '/draft', head: '<meta name="robots" content="noindex">' }),
    '/moved': { status: 301, headers: { location: '/boat-house' }, body: '' },
    '/boat-house': page({ title: 'The boat house on the pier', path: '/boat-house' }),
    '/retired': page({ status: 410, title: 'The cinema has closed', path: '/retired' }),
    '/shop': page({ title: 'Large maps of the coast', path: '/shop', canonical: '{origin}/shop?type=map&amp;size=large' }),
    '/shop?type=map&size=large': page({ title: 'Large maps of the coast', path: '/shop', canonical: '{origin}/shop?type=map&amp;size=large' }),
  },
  expect: [
    { check: 'seo.sitemap.file_error', path: '/feed.xml', page: false, result: 'quiet', why: 'Google accepts an RSS 2.0 feed as a sitemap, so a valid feed is no broken file.' },
    { check: 'seo.sitemap.file_error', path: '/shop-sitemap.xml', page: false, result: 'fail', why: 'The & in the address is not escaped as &amp;, so the file is not well-formed XML.' },
    { check: 'seo.sitemap.file_error', path: '/pages.txt', page: false, result: 'fail', why: 'The first line of the text sitemap is a heading, and nothing but URLs may stand in the file.' },
    { check: 'seo.sitemap.file_error', path: '/event-sitemap.xml', page: false, result: 'fail', why: 'The sitemap index names this file, and it answers 404.' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/draft', result: 'fail', why: 'The sitemap lists the page in a CDATA section, which is plain text to an XML reader, and the page is noindex.' },
    { check: 'seo.sitemap.url_not_ok', path: '/moved', result: 'fail', why: 'The sitemap lists this address, with line breaks around it, and it answers 301.' },
    { check: 'seo.sitemap.url_not_ok', path: '/retired', result: 'quiet', why: 'The page answers 410, but its entry is inside an XML comment, so no sitemap lists it.' },
    { check: 'seo.sitemap.url_not_ok', path: '/photos/pier.jpg', page: false, result: 'quiet', why: 'image:loc names a picture on a listed page, not a page of the sitemap.' },
  ],
};
