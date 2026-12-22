# Seekwide

by [Ömer Batuhan Tandoğan](https://omerbatutandogan.com/)

[![CI](https://github.com/omerbatutandogan/seekwide/actions/workflows/ci.yml/badge.svg)](https://github.com/omerbatutandogan/seekwide/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/seekwide.svg)](https://www.npmjs.com/package/seekwide) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Site audits you can re-run and trust, in Claude Code, Claude Desktop, VS Code, Gemini CLI, Cursor, OpenAI Codex and other MCP clients: scripted SEO, Core Web Vitals, links, signs of a hacked site, images and video, social sharing previews, app links, AI access and readiness, forms and contact paths and the search experience, with evidence for every finding, repeatable scores, a client-ready report and, in Claude Code, fixes verified by a second audit.

**Works in:** [Claude Code](#in-claude-code) (plugin) · [Claude Desktop](#in-claude-desktop) (extension) · [VS Code](#in-vs-code-gemini-cli-cursor-and-openai-codex), [Gemini CLI](#in-vs-code-gemini-cli-cursor-and-openai-codex), [Cursor](#in-vs-code-gemini-cli-cursor-and-openai-codex) and [OpenAI Codex](#in-vs-code-gemini-cli-cursor-and-openai-codex) (npm package `seekwide`). Cursor and Codex follow their own documentation and have not been tried yet; see [which clients were tried](docs/OTHER-CLIENTS.md#status).

> **Status: 0.25.0.** Nine modules work today, `seo`, `links`, `security`, `media`, `smo` (social sharing), `aso` (the site's side of its apps), `ai` (AI access and readiness), `cro` (forms and contact paths) and `sxo` (search experience), plus fixes for metadata, internal links and image markup (including alt text) in a project in its own folder, imports of server access logs and of the AI reports of Search Console and Bing, checks of Organization markup and of button names for agents, and checks of hreflang and LocalBusiness markup, and of near-duplicate template pages and article authors and dates, a click-through rate view by position, imports of Search Console's Links report, Play Console reviews and YouTube Studio's search data, an opt-in table of search terms from other social platforms, imports of reach from TikTok, X and Instagram, a saved work plan with step-by-step fixes on a live site, a progress table across audits and playbooks by goal, checks of Product and Offer markup in JSON-LD, microdata and RDFa, information on what an AI crawler's own robots.txt group leaves out of the general rules, checks of WordPress core, plugin and theme versions against Wordfence's free vulnerability feed, text sitemaps, the searches of Search Console exports with checks of whether pages use their words, keyword research from Bing Webmaster Tools and Google Trends exports, suggestions of what to write next and of internal links, with the sentence where each page mentions the search, and setup for other MCP clients, from npm or as a Claude Desktop extension, with an audit panel in Claude Desktop and VS Code and the guided workflows as prompts in VS Code and Gemini CLI. The [roadmap](#roadmap) says what is built and what is planned and not built yet.

![The top of a Seekwide report for a fictional café site: the logo and name of the agency that prepared it, a contents column, "At a glance" with a written summary marked as not scored and four measured figures, and a tile for each of the nine modules and the security headers with its score ring or count, its coverage and its findings by severity](docs/images/report-overview.png)

*The top of the [sample report](#see-it-on-a-sample-site), branded for a made-up agency. Open the [whole report](https://raw.githack.com/omerbatutandogan/seekwide/main/docs/sample-report.html).*

## Install

Seekwide is an MCP server, shipped three ways: as a Claude Code plugin, as a Claude Desktop extension and as the npm package `seekwide` for other MCP clients. Pick yours:

| Where you use it | How to install | What you get |
|---|---|---|
| **Claude Code** | [As a plugin](#in-claude-code), from this repository | Everything: the `/seekwide:` commands, fixes in your project's files with `/seekwide:fix`, and audits of a project in its own folder |
| **Claude Desktop** | [As an extension](#in-claude-desktop), from the `.mcpb` file of a release | The audits, reports and work plan, with an audit panel in the Chat tab; you ask in your own words |
| **VS Code, Gemini CLI, Cursor, OpenAI Codex** | [From npm](#in-vs-code-gemini-cli-cursor-and-openai-codex), with `npx seekwide@0.25.0` in the client's MCP settings | The audits, reports and work plan; the workflows as `/` commands in VS Code and Gemini CLI, and an audit panel in VS Code |

Every way needs Node.js 22 or later (Claude Desktop brings its own for the extension). The checks, scores and reports are the same everywhere; only fixing files and repo mode need Claude Code. [docs/OTHER-CLIENTS.md](docs/OTHER-CLIENTS.md) says which clients have been tried and how.

### In Claude Code

You need Claude Code, and Node.js 22 or later with npm on your `PATH` (the plugin's server runs with `node`).

#### From GitHub

In Claude Code, add this repository as a plugin marketplace, then install the plugin from it:

```
/plugin marketplace add omerbatutandogan/seekwide
```

```
/plugin install seekwide@seekwide
```

The same from a terminal:

```bash
claude plugin marketplace add omerbatutandogan/seekwide
```

```bash
claude plugin install seekwide@seekwide
```

Claude Code clones the repository, copies only the plugin folder, [`plugin/`](plugin), into its own cache and installs the two dependencies there itself, from [`plugin/package-lock.json`](plugin/package-lock.json): the exact versions it pins, with npm from your `PATH` and without running any package's install scripts. Start a new Claude Code session, then audit a site:

```
/seekwide:basic https://www.your-site.com
```

The agency name, the logo, the Google API key for Core Web Vitals and the Wordfence API key for WordPress vulnerabilities are optional [settings](#settings).

Not sure where to start? `/seekwide:start` asks what you want from the site, what it is built with and which data you have, proposes a plan, and explains the findings in the order that matters for your goals, with where to make each fix in WordPress, Shopify, Wix and other systems. Its advice is labelled as suggestions; the scores come only from the scripted checks. `guidance: brief` in the profile makes every command ask only what it cannot do without.

#### From a local copy

The plugin is the `plugin/` folder of the repository. With `--plugin-dir`, Claude Code loads it in place and does not install packages into it, so install the plugin's one small dependency (`parse5`) in `plugin/` first, with the exact versions the lockfile pins:

```bash
npm ci --ignore-scripts --prefix /path/to/seekwide/plugin
```

(Or run `npm ci --ignore-scripts` from inside `plugin/`.) From a local copy, for one session:

```bash
claude --plugin-dir /path/to/seekwide/plugin
```

As an installed plugin, using your copy as its own marketplace (the marketplace is the root of the repository, and its plugin is `plugin/`). Claude Code then copies `plugin/` into its cache and installs the dependency there itself, as it does for the install from GitHub (tried with Claude Code 2.1.322 on 2026-11-13), so this way needs no `npm ci`:

```bash
claude plugin marketplace add /path/to/seekwide
```

```bash
claude plugin install seekwide@seekwide
```

### In Claude Desktop

1. Download `seekwide-<version>.mcpb` from the [latest release](https://github.com/omerbatutandogan/seekwide/releases/latest).
2. Open it. Claude Desktop shows the extension and asks you to install it. It says the extension is not signed: the project has no code-signing certificate, so download it only from this repository's releases page.
3. In Settings, Extensions, make sure Seekwide is turned on, and choose its **Project folder**: the folder that holds one site's audits, reports and plan. Use one folder per site.
4. The Google and Wordfence API keys and the report brand are optional, in the same settings.

Then ask in the Chat tab, for example "Audit https://www.your-site.com with Seekwide". Claude Desktop has no `/seekwide:` commands, so ask for what you want in words; it stops a tool call after 180 seconds, so ask for a smaller crawl of a large site. [docs/OTHER-CLIENTS.md](docs/OTHER-CLIENTS.md#claude-desktop) has the details and a setup through `claude_desktop_config.json` instead.

### In VS Code, Gemini CLI, Cursor and OpenAI Codex

Add the server to the client's MCP settings, started from the `seekwide` package on npm. In VS Code, for example, `.vscode/mcp.json` in the folder you open:

```json
{
  "servers": {
    "seekwide": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "seekwide@0.25.0"],
      "env": { "SEEKWIDE_PROJECT_DIR": "${workspaceFolder}" }
    }
  }
}
```

`SEEKWIDE_PROJECT_DIR` is the folder that holds the site's audits, reports and plan. [docs/OTHER-CLIENTS.md](docs/OTHER-CLIENTS.md) gives the settings for each client, the optional keys, Windows, and which clients have been tried: Claude Desktop, VS Code and Gemini CLI have run an audit; Cursor and Codex follow their own documentation but have not been tried yet.

## See it on a sample site

The pictures below come from audits of [`fixtures/sample-site`](fixtures/sample-site) by the plugin: a small, fictional café site with problems put in on purpose, a broken link, a page without a title, hidden spam links, images without alt text and a contact form with ordinary mistakes among them. It was served from this machine with Python's static server, which is why the addresses are `http://localhost:8000/` and why HTTPS, Core Web Vitals and security headers were not measured. It was audited as a project in its own folder with all nine modules, with `https://www.harbor-coffee.example` given as the address the site is deployed at (the home page's canonical link names it), and the report was branded for "Example Agency", a name and logo made up for the sample. Three of the report pictures come from that audit, the fourth from the audit after the fixes, and the terminal picture from a `/seekwide:basic` audit (SEO and links) of the unfixed site.

- **[The sample report](https://raw.githack.com/omerbatutandogan/seekwide/main/docs/sample-report.html)**: the HTML file the plugin wrote, unchanged. GitHub shows HTML files as source, so this link goes through raw.githack.com, a third-party service that serves files from GitHub with the right content type. The file is [`docs/sample-report.html`](docs/sample-report.html); it is self-contained, runs no scripts and opens in any browser.
- **[The report after the fixes](https://raw.githack.com/omerbatutandogan/seekwide/main/docs/sample-report-after-fix.html)** ([`docs/sample-report-after-fix.html`](docs/sample-report-after-fix.html)): the plan the plugin made for the first run listed 29 fixes, for metadata, internal links and image markup. 28 of them were written into a copy of the site by the rules `/seekwide:fix` follows (the command itself, which shows each change and waits for your yes, was not run), with the broken link pointed at the contact page, and a second audit checked them. The 29th, the alt text of the photo on the About page, was left alone: the photo answers 404, so nobody could look at it to describe it. Its report says what became of each fixed finding and what changed since the first run.

**In Claude Code.** `/seekwide:basic` crawls, scores and answers with what to fix first, naming the source file and line of each finding:

![Claude Code answering /seekwide:basic for the sample site: the SEO and links scores with their coverage, five fixes in order, each with the source file and line it comes from, and the path of the saved report](docs/images/terminal-basic.png)

*Redrawn from the results of the basic audit of the sample site: the scores, files and lines are that run's; the tool calls are shortened and the wording of a real answer varies.*

**Top fixes.** The findings that matter most come first, each with its severity, a confidence label and what to do; the first three also give an example URL and the documentation the rule is based on:

![The Top fixes section of the sample report: three cards for a broken internal link, a page without a title and spam terms on the home page, each with its severity, its confidence, what to do, an example URL and a documentation link, then a short list of seven more with their severity, confidence and what to do](docs/images/report-top-fixes.png)

**Signs of a hacked site, with evidence.** Every finding shows what was observed, what was expected and the source file, and the element and its line when one element is the place:

![The Security module in the sample report's findings, grouped by module and severity: pharmacy spam terms on the home page, a hidden frame from another site on the About page, and two links to a spam site moved off-screen, each with what to do, the page and source file, and the observed and expected values side by side, and the frame and the links with their selector and line](docs/images/report-security.png)

**Fixes verified by a second audit.** After `/seekwide:fix`, the re-audit marks each fixed finding closed, still open, replaced or not verified:

![The Fixes verified section of the second sample report: 28 fixed findings checked again and all 28 closed, listed with the page, the source file and what the re-audit found](docs/images/report-fixes-verified.png)

## What it does today

- **Crawls like a well-behaved bot.** It obeys robots.txt for every page, sitemap and redirect step it requests, identifies itself, sends about one request per second, stays on the site you named, and stops when a site challenges it.
- **Runs 172 scripted checks** (115 scored, 57 informational): robots.txt, indexing, canonicals, hreflang, sitemaps, redirects, HTTPS, titles, meta descriptions, headings, whether pages use the words people search for, duplicate and near-duplicate template pages, structured data syntax, LocalBusiness markup, article authors and dates, Product and Offer markup for product snippets and merchant listings, Core Web Vitals, broken and redirected links, links search engines cannot follow, anchor text, orphan pages, broken external links, signs of a hacked site, security headers, WordPress core, plugins and themes in versions Wordfence Intelligence lists as vulnerable, alt text, image sizes and formats, broken images, images robots.txt keeps from Google, video captions and video structured data, Open Graph tags and sharing images, the Smart App Banner and app association files, and which AI crawlers robots.txt lets in, AI crawler groups that leave out the general group's rules, the training preferences a site states, whether its pages may be quoted in AI answers, Organization markup, button names for agents, form fields and contact links, titles Google is likely to rewrite, and viewports that stop zooming. The full list is in [docs/checks.md](docs/checks.md).
- **Measures Core Web Vitals** for the pages that matter most: the start page, then one page from each of the largest groups of similar pages (three pages with `/seekwide:basic`, five with `/seekwide:seo` and `/seekwide:all`). Real-user values (LCP, INP and CLS at the 75th percentile) come from the Chrome UX Report, lab values (LCP, CLS and Total Blocking Time) from PageSpeed Insights. The report names the pages it measured and shows every value, good ones included. This needs a Google API key; see [Core Web Vitals](#core-web-vitals).
- **Scores the same data the same way, every time.** Checks are code, not model judgment, so the same data always gets the same findings, ids and scores, and two audits can be compared finding by finding. What can differ between two audits of an unchanged site is what is fetched or measured at audit time: the answers of external sites, Google's lab test, the real-user data (a 28-day window that moves every day), and whether Google answered at all. A comparison says so when a lab finding changed or a check ran in only one of the two audits.
- **Shows its evidence.** Each finding has the URL, what was observed, what was expected, a confidence label, and a link to the documentation the rule is based on.
- **Looks for signs that a site was hacked**, from outside and from the pages it crawls anyway: links and frames that the page's own markup hides from visitors, pharmaceutical, gambling and counterfeit spam on a site that is not about those, pages in a writing system the site does not use, and scripts from sites no other page uses. It also checks the security headers of the start page and, on a WordPress site with your own free Wordfence API key, whether WordPress, its plugins and its themes are in a version that Wordfence Intelligence lists as vulnerable. See [Security signals](#security-signals).
- **Checks images and videos**: alt text that is missing or is only a file name, images without the size that keeps a page from jumping as it loads, a main image that is lazy-loaded, and, for up to 50 image files per audit, broken files, JPEG and PNG where WebP or AVIF would serve, very large files, and images that robots.txt keeps from Google. For video: captions and `VideoObject` structured data. See [Images and video](#images-and-video).
- **Checks what a shared link will look like**: the Open Graph tags Facebook, WhatsApp and LinkedIn read, whether they are in the `<head>` and the head ends early enough, whether `og:url` is the clean canonical address, the pixel size and weight of up to 20 sharing images (read from their first 64 KiB), and whether robots.txt keeps Meta's preview crawler out. See [Social sharing and app links](#social-sharing-and-app-links).
- **Checks the site's side of its apps**: Apple's Smart App Banner tag, and the `apple-app-site-association` and `assetlinks.json` files that let an iOS or Android app open the site's links, against the apps you declare in the project profile. App store pages are not read.
- **Checks AI access and readiness, from what the vendors document**: which AI search crawlers (ChatGPT search, Claude, Perplexity, Bing and Copilot, Apple, DuckDuckGo) the site's robots.txt lets read it, matched with each crawler's own token, and AI crawler groups that leave out the rules of the general group; the training preferences it states (the shared `__usage_ai-training` group of 2026-10-30, `Content-Usage`, `Content-Signal`) and who honours them; `nosnippet`, `max-snippet` and `data-nosnippet`, which Google applies to AI Overviews and AI Mode too; Bing's new `ai-training` and `ai-grounding` directives (from 2027-02-01) and the `noarchive` and `nocache` they replace; and pages whose content appears only after scripts run. `/llms.txt` is requested once and reported as information only. The result is a count ("5 of 6 AI search crawlers can read the start page"), never a score, and every row of the crawler table names the vendor's page and the day it was read. See [AI access and readiness](#ai-access-and-readiness).
- **Checks forms and contact paths, from markup only**: fields without a name a screen reader can announce, personal fields without an autocomplete purpose or with a value the HTML standard does not define, email and phone fields typed as plain text, blocked pasting, forms on https pages that send over http, and `tel:` and `mailto:` links that cannot work; and Lighthouse's tap-target and console audits of the tested pages, from the PageSpeed Insights lab test (which Google currently runs only with a Google API key). No form is ever submitted and no form's action address is requested. Observations without a score name the consent tool scripts, the ways to make contact and where the start page's first action element stands in the HTML. It does not measure a conversion rate. See [Forms and search experience](#forms-and-search-experience).
- **Checks the search experience**: titles Google documents as reasons to write its own title link (half-empty, an older year than the heading, another writing system than the page), a viewport that stops zooming, and pages that redirect to one page carrying their address (the pattern of a consent, age or language wall); with a key, the Chrome UX Report's experimental ad metrics as an observation. It never requests a search result.
- **Never contacts Google Play or a social platform.** No check sends a request to Google Play, Facebook, Instagram, X, LinkedIn, Pinterest, TikTok, YouTube, Telegram, Discord and the like, not even for their robots.txt; links and images there are listed in the report as not checked, by rule.
- **Names the source file** when you audit a project in its own folder (repo mode). For a Next.js App Router project or a plain HTML site, the audit runs against the project's local server and each finding says which file it comes from: `app/about/page.tsx` for the route `/about`, or `services.html:17` for a broken link on line 17. See [Auditing a project in its folder](#auditing-a-project-in-its-folder).
- **Fixes what it found, and checks the fix.** For a project audited in its folder, `/seekwide:fix` proposes changes for metadata findings (a missing or duplicate title or meta description, a missing canonical, missing Open Graph tags, a missing sitemap) internal links (through a redirect, or to a broken page) and image markup (width and height from the image file's own size, a main image that is lazy-loaded, alt text that Claude writes after looking at the project's own image file) in the file each one comes from. Every change is shown as a diff and written only after you say yes; nothing is committed. A second audit then says, finding by finding, whether it is closed, still open, replaced by another finding, or could not be verified. See [Fixing findings](#fixing-findings).
- **Uses the search data you export.** A Search Console or Bing Webmaster Tools export saved in the project folder adds clicks, impressions and positions to the report, shows the searches people made (the top queries, those within reach of the first page, those clicked little for their position, brand and other searches) and lists findings on the pages with the most impressions first, with no account connection (see [Search Console and Bing data](#search-console-and-bing-data)). Scores do not depend on it.
- **Writes a report** as Markdown and as one self-contained HTML file, with an optional agency name and logo. The HTML report opens with a written summary and the measured figures, shows each module's result as a tile with its coverage and its findings by severity, puts the first fixes on cards, and lists all findings by module and severity, each with what to do, the page and source file, and what was observed and expected. It runs no scripts, loads nothing from the network and prints to PDF.
- **Keeps facts and advice apart.** Claude writes the summary and can suggest better titles, and the report labels those parts as suggestions. They never change a score.

## What it does not do

- It does not promise rankings, traffic or inclusion in AI answers. It reports what is measurably wrong today. Its AI readiness counts say what robots.txt and the pages allow, not how often AI answers mention or cite a site, which it does not measure.
- It does not run JavaScript. Content that appears only after scripts run is not seen.
- It does not get around firewalls, CAPTCHAs or robots.txt. When a site blocks it, it says so and stops. Pages the site refuses to serve to the crawler are counted and left out of the checks; they are never reported as errors of the site.
- It does not measure Core Web Vitals of every page. A lab test takes many seconds and Google limits how many can be run, so a few pages stand for the rest.
- It does not change your code by itself. The plugin's own server never writes into a project. With `/seekwide:fix`, Claude edits files with its normal tools, after showing you each diff and getting your yes, and it never commits. Only metadata, internal-link and image-markup fixes exist; image files and content are not touched.
- It does not look for cloaking or sneaky redirects, and it does not test a site's defences. Finding cloaking needs a request that pretends to be Google, which this crawler never sends, so a clean security result is not proof of a clean site.
- Its checks do not look at images themselves, so an audit cannot tell whether alt text describes a picture. Only `/seekwide:fix` has Claude look at an image, a file in the project, to suggest alt text; it never downloads one, and it does not convert images.
- It has no local SEO module. The `seo` module checks LocalBusiness markup; a Google Business Profile, local listings and local rankings are not read.
- It does not pretend to be an AI crawler and does not contact AI vendors. Whether GPTBot, ClaudeBot or PerplexityBot may read a site is read from its robots.txt with that crawler's own token; what a CDN or firewall does to the real crawler is not tested, and the report says so.
- It does not read social platforms or app stores. It never requests a Facebook, X, LinkedIn or other social page, a Google Play page or an App Store page, and never pretends to be a platform's crawler, so what a platform finally shows in a preview (after its own cache and rules) is not measured.

## Commands

In Claude Code the workflows are slash commands. VS Code and Gemini CLI offer the same workflows (except `fix`) as `/` commands of their own, such as `/mcp.seekwide.basic` and `/basic`; in Claude Desktop, Cursor and Codex, ask for the same thing in words.

| Command | What it does | Default page budget |
|---|---|---|
| `/seekwide:start [url]` | Guided start: asks about your goals, platform and data, proposes an audit plan, runs it after your yes and walks you through the findings with next steps | 25, 100 or 200, as you choose |
| `/seekwide:explain [check-id or page]` | Explain a finding from the rule behind it: why it matters, how much it counts, the official source, how to fix it in your platform | — |
| `/seekwide:plan [check-id or page] [--check-again]` | Work through your fix list one item at a time: step-by-step help in your platform, the status you give each item, then a new audit that measures which items closed and a table of progress across audits; also suggests what to write next for searches no page is about | — |
| `/seekwide:basic [url]` | Quick SEO and link audit | 25 |
| `/seekwide:seo [url]` | Technical and on-page SEO audit, with suggested titles and descriptions | 100 |
| `/seekwide:links [url]` | Link audit, including external links | 100 |
| `/seekwide:security [url]` | Signs that the site was hacked or misused, and the security headers of its start page | 100 |
| `/seekwide:media [url]` | Images and video: alt text, sizes, formats, broken files, robots.txt for Google, captions and video structured data | 100 |
| `/seekwide:smo [url]` | Social sharing previews: Open Graph tags, where they stand in the HTML, the sharing image's size and weight, robots.txt for Meta's preview crawler | 100 |
| `/seekwide:aso [url]` | The site's side of its apps: the Smart App Banner, and the association files for iOS universal links and Android App Links | 25 |
| `/seekwide:ai [url]` | AI access and readiness: which AI crawlers robots.txt lets in and what their own groups leave out, training preferences, snippet controls for AI answers, content in the served HTML, Organization markup, button names for agents, `/llms.txt` as information | 25 |
| `/seekwide:cro [url]` | Forms and contact paths: field names, autofill, input types, blocked pasting, forms that send over http, tel and mailto links, tap targets; markup only, never a submitted form | 100 |
| `/seekwide:sxo [url]` | Search experience: titles Google is likely to rewrite, zooming on a phone, redirects to a consent page, with the seo module's titles, HTTPS and Core Web Vitals | 100 |
| `/seekwide:all [url]` | Every installed module in one report | 200 |
| `/seekwide:fix [run-id]` | Fix metadata, internal-link and image-markup findings of an audit of the project in this folder, with your approval for each change, then audit again to verify | The first audit's |
| `/seekwide:report [run-id]` | Rebuild a report, brand it, or compare two audits | — |
| `/seekwide:setup [url]` | Save a project profile (with the apps, the AI policy, your goals and platform) and report branding | — |

Audit commands accept `--pages N` to change the page budget and `--compare` to show what changed since the previous audit in the same folder. `/seekwide:basic`, `/seekwide:seo`, `/seekwide:cro`, `/seekwide:sxo` and `/seekwide:all` also accept `--no-cwv`, which skips Core Web Vitals so that nothing is sent to Google.

To audit a site running on your own machine, give a `localhost` or `127.0.0.1` URL. Seekwide then connects to that address and port only; it never follows a link, a redirect or a sitemap to another local port.

## Auditing a project in its folder

Run an audit command without a URL (or with `--repo`) inside a web project, and Seekwide audits the project itself:

1. It looks at the folder to see what kind of project it is. **Next.js with the App Router** and **plain HTML** are supported. For anything else it says so in plain words, and you can still audit the site by its address.
2. Claude proposes the command that starts the project's local server: the project's own `dev` script (for example `npm run dev`), or Python's built-in static server for a plain HTML folder, bound to `127.0.0.1`. **Nothing starts without your approval**: the plugin tells Claude to ask you in the conversation first, in every permission mode, because starting a dev server runs the project's code; Claude also shows the scripts that command runs. The plugin's own server never starts or runs anything. If the server is already running, give its `localhost` address and nothing is started.
3. The local address is crawled like any other site.
4. Each finding gets `source`: the file, the route and, for plain HTML, the line.

| Project | `source.file` | `source.line` | `source.route` |
|---|---|---|---|
| Next.js App Router | The file of the route that answers the URL: `page.*`, a route handler (`route.*`), a metadata file (`robots.*`, `sitemap.*`, `opengraph-image.*` and the like) or a file in `public/`. Route groups, dynamic segments and catch-all segments are followed. For a missing `lang` attribute or viewport: the root layout | Not given | `/blog/[slug]` |
| Plain HTML | The file the server sent for the URL | The line of the element; the `<head>` for a missing title, description, canonical, viewport or Open Graph tag; none when no one line is the place (a missing `h1`, thin content) | The URL path |

What to know:

- **The source is never read to guess what a page contains.** A title made at request time (`generateMetadata`) exists only in the page the server sends, and that page is what the audit measures. The file only says where a fix belongs.
- **Next.js: the file is the starting point.** The plugin does not read the project's code, so it gives no line, and an element shared by several pages (navigation, footer) usually lives in a layout or a component the page imports. A route is named only when the server's answer fits it: a URL that redirected or answered 404 gets no file, and a route with a dynamic segment (`[slug]`) is named only for a URL that answered 200. The settings in `next.config` are not read. When the file mentions `basePath`, `rewrites` or `pageExtensions`, the audit says so, because a URL those settings change gets no source file; with `basePath` or `rewrites`, routes with a dynamic segment are not named at all, and a route of fixed segments that the setting moves can still be named wrongly. Routes in a `pages/` folder are not mapped.
- **Next.js: a canonical sent in the body is a likely finding.** Next.js 15.2 and later can append a page's title, description and canonical link to `<body>` when the metadata is not ready in time ([streaming metadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata#streaming-metadata)). Google documents that a canonical link in the body is ignored, and Next.js states that crawlers which run JavaScript read streamed metadata correctly. Seekwide cannot settle that, so it reports such a page as `seo.canonical.streamed_in_body` with confidence `likely`, says how to get the metadata into the head, and does not report it as a plain misplaced canonical. This applies to audits of live sites as well.

- **Plain HTML: a file is named only when it is what the server sent.** If the page the server sent differs from the file (an edit after the crawl, or a server that rewrites pages), the finding gets no source file and the audit says how many files differed.
- **Some findings have no file**: a missing sitemap, or a property of the server such as HTTPS. The HTTPS checks are skipped for a local server, whose scheme and redirects say nothing about your live site.
- **Core Web Vitals are not measured** for a local site. Its address is never sent to Google.
- The project folder is the boundary. Symbolic links are not followed, `node_modules` and dot folders are not read, and nothing in the project is imported or executed by the plugin. File paths in the stored run and in the reports are relative to the project folder.

**Monorepos.** When the folder you run the command in is the root of a monorepo (npm, Yarn or Bun `workspaces` in `package.json`, or `pnpm-workspace.yaml`) and not a web project itself, Seekwide lists the workspaces that are supported web projects, and Claude asks which one to audit. The command then runs in that folder, the package manager and the installed dependencies are found at the workspace root too, and files are named as paths from the root (`apps/web/app/pricing/page.jsx`). Workspace patterns of plain folder names, with or without a final `/*`, are expanded; `**` and negations are not.

**Tested with** Next.js 15.5 (`next dev`) and 16.4 (`next dev` and `next start`), JavaScript and TypeScript, `app/` and `src/app/`, and an npm workspaces monorepo; the fixtures for each are under `fixtures/`. Next.js 16.4's `next dev` may write an `AGENTS.md` file into the project; that file comes from Next.js, not from Seekwide. On Windows the static server for a plain HTML folder is proposed as `python`, not `python3`.

## Fixing findings

`/seekwide:fix` works on a saved audit of the project in the current folder (run `/seekwide:seo` without a URL first, or `/seekwide:basic` or `/seekwide:links` for the link fixes and `/seekwide:media` for the image fixes, which need those modules). It never works on a site audited by URL only, because then there is no source file to change, and it never fixes something no finding reports.

What it can fix, and where the change goes:

| Finding | Next.js App Router | Plain HTML |
|---|---|---|
| Missing or duplicate title or meta description | The `metadata` export or `generateMetadata` of the page file | `<title>` and `<meta name="description">` in the `<head>` |
| Missing canonical | `alternates.canonical` on the page, `metadataBase` in the root layout | `<link rel="canonical">` in the `<head>` |
| Missing Open Graph title or image | `openGraph` in the page's metadata | `<meta property="og:…">` in the `<head>` |
| No sitemap | `app/sitemap.js` (or `.ts`), and the sitemap line in `app/robots.js` or `robots.txt` | `sitemap.xml`, and the `Sitemap:` line in `robots.txt` |
| Internal link through a redirect | The `href` in the page, a layout or a shared component (Claude finds it), changed to the final address | The `href` on the line the audit names |
| Internal link to a broken page | The same; you choose the new target from the site's pages, or remove the link | The same |
| Image without width and height | `width` and `height` on the `<Image>` or `<img>`, from the pixel size in the image file's header | `width` and `height` on the `<img>` on the line the audit names |
| Main image lazy-loaded | `loading="lazy"` removed from it, or from the shared component that adds it | The same, in the file |
| Missing or placeholder alt text | `alt` on the `<Image>` or `<img>`, written by Claude after looking at the image file in `public/`; an imported or remote image is asked about, never downloaded | `alt` on the `<img>` on the line the audit names, written the same way |

How it goes:

1. The plugin reads the saved run and says, for each finding, whether a fix exists, which file it belongs in and what the page sends today. A finding it cannot fix safely is listed with the reason and left alone: for example a second `<title>` in a Next.js project, where the plugin cannot tell which file writes it, or a canonical that Next.js streamed into the body, which is a choice about the project and not a tag to move.
2. Claude reads the file and shows you the change as a diff. A new title or description is Claude's suggestion and is labelled as one.
3. **Nothing is written until you say yes**, for one change or for the set. Claude then edits the file with its normal tools, so Claude Code's own permission prompts apply too. **Nothing is committed.**
4. The local server is crawled again and the run is saved as a run of its own. For each fixed finding the report says:
   - **Closed**: the finding is gone, and the check measured the same page again.
   - **Still open**: it is still reported.
   - **Replaced**: it is gone, but the page now has another finding of the same kind (a title was added and is a duplicate).
   - **Not verified**: it is gone, but the check did not look at the page this time (not crawled, an error status, no longer indexable). Nothing is claimed.

Canonical links, `og:image` and sitemaps contain the address your site is deployed at, which a local server does not know. Give it with `--site https://www.example.com`, or save it once with `/seekwide:setup`; Claude asks when it is missing and never guesses a domain. During the second audit that address is passed to the crawl, so that a canonical link, a link or a sitemap entry on it is read as the same page on the local server, and a page linked only by its full deployed address is crawled too. The audit requests nothing from the deployed site: a crawl of a local server sends no request to any other address, and the other links to the deployed site are left out of the external link check. The address has to be the one your pages name, scheme and host name included; when it matches nothing, the audit says so and names the address the pages use.

Limits: an `og:image` is added only when the project has an image for it; a route with a dynamic segment needs its value built in `generateMetadata`, which Claude writes from the data the route already uses or asks about; MDX pages are not changed. A fix verified on a dev server should be audited again on the live site after it ships.

## How the scores work

Each module gets a score from 0 to 100. Every check looks at a set of pages or links, and each one passes or fails. The module score is the weighted average of the checks' pass rates, with weights from 1 to 5 that follow severity. It is rounded to a whole number, and 100 is kept for a module with no failure in a scored check: one failure makes it 99 at most.

- **Info checks** are rules of thumb, such as title length. They are reported and never change a score.
- **Coverage** is the share of a module's checks that could run. A check that needs a complete crawl, an XML sitemap or Core Web Vitals data is skipped when the audit does not have it, and the report says why. Score and coverage are always shown together.
- **Confidence** is `confirmed` for a measured fact and `likely` for a strong signal that can have a legitimate exception.

There is no single overall score on purpose: a blocked site and a long title do not add up to one meaningful number.

The security headers are counted, not scored: the report says "0 of 3 recommended headers set", because a score of 0/100 for three headers of one page reads like a verdict on the site. The `ai` module is counted too ("4 of 6 AI readiness checks passed"): a few documented checks make a poor percentage, and an "AI score" would read as a promise of visibility in AI answers. The WordPress vulnerability checks are counted apart from the signs of a hack ("2 of 3 WordPress vulnerability checks passed"): a version Wordfence lists as vulnerable is a reason to update, not a sign that the site was hacked, and a site that is not WordPress, or an audit without a Wordfence key, leaves the hack score's coverage as it is.

## Core Web Vitals

Core Web Vitals are part of the `seo` module. Google does the measuring, in two ways:

| | Lab data | Field data |
|---|---|---|
| What it is | One simulated load of the page on an emulated mid-range phone | What real Chrome users on phones experienced over the last 28 days |
| Source | PageSpeed Insights API | Chrome UX Report API |
| Metrics | LCP, CLS, Total Blocking Time (the lab stand-in for INP) | LCP, INP, CLS, at the 75th percentile |
| Covers | Each measured page | The whole site, and each measured page with enough visits |
| Confidence | `likely`: one run, and values change from run to run | `confirmed`: a measured fact about real visits |

A value passes when it is in Google's "good" range: LCP of 2.5 s or less, INP of 200 ms or less, CLS of 0.1 or less, Total Blocking Time of 200 ms or less.

**The Google API key is optional, and without it you get no Core Web Vitals today.** The Chrome UX Report API requires a key. PageSpeed Insights accepts requests without one in principle, but when this was built (November 2026) Google refused every keyless request with "quota exceeded". The audit never fails because of that: the six Core Web Vitals checks are reported as skipped with the reason, and the coverage figure shows it.

To get a key, create an API key in the Google Cloud console and enable the PageSpeed Insights API and the Chrome UX Report API for its project. Then run `/plugin` in Claude Code, pick Seekwide on the Installed tab, choose "Configure options" and paste the key into "Google API key". Claude Code keeps it in your system's secure storage. In Claude Desktop, paste it into the extension's "Google API key" setting; in other clients, see [Settings](#settings). Enter the key in that field only: a key pasted into a chat with Claude becomes part of the conversation.

The plugin's server gets the key when it starts. A Claude Code session that was already open when you saved the key keeps running without it and reports that no key is set; start a new session to use it. `claude plugin configure seekwide@seekwide` shows which settings are saved, without showing the key. A saved value that no request can carry (one with a space or a line break inside, a character outside plain ASCII, or more than 256 characters) is reported as a key that cannot be used, and then nothing is sent to Google.

Core Web Vitals are measured once per crawl. Another audit of the same crawl, with the same number of pages, rates the same numbers again and says that it reused them, so two audits of one crawl cannot disagree because a lab test came out differently. Crawl again for a new measurement. A measurement in which Google returned nothing is not kept, so the next audit asks again.

Field data exists only for sites and pages with enough visits from Chrome users. A small site often has none, and that says nothing about its speed.

## Security signals

Google can warn searchers about a hacked site or show its pages lower. A hack is usually built so that the owner does not notice it, so the `security` module looks for what an owner does not see:

| Check | What it reports | Confidence |
|---|---|---|
| Hidden link to another site | Links that the page's own markup hides (`display:none`, the `hidden` attribute, `visibility:hidden`, a font size of 1 pixel or less, a box moved 1000 pixels or more off its place, a box of 2 pixels or less that clips its content) or that sit on a single punctuation character, to sites that no visible link on the crawled pages goes to | likely |
| Spam terms the site is not about | Two or more matches of pharmaceutical, gambling or counterfeit-goods spam terms in a page's text and link addresses, when the start page's title, description and headings are about something else | likely |
| Page in a writing system the site does not use | A large part of a page in, say, Japanese or Cyrillic on a site that hardly uses it, when the page's `lang` does not declare that language | likely |
| Hidden frame from another site | An `<iframe>` of 2 pixels or less, or hidden by its markup, that loads another site | likely |
| Script or frame from a site no other page uses | Code worth a look; a video or map on one page shows up here too | info |
| Security headers of the start page | Strict-Transport-Security, `X-Content-Type-Options: nosniff`, clickjacking protection (`frame-ancestors` or X-Frame-Options), Content-Security-Policy, and a referrer policy that sends full addresses to other sites | confirmed |
| WordPress, a plugin or a theme in a version listed as vulnerable | On a WordPress site, with a Wordfence API key set: an installed version that Wordfence Intelligence lists as vulnerable, with the affected range, the patched version, the CVE, the CVSS score and Wordfence's page; the severity follows the CVSS rating. A component whose version could not be read is listed as information | likely |

What to know:

- **It sends little that is new, and only for WordPress.** The signs of a hack and the headers are read from the pages the crawl fetched anyway, with the same user agent and robots.txt rules. On a WordPress site with a Wordfence API key set, the module also reads the version of up to 30 plugins and themes whose files the pages load from the site itself: the first 8 KiB of each plugin's `readme.txt` and each theme's `style.css`, one request at a time after robots.txt, with the crawler's user agent (`check_wordpress_versions: false` turns it off). It requests no other path (no `/wp-admin/`, `/.env` or `/.git/`), nothing on another host, tries nothing against the site, and never pretends to be Google or a browser.
- **WordPress versions are compared on your machine.** Wordfence Intelligence's vulnerability feed is downloaded whole, with your own free Wordfence API key, at most once a day, and kept in the plugin's data folder; nothing about the audited site (its address, its plugins) is sent to Wordfence. A plugin's version is the "Stable tag" of its `readme.txt`, which names the release the readme describes and can differ from the installed version, so the findings are `likely` and say so. A finding means an installed version that Wordfence lists as vulnerable, which you fix by updating; it does not mean the site was hacked. Without a key the checks are skipped and the audit says how to set one. The report credits Wordfence Intelligence, links each record it lists to its page on wordfence.com, and reproduces the records' copyright notices and licences, as the feed's terms ask.
- **A clean result is not proof of a clean site.** Many hacks show their spam only to Google's crawler or to visitors who arrive from a Google search. Search Console's Security issues report is where Google says what it found.
- **Content a visitor opens is not hidden.** Google allows tabs, accordions, menus and pop-ups, so content that a control on the page opens does not count: content right after a button or link marked with `aria-expanded` or `aria-haspopup`, inside `<details>`, a tab panel labelled by its tab, shown by `x-show` in an Alpine.js component that has a click binding, or an element whose `id` another control names (`aria-controls`, `data-bs-target`, `popovertarget`, a link to `#its-id`). A role or attribute alone (`role="dialog"`, `popover`) is not enough, because anyone who injects a link can add one. A link to a site that is linked visibly on any crawled page does not count either. Not read: style sheets, classes and scripts; `opacity: 0`, which animated pages use for content they fade in; and white text on a white background, which needs rendering. A menu, slider or pop-up that a script opens without any of these marks can still be reported, which is why the finding is `likely` and shows the element.
- **Which links are the site's own.** Hosts under the site's registered domain (shop.acme.com on acme.com) are its own, with the endings taken from the Public Suffix List, a copy of which ships with the plugin: on `vercel.app`, `github.io`, `myshopify.com` or `me.uk` another name is another site. The same name under another ending (acme.de from acme.com) counts as the same organisation only when a page of the site links there visibly, because anyone can register it. A share link counts as the page's own only on a share service's real share endpoint (Facebook's sharer, X's tweet intent, `wa.me/?text=` without a phone number, and the like) and only when every address it carries is on the site; a Telegram channel or a Facebook page is another site whatever its query says. Hosting services that give each customer a subdomain but are missing from the Public Suffix List (tumblr.com, weebly.com, glitch.me and others) treat all their customers as one site, except wordpress.com, neocities.org and ghost.io, which are added by hand.
- **Very long pages are read up to a limit, and the audit says so.** Every link of a page is checked for hiding, however many there are, but the scan follows at most 10,000 linked hosts per page, and a page's record keeps its first 5,000 links. When a page reaches one of these limits, the audit's notes name it.
- **Security headers are not Google ranking factors.** They protect visitors, and the audit counts them ("2 of 3 recommended headers set") instead of scoring them. Google's page experience documentation lists HTTPS but no security header, and Google has said that the HSTS header does not affect Search. They are checked on the start page and only for a deployed site: the headers of a server on your own machine say nothing about the live one.
- **Findings are signs, not verdicts.** Every signal except the headers can have a legitimate exception, so it is `likely`, and each finding shows the element, the terms or the frame it is about.
- **Not checked:** plugins and themes whose files no crawled page loads, outdated versions that no vulnerability record names, and other systems than WordPress. Admin accounts, file integrity and backups cannot be seen from outside; the report lists them as things to check by hand.

## Images and video

The `media` module checks what search engines and visitors get from a site's images and videos:

| Check | What it reports | Confidence |
|---|---|---|
| Image without alt text | An `<img>` with no `alt` attribute and no other text alternative (`aria-label`, `aria-labelledby`, `title`). `alt=""` marks a decorative image and is never reported | confirmed |
| Alt text that is a file name or a placeholder | `alt="IMG_0423"`, `alt="chart.jpg"`, `alt="image"`, `alt="0001"`: text that WCAG lists as no alternative | confirmed |
| Image without width and height | A content image (not in the navigation, header, footer or sidebar) with no size in its markup, inline style or utility classes, so the page can jump when it arrives. A style sheet often reserves the space, which the crawler does not read, so it does not change the score | info |
| Main image is lazy-loaded | An image the page marks as its most important one (`fetchpriority="high"` or a preload) that also has `loading="lazy"` | confirmed |
| Broken image | The file answers 404 or 410 | confirmed |
| JPEG, PNG or BMP instead of WebP or AVIF | A file of 32 KiB or more that comes back in a legacy format although the request accepted WebP and AVIF, from a server that does not say it picks the format per browser | likely |
| Image file over 500 KiB | A rule of thumb; it does not change the score | info |
| Image blocked for Google by robots.txt | A content image on the site's own domain that the robots.txt of its host keeps from Googlebot or Googlebot-Image | likely |
| Video without captions | A `<video>` that may have sound and has no `<track kind="captions">`. Whether it has speech cannot be told from the page | info |
| VideoObject missing a required property | `name`, `thumbnailUrl` or `uploadDate` | confirmed |

What to know:

- **Image files are checked with a few small requests.** Up to 50 per audit, taken page by page, after the external links are checked. The robots.txt of each host the images are on is read first and obeyed; then each file gets a `HEAD` request that says WebP and AVIF are accepted, as a browser's would, and a `GET` that reads at most 1 KiB when the `HEAD` says too little. No image is downloaded whole, and every request carries the crawler's own user agent. A tracking pixel is never requested, and a site that challenged or rate-limited the crawler gets no image request.
- **It is the image host's robots.txt that counts.** Google reads the robots.txt of the host that serves an image, so an image on a CDN is governed by the CDN's file, not the site's.
- **Some findings need a second look.** A style sheet can reserve an image's size, which the crawler does not read. A server can choose the image format by the browser it sees rather than by what the request accepts, and this crawler never claims to be a browser; files whose server says so are left out. Captions can be part of the picture or loaded by a player script. Those findings are `likely` or informational.
- **Measured on real sites.** Before release the module was run on 19 real sites (the 20 sites the other modules were measured on, without the one that blocked the crawler) and a sample of its findings was judged by hand; the rules that were often wrong or not worth acting on were narrowed, made informational or removed (a check for pages with a video and no `VideoObject` was removed, because which page is a watch page cannot be told from its markup).
- **Not measured:** what an image shows (so whether alt text fits it), images and videos that scripts add, images in CSS backgrounds, and images much larger than the box they are shown in, which needs layout. `/seekwide:fix` fixes missing sizes, a lazy main image and missing or placeholder alt text in a project audited in its folder.

## Social sharing and app links

The `smo` module checks what social platforms and messaging apps need to show a preview of a shared link, against what Facebook, WhatsApp, LinkedIn and the Open Graph protocol document:

| Check | What it reports | Confidence |
|---|---|---|
| No sharing image | An indexable page with neither `og:image` nor `twitter:image` | confirmed |
| Open Graph title, type, URL or description is missing | The four the Open Graph protocol and WhatsApp ask for, with content | confirmed |
| Open Graph tags outside the head | `og:title`, `og:description`, `og:url` or `og:image` only in the body (WhatsApp reads the head); a Next.js page that streamed its metadata is named | likely |
| The head ends after the first 300 KB | WhatsApp reads a preview only from a head within the first 300 KB; Facebook ignores tags after 1 MB | confirmed |
| Sharing image URL is not absolute | A relative `og:image` (a protocol-relative `//` address passes) | confirmed |
| og:url is not the clean canonical address | `utm_`, `gclid`, `fbclid` or a session id in `og:url`, or another address than the canonical | likely |
| robots.txt keeps a preview crawler out | robots.txt disallows the start page for `facebookexternalhit`, Meta's preview crawler; Meta's page says to block its crawlers with a robots.txt disallow, and that this one might bypass robots.txt for security or integrity checks | confirmed |
| Sharing image is broken | The file answers 404 or 410 | confirmed |
| Sharing image is smaller than 200 × 200 pixels | Facebook's minimum; the size is read from the file, else from `og:image:width` and `og:image:height` | confirmed |
| Sharing image is over 600 KB | WhatsApp's limit; LinkedIn's 5 MB and Facebook's 8 MB are named when exceeded | confirmed |
| Six informational checks | An image that will show small or cropped, an undeclared image size, no `og:image:alt`, an unknown `twitter:card`, Organization markup without `sameAs`, and a fediverse profile without a `rel="me"` link back | info |

The `aso` module checks the site's side of its iOS and Android apps:

| Check | What it reports | Confidence |
|---|---|---|
| Smart App Banner without a valid app-id | `<meta name="apple-itunes-app">` whose `app-id` is not the app's numeric Apple ID | confirmed |
| Smart App Banner tag outside the head | Apple asks for it in the head | likely |
| apple-app-site-association file is not usable | A redirect, no https, not JSON, no `applinks`, `webcredentials` or `appclips`, or an app the profile names that the file lacks | confirmed |
| apple-app-site-association file is missing | Only when the project profile says the iOS app uses universal links | confirmed |
| assetlinks.json file is not usable | A redirect, no https, a content type other than `application/json`, not a JSON array, no `handle_all_urls` statement when the profile says an Android app opens the site's links, or a package the profile names that the file lacks | confirmed |
| assetlinks.json file is missing | Only when the project profile says the Android app uses App Links | confirmed |

What to know:

- **Declare the apps in the profile.** `/seekwide:aso` asks for the iOS app identifier (Team ID and bundle ID) and the Android package name and saves them under `apps` in the project profile. They are used only for the site the profile's `site_url` names, so auditing another address from the same folder never judges it by your apps. Without them, a file the site serves is still judged, but a missing file is not reported, because an app that does not open the site's links needs no file; and an `assetlinks.json` that only shares sign-in credentials is not asked for an App Links statement.
- **An HTML page is not a file.** Many sites answer every unknown address with a page; a body that starts with markup, or an empty answer, at a file's address counts as no file, whatever its content type. A redirect is followed on the site's own host and port to see whether the file is behind it, which Apple and Android do not accept.
- **Sharing images are read, not downloaded.** Up to 20 per audit, one per page in crawl order, after the robots.txt of their host: one `GET` that reads at most the first 64 KiB, enough for the pixel size of a PNG, GIF, WebP or JPEG.
- **What the platforms show is not measured.** Seekwide never sends a request to a social platform and never pretends to be its crawler, so a platform's cache and its own rules are outside the audit. Facebook's Sharing Debugger and LinkedIn's Post Inspector show what they see. X's card documentation now redirects to an overview without it, so the one X check rests on an archived copy and does not change the score.
- **Apple reads through its own network.** Since iOS 14 Apple fetches the association file through its content delivery network, which can get another answer than this crawler (a region, a firewall). A site on your own machine has no files to read; audit the deployed site for them.

## AI access and readiness

The `ai` module (`/seekwide:ai`, and part of `/seekwide:all`) checks only what the AI vendors themselves document. It never sends a request to an AI vendor and never pretends to be an AI crawler.

- **Who may read the site.** The crawl already reads the site's robots.txt; the module asks it, with each crawler's own token and the matching rules of RFC 9309, whether the AI search crawlers may read the start page and each crawled page: OAI-SearchBot (ChatGPT search), Claude-SearchBot, PerplexityBot, Bingbot (Bing and Copilot), Applebot and DuckAssistBot are counted, and the training crawlers (GPTBot, ClaudeBot, CCBot, Google-Extended, Applebot-Extended and others) and the fetchers that act for a user are listed with what each vendor says robots.txt does to them. A block is reported as something to check against what you want, never as a verdict. A crawler obeys only the group that names it, and the general `User-agent: *` group is not combined with it (RFC 9309, Google), so a group added to let an AI crawler in (`User-agent: GPTBot` with `Allow: /`) also lifts the general group's Disallow rules, such as those for an admin area or a cart; the rules its group does not keep are listed as information. So are `User-agent` lines for `anthropic-ai` and `Claude-Web`, tokens Anthropic's crawler page does not list. A CDN or firewall can still treat the real crawler differently; that cannot be seen without pretending to be it, so it is not tested, and the report says so. When the site's firewall refused Seekwide's own crawler, the report says so and names the CDN.
- **Your intent.** `/seekwide:setup` asks what the site wants: AI search and training, AI search but no training, or neither. A block that matches it is not reported; what contradicts it is, such as blocking Applebot (and with it Siri and Spotlight) to stop training when Applebot-Extended would stop only that.
- **Training preferences.** The shared no-training group (`User-Agent: __usage_ai-training`, which Anthropic honours since 2026-10-30, Bing from 2027-02-01 and Google plans to in early 2027; a `User-agent: *` group never stands for it), the IETF draft's `Content-Usage` lines and Cloudflare's `Content-Signal` lines are read and checked for a form that has an effect, and the report says which vendor follows which.
- **May the pages be quoted?** Google uses only pages that are indexed and eligible to be shown with a snippet in AI Overviews and AI Mode; `nosnippet` keeps a page out of them and `max-snippet` limits how much may be used. Text marked `data-nosnippet` is left out of Google's and Bing's AI answers. Bing's new page-level `ai-training` and `ai-grounding` directives and the `noarchive` and `nocache` they replace after 2027-03-01 are listed.
- **What a crawler that runs no script sees.** A page whose content appears only after scripts run (an empty `#root` and a script) is reported; Bing advises against it, and the other AI vendors say nothing about running scripts.
- **Who is behind the site.** The JSON-LD of the crawled pages is read for an Organization, a business or a Person, as Google recommends on the home page or the about page: none at all, a home-page Organization whose `url` is another site's, and one entity named or given a logo differently on two pages are reported as information. Google requires none of these properties, so they change no count.
- **Agents that act for a user.** Chrome says agents rely on the accessibility tree and OpenAI says ChatGPT Atlas reads ARIA labels, so a visible button with no name (an icon without an `aria-label`) is reported. A form that declares a WebMCP tool, a proposed standard in a Chrome origin trial, with only one of `toolname` and `tooldescription` is reported as information.
- **`/llms.txt`** is requested once and reported as information only: Google says such files neither harm nor help visibility in Google Search, which ignores them.

The report's AI search readiness section gives the counts ("AI search crawlers that robots.txt lets read the start page: 5 of 6"), a table of every known crawler with its vendor's page and the day it was read, and Google's own statement that there are no additional requirements to appear in AI Overviews or AI Mode, nor special optimizations. It lists what to check by hand: the "Search generative AI" setting in Search Console, your CDN's bot settings (on Cloudflare, Block also blocks Googlebot, Bingbot and Applebot since 2026-09-15), and your server logs. The vendor data ships with the plugin in [`plugin/references/ai-bots.md`](plugin/references/ai-bots.md) and is re-read from each vendor's page at every release and at least monthly.

## Forms and search experience

The `cro` module (`/seekwide:cro`) checks the technical health of the public forms and contact links. It reads the markup the crawl fetched and nothing else: **no form is ever submitted, nothing is typed into a form, and no form's action address is requested** (a test holds a crawled site's own server log to `GET` and `HEAD` requests). The accessible name of each field is worked out from the HTML (a label tied to it or around it, `aria-labelledby`, `aria-label`, `title`, a placeholder), fields the markup hides (honeypots) are left out, and a form a script builds or a frame embeds is not judged; the report names the embedded form services it sees instead. Checkout steps behind a cart are not reached, and no conversion rate is measured. The same PageSpeed Insights test that measures Core Web Vitals also asks for Lighthouse's accessibility and best-practices categories, and two audits become checks: tap targets under 24 × 24 CSS pixels and browser errors in the console. The request goes out without a key too, but Google currently refuses lab tests without one; the two checks are then skipped with that reason.

The `sxo` module (`/seekwide:sxo`, which runs the `seo` module too) checks what Google's title link page names as reasons to rewrite a title, a viewport that keeps visitors from zooming, and pages that all redirect to one page carrying their address in its query (the pattern of a consent, age, language or subscription wall, which Google says to avoid); sign-on pages, checkouts and error pages are left out. It never requests a search result, so the title and snippet Google shows are not seen.

Both modules add **observations**, measurements without a pass or fail threshold, in their own report section: the consent tool scripts the pages load and the IAB TCF consent API (never a legal verdict on a consent banner), the ways to make contact, where the start page's first action element stands in the HTML's order (style sheets can place it elsewhere, so it is never called above or below the fold), and, with a key, the Chrome UX Report's experimental ad metrics (Chrome publishes no threshold for them). Observations never change a score. Whatever Claude adds on top (wording of a call to action, A/B test ideas) is labelled as a suggestion; A/B ideas are hypotheses, not a promise of more conversions.

## Search Console and Bing data

Seekwide can show what search engines report about the site: clicks, impressions, click-through rate and average position. It reads them from an export file you download yourself, so it needs no account connection, no OAuth and no API key, and the plugin uploads the file nowhere. What Claude reads of it is in [Network and data](#network-and-data).

1. Download an export:
   - **Google Search Console:** open Performance, then Search results, choose the date range and filters, then Export and "Download CSV" (a zip) or "Download Excel".
   - **Bing Webmaster Tools:** open Search Performance, choose the date range, open the Pages tab and download it as CSV.
2. Save the file in the project folder, the one that holds `.seekwide/`.
3. Ask Claude to import it, or run `/seekwide:setup` and say you have an export. With a Bing file, say which dates it covers: the file does not record them.

The next report then has a "Search performance (imported)" section: totals and the pages with the most clicks, with the period, the filters and the file they come from, and how many of those pages the audit crawled. It also compares each page's click-through rate with the median of the site's own pages at about the same position (1, 2, 3, 4–5, 6–10; pages with 100 or more impressions) and lists those under half of it, next to any title or description findings they have: neither Google nor Bing publishes an expected rate per position, so the site is compared only with itself. The "Search visibility" layer says the figures were imported, not measured. Findings of the same severity are listed by the impressions of the pages they are on, so the problems on the pages people see most come first. Scores and findings do not change.

With Search Console's CSV zip or Excel file, which hold a table of queries, the section also shows the searches people made:

- **The top queries**, with clicks, impressions, click-through rate and average position.
- **Within reach:** queries at an average position from 8 to 20 (the end of the first page and the second) with 50 or more impressions, where a small improvement can move a page up to where people click.
- **Click-through rate of queries by position:** queries under half the median rate of the site's own queries at about the same position, compared as pages are.
- **Brand and other searches**, counted apart when the profile names the brand (`/seekwide:setup`), since brand searches rank by themselves.
- **Target queries** from the profile, each with its row in the export or "not in the export".

The seo module's keyword checks use the same queries, with the profile's target queries and `page_targets` (the main search of a few important pages, asked by `/seekwide:setup`): a page whose title, main heading or description lacks a word of its search, searches no page's title or main heading uses (the profile's own first, then searches of 50 or more impressions, with brand searches named in the profile for this site left out), and pages that mention a page's search without linking to it, read across each page's own content (up to 50,000 characters, without menus and footers) and only between pages in the same language, each with the sentence where it is mentioned; the report lists these as "Internal link suggestions" and `/seekwide:plan` can walk through them one at a time. A Search Console export filtered to one page gives that page its search too, and shows the searches two or more pages share. They are information only, never scored, and never ask to repeat words.

The export does not say which page a query brought people to, so none of these names a page. Search Console leaves out rare queries to protect searchers' privacy and exports at most 1,000 rows, and the report says how many of the clicks the listed queries account for. The queries are kept in `.seekwide/imports/` on your computer only; an import made before Seekwide read them shows none until the file is imported again.

What is read:

- The Performance export of Search Console (the CSV zip, the Excel file, or its Pages table saved as CSV) and the Pages table of Bing's Search Performance report, with the interface in English or Turkish.
- The pages, the queries, the daily totals and the filters the export states. Countries, devices and search appearance are left out.

What is not read, and why: neither tool documents the column layout of its exports, so columns are recognized by the metric names of each tool's help page, and a file that does not match is refused with a message rather than guessed at. Search Console's generative AI report and Bing's AI Performance report (overview and pages) are read in the forms real downloads had, listed in docs/IMPORTS.md; they fill the "AI visibility" layer and an "AI search performance (imported)" section with Google's AI impressions and Bing's AI citations. Search Console exports at most 1,000 rows of a table, so a page missing from the export can still have impressions. [docs/IMPORTS.md](docs/IMPORTS.md) lists the sources and what each one leaves open.

The import is stored as `.seekwide/imports/google_search_console.json` or `.seekwide/imports/bing_webmaster_tools.json`; a new import from the same source replaces it.

Keyword research comes from Bing Webmaster Tools: open Keyword Research, search for a keyword, and export the table of keywords (a CSV headed `Keyword,Trends,Impressions`). Imported as `bing_keyword_research` (the dates are one optional question; skip it unless you want them recorded), the report gets a "Keyword research (Bing's estimate)" part after the search section: the 20 keywords with the most impressions, whether their values over time went up or down, whether Search Console showed the site for the same search, and whether a crawled page's title or main heading uses the keyword. The file records no country, language, dates or the keyword searched, and the impressions are Bing's own estimate, so compare the keywords with each other, not with Google's volumes. At the next audit the information check `seo.keywords.researched_without_page` lists the keywords no crawled page names, which `/seekwide:plan` reads for what to write next; they change no score. The import is kept in `.seekwide/imports/bing_keyword_research.json`.

Related searches come from Google Trends: type a search term, pick the country and time range, scroll to Related queries and download both the top and the rising list (CSVs headed `"query","search interest","increase percent"`). Imported as `google_trends_related`, one file after the other, the report gets a "Related searches (Google Trends)" part after the keyword research part, rising first, with each search's interest and change. The interest is relative, from 0 to 100, for the words typed in Google Trends: it is not a number of searches and cannot be compared with Search Console or Bing numbers. `/seekwide:plan` offers the rising searches as ideas for what to write next, for you to pick from; they change no score. The topics files and the interest over time file are not used. The import is kept in `.seekwide/imports/google_trends_related.json`, one list of each kind.

Links from other sites come from Search Console's Links report, exported the same way: open Links, then under External links "Top linked pages", More, and Export as CSV; or Export, "Latest links", as CSV. Imported, the report gets a "Links from other sites (imported)" section that lists the pages other sites link to with how each answered in the audit (a page that fails, redirects or is not indexable comes first, since a link to it leads somewhere else) and the sites the latest links come from. Google calls the report a sample, not every link, and Seekwide does not visit the linking pages; scores and findings do not change.

Reviews of an Android app come from Play Console: open Download reports, then Reviews, and download a month as CSV (several months can go in one zip). Imported with source `google_play_reviews`, the report gets a "Google Play reviews (imported)" section: reviews per month, the average stars of those reviews, how many have a reply, and the newest 1- and 2-star reviews still without one, with a link to each in Play Console. What reviewers wrote is not kept, and the average is not the rating Google Play shows.

Search on YouTube comes from YouTube Studio: open Analytics, Advanced mode, the Traffic source tab, and use "Export current view" (`youtube_traffic_sources`); then click YouTube search and export again for the search terms (`youtube_search_terms`). The report gets a "Search on YouTube (imported)" section: the share of views that came from YouTube's search and the terms people searched for before they watched. YouTube exports at most 500 rows, and Seekwide sends no request to YouTube.

Search on other social platforms is opt-in. No platform exports the searches that led people to a post, so you copy the terms TikTok, Instagram, Facebook, Pinterest and the others show in their analytics into a table, `Platform,Search term,Views,Share (%)` (Views and Share optional), as CSV or Excel, and import it as `social_search_terms`, with the dates it covers. The platforms you choose are saved in the profile (`social_platforms`); without them the commands do not offer it. The report gets a "Search on social platforms (entered by the user)" section, by platform. Seekwide sends no request to any of them. See [docs/IMPORTS.md](docs/IMPORTS.md).

Reach on TikTok, X and Instagram comes from their analytics exports: TikTok Studio's Overview download (the zip as downloaded; `tiktok_overview`), X's content export (`x_post_analytics`, from an interface in Turkish for now) and the Instagram content export of Meta Business Suite (Insights, Content, Export data, with Data view "Lifetime" and Content level "Post"; `instagram_content`, from an interface in Turkish for now). The report gets a "Reach on social platforms (imported)" section: TikTok's views and profile views by month, X's impressions, profile visits and URL clicks with the posts that got the most clicks, and Instagram's views, reach, likes, comments, shares, saves and follows, by type (reel, loop, image), with the posts that got the most views. None of these exports holds search terms, so this is reach, not search. The text of the posts, the captions and the account's name are not stored.

## Server logs

Which AI crawlers really asked your server for pages is in its access logs, not in robots.txt. `/seekwide:ai` asks whether you can copy them into the project folder; it then reads them on your machine with `log_import`.

- **Read:** Apache and nginx access logs in the Common Log Format or the combined format (the default of both), plain or gzip, up to 20 files and 10 million lines per import. JSON logs and CDN exports are not read yet.
- **Kept:** for each AI crawler Seekwide knows, the requests, the requests for robots.txt, the status classes, the first and last day and the 10 most requested paths, in `.seekwide/imports/server_logs.json`. No client address, query string, referrer or time of day is kept.
- **Shown:** an "AI crawlers in the server logs (imported)" section in the report, with what robots.txt told each crawler in the audit. A crawler that robots.txt keeps out and that still asked for pages is pointed out.
- **A claim, not a proof:** a request is counted for the crawler its user agent names, and anyone can send any user agent. To verify one, compare the client addresses with the list the vendor publishes; Seekwide does not download those lists.

## Files it writes

Run audits from the folder that belongs to the site. An agency keeps one folder per client.

```
.seekwide/
  .gitignore              keeps audit data out of git
  profile.json            from /seekwide:setup
  plan.json               the work plan: findings you chose to fix and their status
  runs/index.json         audit history
  runs/<run-id>/findings.json
  runs/<run-id>/report.md
  runs/<run-id>/report.html
  imports/google_search_console.json   an imported Search Console export
  imports/bing_webmaster_tools.json    an imported Bing export
```

Crawl results are cached in the plugin's data directory, each with the Core Web Vitals measured for it, and can be deleted at any time. So is the copy of Wordfence Intelligence's vulnerability feed (`wordfence/feed.json`, the fields the checks use, kept 24 hours) and, after Wordfence asked to wait, the time until which nothing is sent (`wordfence/wait.json`); neither holds the key.

That is all the plugin's own server writes. Apart from that `.seekwide/` folder inside the project folder, it never creates or changes a file of your project. The changes `/seekwide:fix` makes are made by Claude with Claude Code's file tools, after you approved each diff.

## Network and data

Seekwide has no telemetry and no backend. This is everything it sends or fetches:

| Where | What | When |
|---|---|---|
| The site you audit | HTTP requests for pages, `robots.txt` and XML sitemaps, and, for a file that one of its redirects leads to, a `HEAD` request (then a `GET` that reads at most 16 KB when the HEAD fails or answers with an error status), with the user agent `seekwide/<version> (+https://github.com/omerbatutandogan/seekwide)`. If the start URL redirects to another host, that host becomes the site. | Every audit |
| Sites the audited site links to | The `robots.txt` of each site, then a `HEAD` request for the link, and a `GET` when the HEAD fails or answers with an error status. At most 50 links are checked, taken in turn from each linked site and each page, each through at most 5 redirects, one request per site at a time and at least a second apart (longer when its robots.txt sets a crawl-delay). A redirect step gets the same requests, and only when the robots.txt of the site it leads to allows it. This also covers the destination of a redirect that leaves the audited site. Links to Google Play and social platforms are not checked (below). | Audits that include the `links` module |
| Hosts that serve the audited pages' images (the site itself, or a CDN) | The `robots.txt` of each host, then for each image a `HEAD` request that says AVIF and WebP are accepted, and a `GET` for its first byte (`Range: bytes=0-0`, reading at most 1 KiB) when the HEAD fails, answers with an error status or gives no size. At most 50 images per audit, each through at most 5 redirects, one request per host at the crawl's rate (one a second by default; slower when the host's robots.txt asks), also across parallel audits and crawls, after the external link check and never at the same time, and nothing new after 90 seconds. A tracking pixel, video files and images on Google Play or social platforms are never requested. | Audits that include the `media` module, except when the site challenged or rate-limited the crawler (then nothing on its own hosts: its domain, `www`, subdomains and other ports). For a site on your own machine only images on its own address are requested |
| Hosts that serve the audited pages' sharing images (`og:image`, else `twitter:image`) | The `robots.txt` of each host, then one `GET` per image with `Range: bytes=0-65535` that reads at most the first 64 KiB (enough for its pixel size), through at most 5 redirects, one request per host at the crawl's rate, also across parallel audits and crawls. At most 20 images per audit, one per page in crawl order, after the image files of the `media` module, and nothing new after 90 seconds. No image is downloaded whole. | Audits that include the `smo` module, except when the site challenged or rate-limited the crawler (then nothing on its own hosts). For a site on your own machine only images on its own address are requested |
| The audited site's `/llms.txt` | One `GET` after its `robots.txt` (a file it disallows is never requested), reading at most 256 KiB; a redirect is followed on the site's own host and port, at most 3 steps. Only the file's title line, its number of links and its size are kept, never its text | Audits that include the `ai` module, unless the site refused the crawler. For a site on your own machine only that address is asked |
| The audited site's app association files | One `GET` each for `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json`, after its `robots.txt`, reading at most 1 MiB; a redirect is followed on the site's own host and port, at most 3 steps, to see whether the file is behind it | Audits that include the `aso` module, for a site that is not on your own machine and did not refuse the crawler |
| Google PageSpeed Insights API (`pagespeedonline.googleapis.com`) | The URL of each page whose Core Web Vitals are measured: 3 pages with `/seekwide:basic`, 5 with `/seekwide:seo` and `/seekwide:all`, never more than 10. One request per page, with your Google API key when one is set. Google then loads those pages itself to test them. With the `cro` module the same request also asks for the `ACCESSIBILITY` and `BEST_PRACTICES` categories; an audit without the `cro` module sends the request as before. What the two categories add to the time of a test was not measured with a real key for this version (`scripts/psi-categories.js` measures it), which is why they are asked for only with the `cro` module. | Audits that include the `seo` or `cro` module, unless you pass `--no-cwv`, the site is on your own machine, or the Google API key that is set cannot be used. Once per crawl: another audit of the same crawl reuses the numbers, which never change once stored. A `cro` audit of a crawl measured before without the two categories (the order `seo`, then `cro`) sends one more request per tested page that asks only for `ACCESSIBILITY` and `BEST_PRACTICES`; the stored values stay as they are and the Chrome UX Report is not asked again. As with a measurement, a top-up that brought no audit is not kept, so the next `cro` audit of the crawl asks again, and one that brought audits for some of the pages is kept as it is and not asked again |
| Google Chrome UX Report API (`chromeuxreport.googleapis.com`) | The origin of the site and the URLs of the same pages, one request each (4 with `/seekwide:basic`, 6 with `/seekwide:seo` and `/seekwide:all`, never more than 11), with your Google API key | The same audits, and only when a Google API key is set |
| Google Chrome UX Report API, ad metrics | The origin of the site only, in one request of its own asking for the four experimental ad metrics, with your Google API key; never retried, and never part of the Core Web Vitals request | Audits that include the `sxo` module, only when a usable Google API key is set, unless you pass `--no-cwv` or the site is on your own machine |
| The audited site's WordPress plugin and theme files | One `GET` each for `/wp-content/plugins/<slug>/readme.txt` and `/wp-content/themes/<slug>/style.css`, after its `robots.txt` (a file it disallows is never requested), reading at most the first 8 KiB, for up to 30 plugins and themes whose files the crawled pages load from the site itself; one request at a time at the crawl's rate, with the crawler's user agent; a redirect is followed on the site's own host only, at most 3 steps. Only the version is kept | Audits that include the `security` module, for a site whose pages show WordPress, when a Wordfence API key is set and the feed could be loaded, unless you pass `check_wordpress_versions: false` or the site refused the crawler. For a site on your own machine only that address is asked |
| Wordfence Intelligence (`www.wordfence.com`) | One `GET` of the v3 production vulnerability feed (`/api/intelligence/v3/vulnerabilities/production`), with your Wordfence API key in the `Authorization` header. The request names nothing of the audited site; the feed is downloaded whole and matched on your machine. No redirect is followed, and the download is never retried: after a 429 or 503 nothing is sent before the time Wordfence names (an hour when a 429 names none) | Audits that include the `security` module, for a site whose pages show WordPress, when a Wordfence API key is set, at most once a day: a copy younger than 24 hours is reused |
| Anthropic | Tool results that Claude reads during the session: scores, findings, Core Web Vitals values, short page excerpts when Claude drafts a suggestion, and from an imported search export its totals, top pages and top 10 queries, and the top 20 keywords of a keyword research import | Every audit, as part of your Claude Code session |

The `security` module adds the two WordPress rows; its other checks read the pages the crawl already fetched. The `media` module adds the row on image hosts, the `smo` module the row on sharing images, the `aso` module the row on app files, and the `ai` module the row on `/llms.txt`; the `cro` module adds two categories to the PageSpeed Insights request and nothing else (it reads the forms the crawl fetched and never requests a form's action address), and the `sxo` module the Chrome UX Report row on ad metrics; the `aso` module reads the apps and the `ai` module the AI policy you declared in the project profile, on your machine. What robots.txt tells AI crawlers is read from the file the crawl fetched anyway: no AI vendor, search engine or IP list is contacted, and the crawler data ships with the plugin. An import of [Search Console or Bing data](#search-console-and-bing-data) adds nothing either: it reads a file in the project folder and sends no request. The totals and the pages' clicks and impressions it returns, and the report section built from them, become part of your Claude session like the rest of the audit.

**Never contacted:** Google Play and social platforms (Facebook, Messenger, Instagram, Threads, WhatsApp, X, LinkedIn, Pinterest, TikTok, YouTube, Telegram, Discord, Snapchat, Reddit, Tumblr, VK and Bluesky, with their short-link and image hosts; the list is `util/off-limits.js`). No check sends them a request, not even for their robots.txt, and no redirect that leads there is followed, a robots.txt's included; Play's image host and short links count as Google Play. A crawl refuses to start at such an address and stops when its start URL redirects there. Links and images there are counted in the run and named in the report, by platform, as not checked, by rule.

Nothing else leaves your machine. What Claude reads is covered by the terms of your Claude account. If you audit a client's site, the findings and page excerpts become part of your Claude session.

The Google API key is sent to those two Google APIs only, in a request header and never in a URL. It is not written to `.seekwide/`, to the crawl cache or to a log. The tools that Claude calls are not given the key and return nothing that contains it, so Claude never sees it. A site on your own machine or on a private network address is never named to Google.

The Wordfence API key is handled the same way: it is sent only to `www.wordfence.com`, in the `Authorization` header of the feed's download and never in a URL, and it is not written to `.seekwide/`, to the plugin's data folder or to a log. No tool is given it and no tool result contains it.

`/seekwide:fix` sends nothing anywhere new either. Its plan is made from the saved run and from what repo mode reads of the project (file names, `package.json`, the text of `next.config`); the source files Claude reads to write a change, and the diffs it shows, are part of your Claude session like any file Claude reads. The deployed address you give for canonical links and sitemaps is written into your files and used to interpret the local crawl; the audit does not contact it.

Repo mode sends nothing anywhere new. It reads file names in the project folder, `package.json`, and the HTML files that were served as pages, all on your machine. The file paths it finds (relative to the project folder) and the text of the project's `dev` script become part of the tool results that Claude reads, like the rest of the audit. The local server is started by Claude Code, with your approval, not by the plugin.

Pages, sitemaps and redirect targets on other hosts are never fetched during the crawl. The one exception is a `robots.txt` that redirects to another host: it is read from there, as search engines do. An audit of a site on your own machine does not make that exception: it requests nothing outside the local address. Seekwide refuses to connect to private network addresses, and to `localhost` unless that is the site you asked it to audit.

## Settings

All four are optional. In Claude Code, run `/plugin`, pick Seekwide on the Installed tab and choose "Configure options". In Claude Desktop they are the extension's settings. In other clients they are environment variables, `SEEKWIDE_REPORT_BRAND`, `SEEKWIDE_REPORT_LOGO`, `SEEKWIDE_GOOGLE_API_KEY` and `SEEKWIDE_WORDFENCE_API_KEY` ([docs/OTHER-CLIENTS.md](docs/OTHER-CLIENTS.md#what-every-setup-needs)).

| Setting | Meaning |
|---|---|
| Report brand name | Shown as "Prepared by" on reports |
| Report logo file | Absolute path to a PNG, JPEG, WebP or SVG of 200 KB or less |
| Google API key | Lets audits measure [Core Web Vitals](#core-web-vitals). Kept in your system's secure storage |
| Wordfence API key | Lets audits compare WordPress, its plugins and its themes with Wordfence Intelligence's vulnerability feed ([Security signals](#security-signals)). Free with a wordfence.com account (Account → Integrations). Kept in your system's secure storage |

A project profile (`/seekwide:setup`) overrides them for one client.

## Roadmap

Three items, in the order they are worked on:

1. **Built.** E-E-A-T, international, local, programmatic pages. First-party AI evidence: server logs and the AI reports of Search Console and Bing are imported since 0.4.0; the entity and agent readiness checks since 0.5.0. International (hreflang) and local business checks are in since 0.6.0; near-duplicate template pages and article authorship since 0.7.0.
2. **Built in part.** Click-through by position and backlinks from Search Console's Links report are in since 0.8.0; Play reviews and YouTube search since 0.9.0; the searches of Search Console exports, checks of whether pages use their words, and keyword research from Bing Webmaster Tools and Google Trends since 0.24.0. Planned and not built yet: Google Ads Keyword Planner and Ahrefs or Semrush keyword exports, App Store Connect data and Play's statistics and store performance (each waiting for a real export), and the platforms' own exports for social search beyond YouTube (a table you fill in from their analytics is read since 0.13.0; each export waits for a real download). Measured AI visibility through a paid AI API was added in 0.17.0 and removed in 0.18.0: Seekwide calls no API that bills you.
3. **Built.** WordPress core, plugin and theme vulnerabilities, from Wordfence Intelligence's feed with your own free key, matched on your machine, since 0.19.0.

Seekwide will never pretend to be a search engine's crawler to look for cloaking.

## Development

Only [`plugin/`](plugin) is installed on a user's machine: the server, the skills, the references, the manifest and the lockfile. The tests, fixtures, evals, docs and scripts stay at the root of the repository and are not shipped. The runtime dependencies are installed in `plugin/`; the root `package.json` only holds the scripts.

```bash
npm ci --ignore-scripts --prefix plugin
```

```bash
npm test
```

```bash
claude plugin validate . --strict
```

```bash
claude plugin validate plugin --strict --profile directory
```

```bash
node scripts/check-directory-rules.js
```

`npm run check` runs every check CI runs. CI runs the tests on Linux, macOS and Windows with Node.js 22 and 26; the type check, the generated docs, the directory rules and `claude plugin validate` run on Linux.

The skill flows (asking before a dev server starts, stopping it, showing diffs before a fix, the wording of suggestions, blocked crawls and security findings) are covered by an eval suite under [`evals/`](evals/README.md), run with `claude plugin eval`. It drives a real Claude session, so it costs tokens and is not part of CI.

The sample reports and the pictures in [`docs/images/`](docs/images) come from [`fixtures/sample-site`](fixtures/sample-site). To audit it yourself, serve that folder with `python3 -m http.server 8000 --bind 127.0.0.1` from inside it and run `/seekwide:all http://localhost:8000/` there, telling Claude that the site is deployed at `https://www.harbor-coffee.example` so that it passes that address to the crawl and to the fixes; without it the crawl reads the home page's canonical link as another site, and the counts differ from the sample's. The report was branded with `docs/images/example-agency-logo.svg` and the name "Example Agency", set in the project profile; a logo the profile names has to be inside the project folder, so a copy of the file was put there. `https://www.harbor-coffee.example` is a name under the `.example` top-level domain, which is reserved for documentation and belongs to no one.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) describes the modules and their contracts. [docs/CHECKS-SPEC.md](docs/CHECKS-SPEC.md) specifies every check. See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

[MIT](LICENSE)

`plugin/server/data/public-suffixes.txt` is a compact copy of the [Public Suffix List](https://publicsuffix.org/) and stays under the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/), as its header says.
