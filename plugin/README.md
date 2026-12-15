# Seekwide

Site audits you can re-run and trust: scripted SEO, Core Web Vitals, links, signs of a hacked site, images and video, social sharing previews, app links, AI access and readiness, forms and contact paths and the search experience, with evidence for every finding, repeatable scores, a client-ready report and, in Claude Code, fixes verified by a second audit.

Seekwide runs in Claude Code as a plugin, in Claude Desktop as an extension, and in other MCP clients (VS Code, Gemini CLI, Cursor, OpenAI Codex) from this npm package: its server is a stdio MCP server that any of them can start. This folder is the plugin as Claude Code installs it and the `seekwide` package on npm. The full documentation is in the [repository](https://github.com/omerbatutandogan/seekwide); the links are at the end.

## Install in Claude Code

You need Claude Code, and Node.js 22 or later with npm on your `PATH` (the plugin's server runs with `node`). In Claude Code, add the repository as a plugin marketplace, then install the plugin from it:

```
/plugin marketplace add omerbatutandogan/seekwide
```

```
/plugin install seekwide@seekwide
```

Start a new Claude Code session, then audit a site:

```
/seekwide:basic https://www.your-site.com
```

## Use it in another MCP client

The npm package starts the same server with `npx`. It is on npm from 0.23.0; for 0.22.0 and older, [run it from a clone](https://github.com/omerbatutandogan/seekwide/blob/main/docs/OTHER-CLIENTS.md#run-from-a-clone-instead). It needs Node.js 22 or later. Outside Claude Code the server has no default folder, so set `SEEKWIDE_PROJECT_DIR` to the absolute path of the folder that should hold the site's `.seekwide/` data (profile, plan, runs and reports). The optional keys go in as `SEEKWIDE_GOOGLE_API_KEY` (Core Web Vitals) and `SEEKWIDE_WORDFENCE_API_KEY` (WordPress vulnerabilities). For example, in Claude Desktop's `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "seekwide": {
      "command": "npx",
      "args": ["-y", "seekwide@0.24.0"],
      "env": { "SEEKWIDE_PROJECT_DIR": "/path/to/your/site-project" }
    }
  }
}
```

The setup for VS Code, Gemini CLI, OpenAI Codex and Cursor, what works in each (the audit panel, the workflows as prompts) and how to update the pinned version are in [docs/OTHER-CLIENTS.md](https://github.com/omerbatutandogan/seekwide/blob/main/docs/OTHER-CLIENTS.md). The `fix` workflow and audits of a project in its own folder need Claude Code.

## Commands

In Claude Code:

| Command | What it does |
|---|---|
| `/seekwide:start [url]` | Guided start: asks about your goals, platform and data, proposes an audit plan, runs it after your yes and walks you through the findings with next steps |
| `/seekwide:explain [check-id or page]` | Explain a finding from the rule behind it: why it matters, how much it counts, the official source, how to fix it in your platform |
| `/seekwide:plan [check-id or page] [--check-again]` | Work through your fix list one item at a time: step-by-step help in your platform, the status you give each item, then a new audit that measures which items closed and a table of progress across audits; also suggests what to write next for searches no page is about |
| `/seekwide:basic [url]` | Quick SEO and link audit |
| `/seekwide:seo [url]` | Technical and on-page SEO audit, with suggested titles and descriptions |
| `/seekwide:links [url]` | Link audit, including external links |
| `/seekwide:security [url]` | Signs that the site was hacked or misused, and the security headers of its start page |
| `/seekwide:media [url]` | Images and video: alt text, sizes, formats, broken files, robots.txt for Google, captions and video structured data |
| `/seekwide:smo [url]` | Social sharing previews: Open Graph tags, where they stand in the HTML, the sharing image's size and weight, and robots.txt for Meta's preview crawler |
| `/seekwide:aso [url]` | The site's side of its apps: the Smart App Banner, and the association files for iOS universal links and Android App Links |
| `/seekwide:ai [url]` | AI access and readiness: which AI crawlers robots.txt lets in and what their own groups leave out, training preferences, snippet controls for AI answers, content in the served HTML, Organization markup, button names for agents, and `/llms.txt` as information; a count, never a score |
| `/seekwide:cro [url]` | Forms and contact paths: field names, autofill, input types, blocked pasting, forms that send over http, tel and mailto links, tap targets; markup only, no form is ever submitted |
| `/seekwide:sxo [url]` | Search experience: titles Google is likely to rewrite, zooming on a phone, redirects to a consent page, with the SEO module's titles, HTTPS and Core Web Vitals |
| `/seekwide:all [url]` | Every installed module in one report |
| `/seekwide:fix [run-id]` | Fix metadata, internal-link and image-markup findings of an audit of the project in this folder, with your approval for each change, then audit again to verify |
| `/seekwide:report [run-id]` | Rebuild a report, brand it, or compare two audits |
| `/seekwide:setup [url]` | Save a project profile (with the apps and the AI policy) and report branding |

Exports you download yourself add search data to the report: Search Console and Bing Webmaster Tools performance (with the searches people made, and whether each page uses their words), Bing's Keyword Research and Google Trends' related searches. Seekwide reads only the file; it needs no account connection. How to download each is in [the repository's README](https://github.com/omerbatutandogan/seekwide#search-console-and-bing-data).

## Settings

All four are optional. Set them in Claude Code: run `/plugin`, pick Seekwide on the Installed tab and choose "Configure options".

| Setting | Meaning |
|---|---|
| Report brand name | Shown as "Prepared by" on reports |
| Report logo file | Absolute path to a PNG, JPEG, WebP or SVG of 200 KB or less |
| Google API key | Lets audits measure Core Web Vitals. Kept in your system's secure storage |
| Wordfence API key | Lets audits compare WordPress, its plugins and its themes with Wordfence Intelligence's vulnerability feed. Free with a wordfence.com account (Account → Integrations). Kept in your system's secure storage |

## What it sends where

Seekwide has no telemetry and no backend. In short (the [full table](https://github.com/omerbatutandogan/seekwide#network-and-data) in the repository's README gives every request, its limits and its exceptions):

- **The site you audit:** requests for pages, `robots.txt` and XML sitemaps, about one per second, with the user agent `seekwide/<version> (+https://github.com/omerbatutandogan/seekwide)`. It obeys robots.txt and never gets past a block.
- **Sites the audited site links to, and the hosts of its images:** the `robots.txt` of each, then a `HEAD` request (a `GET` when the `HEAD` fails or answers with an error status) for at most 50 links and 50 images, in the audits that include the `links` and `media` modules; and for at most 20 sharing images (`og:image`) one `GET` of at most their first 64 KiB, with the `smo` module.
- **The audited site's app files:** `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json`, one `GET` each after robots.txt, with the `aso` module.
- **The audited site's `/llms.txt`:** one `GET` after robots.txt, with the `ai` module; only its title line and number of links are kept. What robots.txt tells AI crawlers is read from the file the crawl fetched anyway: no AI vendor is ever contacted, and Seekwide never pretends to be an AI crawler. The crawler data ships with the plugin (`references/ai-bots.md`).
- **The audited site's WordPress plugin and theme files, and Wordfence:** on a WordPress site with a Wordfence API key set, the `security` module downloads Wordfence Intelligence's vulnerability feed from `www.wordfence.com` at most once a day (the key in a request header; nothing about the site is sent) and reads the first 8 KiB of the `readme.txt` or `style.css` of up to 30 plugins and themes the pages load from the site itself, one `GET` each after robots.txt. The versions are compared on your machine.
- **Never:** Google Play and social platforms (Facebook, Instagram, X, LinkedIn, Pinterest, TikTok, YouTube, Telegram, Discord and others), not even their robots.txt. Links and images there are listed as not checked.
- **Google PageSpeed Insights and Chrome UX Report APIs:** the URLs of the pages whose Core Web Vitals are measured (3 with `/seekwide:basic`, 5 with `/seekwide:seo` and `/seekwide:all`, never more than 10), and with a Google API key also the site's origin, unless you pass `--no-cwv` or the site is on your own machine. With the `cro` module (`/seekwide:cro`, `/seekwide:all`) the same PageSpeed Insights request also asks for the accessibility and best-practices categories; with the `sxo` module (`/seekwide:sxo`, `/seekwide:all`) and a key, one more Chrome UX Report request names the site's origin to ask for its experimental ad metrics. No form of the audited site is ever submitted, and no form's action address is requested. The key is sent to these two APIs only, in a request header, never in a URL.
- **Anthropic:** the tool results that Claude reads during your session: scores, findings, Core Web Vitals values and short page excerpts. When you audit a project in its folder, the file paths it finds and the text of its `dev` script are part of those results, and with `/seekwide:fix` the source files Claude reads and the diffs it shows are part of your session like any file Claude reads. When you import a Search Console or Bing export (a file in the project folder; no request is sent), its totals and the pages' clicks and impressions are part of those results too.

## More

- [Full README](https://github.com/omerbatutandogan/seekwide/blob/main/README.md): install, a sample report, how the scores work, the list of checks and every network request in detail.
- [SECURITY.md](https://github.com/omerbatutandogan/seekwide/blob/main/SECURITY.md): what the plugin protects against and how to report a vulnerability.
- [CHANGELOG.md](https://github.com/omerbatutandogan/seekwide/blob/main/CHANGELOG.md): what changed in each release.

[MIT license](LICENSE). `server/data/public-suffixes.txt` is a compact copy of the [Public Suffix List](https://publicsuffix.org/) and stays under the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/), as its header says.
