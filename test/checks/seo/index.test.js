import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checks } from '../../../plugin/server/src/checks/seo/index.js';
import { prepareChecks } from '../../../plugin/server/src/checks/validate.js';

test('every SEO definition passes prepareChecks', () => {
  const prepared = prepareChecks(checks);
  assert.equal(prepared.length, checks.length);
});

test('the SEO module ships exactly the checks in CHECKS-SPEC.md', () => {
  assert.deepEqual(checks.map((check) => check.id).sort(), [
    'seo.article.author_missing',
    'seo.article.author_unlinked',
    'seo.article.date_missing',
    'seo.canonical.cross_host',
    'seo.canonical.invalid',
    'seo.canonical.missing',
    'seo.canonical.multiple',
    'seo.canonical.outside_head',
    'seo.canonical.relative',
    'seo.canonical.streamed_in_body',
    'seo.canonical.target_not_ok',
    'seo.content.duplicate_body',
    'seo.content.template_near_duplicate',
    'seo.content.thin',
    'seo.cwv.field_cls',
    'seo.cwv.field_inp',
    'seo.cwv.field_lcp',
    'seo.cwv.lab_cls',
    'seo.cwv.lab_lcp',
    'seo.cwv.lab_tbt',
    'seo.h1.missing',
    'seo.h1.multiple',
    'seo.headings.skipped_level',
    'seo.hreflang.invalid_code',
    'seo.hreflang.no_return',
    'seo.hreflang.not_absolute',
    'seo.hreflang.outside_head',
    'seo.hreflang.self_missing',
    'seo.hreflang.target_not_ok',
    'seo.hreflang.x_default_missing',
    'seo.html.lang_missing',
    'seo.http.fetch_failed',
    'seo.http.server_error',
    'seo.https.mixed_content',
    'seo.https.not_enforced',
    'seo.https.site_not_https',
    'seo.indexing.homepage_noindex',
    'seo.indexing.noindex_in_sitemap',
    'seo.keywords.researched_without_page',
    'seo.keywords.search_without_page',
    'seo.keywords.shared_query',
    'seo.keywords.target_not_in_description',
    'seo.keywords.target_not_in_h1',
    'seo.keywords.target_not_in_title',
    'seo.keywords.unlinked_mention',
    'seo.local.geo_imprecise',
    'seo.local.inconsistent',
    'seo.local.price_range_long',
    'seo.local.recommended_missing',
    'seo.local.required_missing',
    'seo.local.telephone_no_country_code',
    'seo.meta_description.duplicate',
    'seo.meta_description.missing',
    'seo.meta_description.multiple',
    'seo.meta_description.too_long',
    'seo.mobile.viewport_missing',
    'seo.product.currency_missing',
    'seo.product.merchant_fields_missing',
    'seo.product.price_format',
    'seo.product.price_missing',
    'seo.product.rating_incomplete',
    'seo.product.required_missing',
    'seo.redirect.broken',
    'seo.redirect.chain',
    'seo.robots.disallow_all',
    'seo.robots.unreachable',
    'seo.sitemap.file_error',
    'seo.sitemap.missing',
    'seo.sitemap.url_canonicalized',
    'seo.sitemap.url_not_ok',
    'seo.social.og_incomplete',
    'seo.structured_data.invalid_json',
    'seo.title.duplicate',
    'seo.title.missing',
    'seo.title.multiple',
    'seo.title.too_long',
    'seo.title.too_short',
  ]);
});

