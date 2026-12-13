---
name: setup
description: Create or update the Seekwide project profile for a site (site URL, brand names, business model, markets, competitors, target queries, apps, AI policy, goals, platform, social platforms, report branding), stored in .seekwide/profile.json in the current folder, and import a Search Console or Bing Webmaster Tools export for the reports.
when_to_use: Use when the user starts auditing a new site or client, wants reports branded with their agency's name or logo, wants to change the saved details of a project, or has a Search Console or Bing export to add to the reports.
argument-hint: "[url]"
allowed-tools: mcp__plugin_seekwide_seekwide__profile_get, mcp__plugin_seekwide_seekwide__profile_set, mcp__plugin_seekwide_seekwide__runs_list, mcp__plugin_seekwide_seekwide__findings_query, mcp__plugin_seekwide_seekwide__search_data_import
---

# Project setup

Create or update the profile of the site this folder is for. One folder holds one site: its profile, its audit runs and its reports all live in `.seekwide/` here, so an agency keeps one folder per client.

Arguments: `$ARGUMENTS` (optionally the site URL)

## Steps

1. Call `profile_get`.
   - If a profile exists, show it briefly and ask what to change.
   - If not, collect the details below.
2. Collect what the profile needs, following `${CLAUDE_PLUGIN_ROOT}/references/guidance.md` on asking: a question the user answers in their own words (the address, the brand, the searches, the markets, the competitors) goes alone in its message; only quick choices may share one. Each says whether it is optional, its default (given below) and an example, and accepts "skip" for anything optional. Ask in this order; skip what the profile or the arguments already answer.
   - **Site URL** (required). Take it from the arguments when given.
   - **Brand name** (required). Then, in its own message, other names the brand goes by (optional; by default none).
   - **Whose site it is** (optional; by default their own): the user's own or a client's (`relationship`: `own` or `client`).
   - **Goals** (optional; by default none, and findings come in the skills' own order): what they want from the site now, one or more of `organic_traffic` (more visitors from search), `sales_leads` (more sales or enquiries), `local_customers` (customers nearby), `ai_readiness` (readiness for AI search and assistants), `health_check` (find what is broken) and `migration` (a redesign or a move to a new address).
   - **Platform** (optional; by default unset, and fixes are described without menus): what the site is built with: `wordpress`, `shopify`, `wix`, `squarespace`, `webflow`, `nextjs`, `static_html` or `other`. Ask; do not guess it. When the user does not know, an audit's `platform_signs` can suggest one for them to confirm.
   - **Guidance** (optional; by default `guided`): whether the skills should guide them step by step and offer next steps (`guided`) or ask only what they cannot do without (`brief`).
   - **Apps** (optional, only when the site has a mobile app; by default none): the iOS app identifier ("Team ID.bundle ID", from Xcode's Signing & Capabilities or the Apple Developer account) and whether the app opens the site's links (universal links); the Android package name and whether the app is verified to open them (App Links). Saved as `apps: {ios: {app_ids, universal_links}, android: {packages, app_links}}`.
   - **AI policy** (optional, only when AI search is among the goals or the user asks about AI crawlers; by default unset): what the site wants AI crawlers to do. `allow_all` (AI search and training may read it), `allow_search` (AI search may, training may not) or `block_all` (neither may). Leave it unset when they do not know: the ai module then reports a block of an AI crawler as something to check. With a policy, a block that matches it is not reported and what contradicts it is. Saved as `ai_policy`.
   - **Social platforms** (optional; ask only when the user mentions social media or wants social search; by default off): the platforms besides YouTube whose search terms they want in the reports, from `tiktok`, `instagram`, `facebook`, `pinterest`, `threads`, `x`, `linkedin`, `reddit` and `snapchat`. Saved as `social_platforms`; absent or empty means off. The imports are `social_search_terms`, and for TikTok, X and Instagram also `tiktok_overview`, `x_post_analytics` and `instagram_content` (reach, not search), in imports.md.
   - **Report branding** (optional; ask when the site is a client's; by default reports carry no "Prepared by"): the name to show as "Prepared by" on reports and the absolute path of a logo file (PNG, JPEG, WebP or SVG, 200 KB or less). This is the agency's brand, not the client's.
   - **Searches you want to be found for that have no page yet** (optional; by default none): as people type them, for example "web tasarım fiyatları". Saved as `target_queries`; the next audits list the ones no crawled page covers.
   - **Main search of important pages** (optional; by default none; in its own message, right after the searches above): "Which page do you most want found on Google, and what would someone type to find it? For example: /web-tasarim-fiyatlari — web tasarım fiyatları. Up to 5, or say skip." To help them pick, offer only page addresses a tool returned (`runs_list`, then `findings_query` or `page_get` on the latest run), and say they come from the latest audit; never make one up. Put the profile's `site_url` in front of a bare path such as `/web-tasarim-fiyatlari`: the profile needs a full address. Saved as `page_targets: [{url, query}]`; the seo module's keyword checks then look at that page's title, main heading and description, as information only.
   - **Last, three optional questions, not used by the checks yet** (say so; "skip" leaves each unset, the default): what kind of business it is, a quick choice (`business_model`: software for businesses `b2b_saas`, online shop `ecommerce`, local service `local_service`, publisher `publisher`, mobile app `mobile_app`, several countries `international`, other `other`); then, alone in its message, the countries it sells in and their languages (`markets`, for example Turkey with Turkish); then, alone in its message, its main competitors' web addresses (`competitors`).
3. Call `profile_set` with the result. If it reports invalid fields, fix them with the user and call it again.
4. Tell the user what was saved and where, and what to do next: `/seekwide:start` for a guided audit, `/seekwide:basic <url>` for a quick one or `/seekwide:all` for a full one. Offer the imports from `${CLAUDE_PLUGIN_ROOT}/references/imports.md` that serve their goals.

## Search Console, Bing and other data

When the user wants search, AI, link, review, YouTube, social search or social reach figures in the reports, or says they have an export, read `${CLAUDE_PLUGIN_ROOT}/references/imports.md` and follow it: it says, for each source, where to download the file, which dates to pass and what to tell the user afterwards. It needs no account connection and sends nothing anywhere. Server access logs are imported by `/seekwide:ai`, which asks for them.

## What to tell the user about the files

- Everything is stored in `.seekwide/` inside the current folder. The plugin puts a `.gitignore` there so client data is not committed by accident.
- An imported export is kept in `.seekwide/imports/`, one file per source, and the next import from the same source replaces it. Reports use it until then. A Search Console export filtered to one page is kept apart as that page's searches and does not replace the whole-site import.
- The checks use only these things from the profile: the apps, which `/seekwide:aso` checks the site's association files against; the AI policy, which `/seekwide:ai` checks robots.txt against; and the target queries, the page targets and the brand names, which the seo module's keyword checks read (information only, never scored); all only when the profile's site URL is the audited site. The site URL is the default for `/seekwide:all` and `/seekwide:start`, and the report branding goes on reports. Whose site it is, the goals, the platform, the guidance level and the social platforms only change how the skills talk to the user: what they ask, the order in which they present findings and how they word a fix. They never change a finding or a score. The other fields are stored for modules that are not in this version yet; filling them in now is optional.
- A logo set in the profile has to be a file inside this folder.
- No account or sign-in is needed. A Google API key is optional: with one, audits also measure Core Web Vitals (real-user data always needs it, and Google currently refuses lab tests without it). It is not part of the profile. Say where the user sets it in their app, as guidance.md lists (Claude Code: `/plugin`, the Installed tab, Seekwide, "Configure options"; Claude Desktop: Settings, Extensions, Seekwide; other apps: `SEEKWIDE_GOOGLE_API_KEY`). Never ask for the key in the chat. A session that was already open when the key was saved does not get it; a new session does.
