# Playbooks by goal

Read this when the user's goals (the profile's `goals`) include one of the goals below, after `${CLAUDE_PLUGIN_ROOT}/references/guidance.md`. A playbook is an order of work for that goal: what to audit, which findings to look at first, what data helps, and what Seekwide does not measure for it. It changes no check, finding or score, and the rules of guidance.md still apply.

Every playbook has two kinds of advice, and you keep them apart in what you write:

- **Measured**: a check, an import or a comparison of audits says it. Name the finding or the figure.
- **Not measured**: good practice that no check covers. Say it is a suggestion that Seekwide did not check, and never present it as a finding or let it change what you say about a score.

Follow a playbook only after the user chose the goal, and offer it, do not impose it: "For a move to a new address there is a set order of checks before and after; shall we follow it?"

## Moving to a new address or a redesign (`migration`)

**When**: the site will move to another domain, change its addresses, or get a new design or platform.

**Order of work**:

1. **Before the change**: audit the current site with a page budget large enough for the whole site (`/seekwide:all --pages N`), so the audit lists every page it can reach. This run is the record of what existed. Say that it must run before the old site is switched off; Seekwide cannot audit a site that is gone.
2. **Plan the redirects**: from the pages of that audit (`findings_query` and `page_get` show them), the user maps each old address to its new one. Writing the redirects is done in their platform or server; Seekwide does not write them.
3. **After the change**: audit the new site with the same modules and budget, then call `runs_compare` with `pages: true` and `base_run_id` set to the run before the change. It sorts the old pages into kept at the same path, redirected (and to where), failing (with the status), not reached by the new crawl, and new pages. Present the failing ones first, then the ones not reached: those were not requested, so they may redirect or fail; ask the user to open a few, or to check them in their redirect list.
4. **Render the report** with `compare_to` set to the run before the change and `progress: true`.

**Checks that matter**: `seo.redirect.chain`, `seo.redirect.broken`, `links.internal.redirect`, `links.internal.broken`, `seo.canonical.cross_host`, `seo.canonical.target_not_ok`, `seo.sitemap.url_not_ok`, `seo.sitemap.url_canonicalized`, `seo.hreflang.target_not_ok`, `seo.indexing.homepage_noindex`, `seo.robots.disallow_all`.

**Not measured, suggestions only**: whether the old domain's addresses redirect (no request goes to the old domain once the crawl is of the new one, and `runs_compare` compares by path), Search Console's change of address tool, keeping the old domain registered, updating links on profiles and listings, and what happens to rankings or traffic. Never predict either.

## Customers nearby (`local_customers`)

**When**: the business serves people in a place: a shop, a practice, a restaurant, a service area.

**Order of work**:

1. Audit with the `seo`, `links`, `cro` and `smo` modules (the focused plan of `/seekwide:start`).
2. Look first at the LocalBusiness markup findings, then the contact paths, then link previews for messaging apps (people share local businesses by message).
3. With Search Console data, rank the pages with findings by impressions (`references/imports.md`).

**Checks that matter**: `seo.local.required_missing`, `seo.local.recommended_missing`, `seo.local.inconsistent`, `seo.local.telephone_no_country_code`, `seo.local.geo_imprecise`, `cro.contact.link_invalid`, `smo.og.required_missing`, `smo.og.image_missing`, `seo.mobile.viewport_missing`, `cro.lab.target_size`.

**Not measured, suggestions only**: the Google Business Profile and its categories, hours and photos; reviews on Google or other sites; listings in directories and whether the name, address and phone match them; rankings in the map results. Seekwide reads none of these.

## Sales and enquiries from an online store (`sales_leads`)

**When**: the site sells online or collects enquiries, and the user wants more of them.

**Order of work**:

1. Audit with the `seo`, `links`, `media`, `cro` and `sxo` modules.
2. Look first at what blocks indexing of product and category pages, then the product markup (a Product without a name or offer, offers without a price or currency), then duplicate titles and descriptions (stores repeat them across variants and filters), then near-duplicate pages from templates, then forms and tap targets on the paths that sell, then image weight and alt text.
3. With Search Console data, rank these by impressions, and use the position report to find pages with a low click rate for their position.

**Checks that matter**: `seo.indexing.noindex_in_sitemap`, `seo.product.required_missing`, `seo.product.price_missing`, `seo.product.currency_missing`, `seo.product.merchant_fields_missing`, `seo.title.duplicate`, `seo.meta_description.duplicate`, `seo.content.template_near_duplicate`, `seo.canonical.missing`, `seo.canonical.target_not_ok`, `sxo.title.no_heading_overlap`, `cro.form.autocomplete_missing`, `cro.form.input_type_generic`, `cro.form.action_insecure`, `cro.lab.target_size`, `media.image.alt_missing`, `media.image.large_file`.

**Not measured, suggestions only**: whether the product markup matches the price and stock the page shows, shipping and return policies, Merchant Center and shopping listings, checkout steps, and conversion rates. Never promise sales.

## Readiness for AI search and assistants (`ai_readiness`)

**When**: the user wants the site to be usable by AI search and assistants.

**Order of work**:

1. Audit with the `ai` and `seo` modules. The ai module gives a count, not a score ("4 of 6 AI readiness checks passed"); say it that way.
2. Look first at what keeps AI search crawlers out (robots.txt, firewall signs), then whether pages may be quoted, then the Organization markup, then content that only scripts produce.
3. Ask for the AI policy the site wants (the ai skill asks), so a blocked crawler that the user chose to block is not presented as a problem.
4. With data, add what AI search measured: Search Console's AI report, Bing's AI performance, and the server logs for AI crawlers (`references/imports.md`).

**Checks that matter**: `ai.access.search_bot_blocked`, `ai.access.search_bot_partial`, `ai.access.user_fetcher_blocked`, `ai.policy.not_applied`, `ai.snippet.nosnippet`, `ai.snippet.max_snippet_set`, `ai.entity.missing`, `ai.entity.inconsistent`, `ai.content.script_only`, `seo.structured_data.invalid_json`.

**Not measured, suggestions only**: whether AI answers mention or cite the site (audits do not ask AI services; `/seekwide:visibility` samples OpenAI's API answers on request, and its figures describe that sample only), how a CDN or firewall treats the real crawlers, and what `/llms.txt` does for any service (it is read as information only). Never promise inclusion in AI answers.