test('severity, weight, confidence, scope and requirements match the spec', () => {
  /** @type {Record<string, [string, number, string, string, string[]]>} */
  const spec = {
    'seo.robots.unreachable': ['high', 4, 'confirmed', 'site', []],
    'seo.robots.disallow_all': ['critical', 5, 'confirmed', 'site', []],
    'seo.sitemap.missing': ['low', 1, 'confirmed', 'site', []],
    'seo.sitemap.file_error': ['medium', 3, 'confirmed', 'site', []],
    'seo.indexing.homepage_noindex': ['critical', 5, 'confirmed', 'site', []],
    'seo.https.site_not_https': ['high', 4, 'confirmed', 'site', ['live_site']],
    'seo.https.not_enforced': ['high', 4, 'confirmed', 'site', ['live_site']],
    'seo.http.server_error': ['high', 4, 'confirmed', 'page', []],
    'seo.http.fetch_failed': ['medium', 3, 'likely', 'page', []],
    'seo.redirect.chain': ['medium', 2, 'confirmed', 'page', []],
    'seo.redirect.broken': ['high', 4, 'confirmed', 'page', []],
    'seo.title.missing': ['high', 4, 'confirmed', 'page', []],
    'seo.title.multiple': ['medium', 2, 'confirmed', 'page', []],
    'seo.title.duplicate': ['medium', 3, 'confirmed', 'page', []],
    'seo.title.too_long': ['info', 0, 'likely', 'page', []],
    'seo.title.too_short': ['info', 0, 'likely', 'page', []],
    'seo.meta_description.missing': ['low', 2, 'confirmed', 'page', []],
    'seo.meta_description.multiple': ['low', 1, 'confirmed', 'page', []],
    'seo.meta_description.duplicate': ['low', 1, 'confirmed', 'page', []],
    'seo.meta_description.too_long': ['info', 0, 'likely', 'page', []],
    'seo.h1.missing': ['medium', 2, 'confirmed', 'page', []],
    'seo.h1.multiple': ['info', 0, 'likely', 'page', []],
    'seo.headings.skipped_level': ['info', 0, 'likely', 'page', []],
    'seo.canonical.missing': ['low', 1, 'confirmed', 'page', []],
    'seo.canonical.multiple': ['high', 4, 'confirmed', 'page', []],
    'seo.canonical.outside_head': ['medium', 2, 'confirmed', 'page', []],
    'seo.canonical.streamed_in_body': ['medium', 2, 'likely', 'page', []],
    'seo.canonical.invalid': ['medium', 3, 'confirmed', 'page', []],
    'seo.canonical.relative': ['low', 1, 'confirmed', 'page', []],
    'seo.canonical.target_not_ok': ['high', 4, 'confirmed', 'page', []],
    'seo.canonical.cross_host': ['medium', 2, 'likely', 'page', []],
    'seo.hreflang.invalid_code': ['medium', 2, 'confirmed', 'page', []],
    'seo.hreflang.not_absolute': ['medium', 2, 'confirmed', 'page', []],
    'seo.hreflang.outside_head': ['medium', 2, 'confirmed', 'page', []],
    'seo.hreflang.self_missing': ['medium', 2, 'confirmed', 'page', []],
    'seo.hreflang.no_return': ['medium', 3, 'confirmed', 'page', []],
    'seo.hreflang.target_not_ok': ['info', 0, 'likely', 'page', []],
    'seo.hreflang.x_default_missing': ['info', 0, 'confirmed', 'site', []],
    'seo.local.required_missing': ['medium', 2, 'confirmed', 'page', ['entity_pages', 'local_pages']],
    'seo.local.recommended_missing': ['info', 0, 'confirmed', 'page', ['entity_pages', 'local_pages']],
    'seo.local.geo_imprecise': ['low', 1, 'confirmed', 'page', ['entity_pages', 'local_pages']],
    'seo.local.telephone_no_country_code': ['info', 0, 'likely', 'page', ['entity_pages', 'local_pages']],
    'seo.local.price_range_long': ['low', 1, 'confirmed', 'page', ['entity_pages', 'local_pages']],
    'seo.local.inconsistent': ['info', 0, 'likely', 'site', ['entity_pages', 'local_pages']],
    'seo.article.author_missing': ['info', 0, 'confirmed', 'page', ['article_pages']],
    'seo.article.author_unlinked': ['info', 0, 'confirmed', 'page', ['article_pages']],
    'seo.article.date_missing': ['info', 0, 'confirmed', 'page', ['article_pages']],
    'seo.product.required_missing': ['medium', 2, 'confirmed', 'page', ['product_pages']],
    'seo.product.price_missing': ['medium', 2, 'confirmed', 'page', ['product_pages']],
    'seo.product.price_format': ['low', 1, 'confirmed', 'page', ['product_pages']],
    'seo.product.currency_missing': ['low', 1, 'confirmed', 'page', ['product_pages']],
    'seo.product.rating_incomplete': ['low', 1, 'confirmed', 'page', ['product_pages']],
    'seo.product.merchant_fields_missing': ['info', 0, 'confirmed', 'page', ['product_pages']],
    'seo.indexing.noindex_in_sitemap': ['high', 4, 'confirmed', 'page', ['sitemap']],
    'seo.sitemap.url_not_ok': ['medium', 3, 'confirmed', 'page', ['sitemap']],
    'seo.sitemap.url_canonicalized': ['medium', 2, 'confirmed', 'page', ['sitemap']],
    'seo.https.mixed_content': ['medium', 3, 'confirmed', 'page', []],
    'seo.mobile.viewport_missing': ['medium', 3, 'confirmed', 'page', []],
    'seo.html.lang_missing': ['low', 1, 'confirmed', 'page', []],
    'seo.content.duplicate_body': ['medium', 3, 'confirmed', 'page', []],
    'seo.content.thin': ['info', 0, 'likely', 'page', []],
    'seo.content.template_near_duplicate': ['info', 0, 'likely', 'site', []],
    'seo.structured_data.invalid_json': ['medium', 3, 'confirmed', 'page', []],
    'seo.social.og_incomplete': ['info', 0, 'likely', 'page', []],
    'seo.cwv.field_lcp': ['medium', 3, 'confirmed', 'page', ['field_data']],
    'seo.cwv.field_inp': ['medium', 3, 'confirmed', 'page', ['field_data']],
    'seo.cwv.field_cls': ['medium', 3, 'confirmed', 'page', ['field_data']],
    'seo.cwv.lab_lcp': ['low', 2, 'likely', 'page', ['lab_data']],
    'seo.cwv.lab_cls': ['low', 2, 'likely', 'page', ['lab_data']],
    'seo.cwv.lab_tbt': ['low', 1, 'likely', 'page', ['lab_data']],
    'seo.keywords.target_not_in_title': ['info', 0, 'likely', 'page', ['page_targets']],
    'seo.keywords.target_not_in_h1': ['info', 0, 'likely', 'page', ['page_targets']],
    'seo.keywords.target_not_in_description': ['info', 0, 'likely', 'page', ['page_targets']],
    'seo.keywords.search_without_page': ['info', 0, 'likely', 'site', ['search_queries']],
    'seo.keywords.unlinked_mention': ['info', 0, 'likely', 'page', ['page_targets']],
    'seo.keywords.shared_query': ['info', 0, 'likely', 'page', ['page_queries']],
    'seo.keywords.researched_without_page': ['info', 0, 'likely', 'site', ['keyword_research']],
  };
  for (const check of checks) {
    const [severity, weight, confidence, scope, requires] = spec[check.id];
    assert.deepEqual(
      [check.severity, check.weight, check.confidence, check.scope, check.requires],
      [severity, weight, confidence, scope, requires],
      check.id,
    );
    assert.equal(check.module, 'seo');
    const verified = /^seo\.(?:canonical\.missing|(?:title|meta_description)\.duplicate|sitemap\.(?:missing|file_error)|local\.(?:inconsistent|required_missing|geo_imprecise)|article\.author_(?:missing|unlinked)|content\.template_near_duplicate)$/.test(check.id) ? '2026-12-25'
      : /^seo\.keywords\./.test(check.id) ? '2026-12-13' : /^seo\.product\./.test(check.id) ? '2026-12-04'
      : /^seo\.(?:hreflang|local|article)\.|^seo\.content\.template_/.test(check.id) ? '2026-11-24' : '2026-11-11';
    assert.equal(check.last_verified, verified, check.id);
  }
});

test('titles, descriptions and recommendations follow the writing rules', () => {
  for (const check of checks) {
    assert.match(check.title, /^[A-Za-z<]/, check.id);
    assert.ok(!check.title.endsWith('.'), check.id);
    assert.ok(check.description.endsWith('.'), check.id);
    assert.ok(check.recommendation.endsWith('.'), check.id);
    assert.doesNotMatch(`${check.description} ${check.recommendation}`, /\b(rank|ranking|traffic|boost|guarantee)/i, check.id);
  }
});
