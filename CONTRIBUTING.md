# Contributing

Thanks for helping. Seekwide's value is that its findings can be trusted, so contributions are judged mostly on that.

## Before you start

- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the modules fit together and the coding and testing rules.
- Read [docs/CHECKS-SPEC.md](docs/CHECKS-SPEC.md) before touching a check.
- Know where things live: only [`plugin/`](plugin) ships to users (the server, skills, references, manifest and lockfile). The tests, fixtures, evals, docs and scripts stay at the root of the repository and are not installed. Install the plugin's dependencies in `plugin/`, not at the root:

```bash
npm ci --ignore-scripts --prefix plugin
```

## Branches and pull requests

Work goes through `dev` before it reaches `main`:

1. Branch from `dev`.
2. Open the pull request into `dev`.
3. A later pull request takes `dev` into `main`. `main` is protected, and the owner merges both kinds of pull request.

A release is tagged on `main` (`vX.Y.Z`) right after the merge that brings it there. CI runs on every pull request and on pushes to `dev` and `main`.

## Releasing

The owner releases; nothing here runs without them. A release is a version of the plugin and of the npm package `seekwide`, which are built from the same `plugin/` folder.

1. On a branch from `dev`: date the `## Unreleased` heading of `CHANGELOG.md`, raise the version in `plugin/package.json`, `plugin/package-lock.json` (its two `version` fields) and `plugin/.claude-plugin/plugin.json` to the same number, and change the pinned `seekwide@X.Y.Z` in `README.md`, `docs/OTHER-CLIENTS.md` and `plugin/README.md` to it. `node scripts/check-directory-rules.js` and `test/package/npm-pack.test.js` fail when these differ.
2. Merge it into `dev`, then `dev` into `main`.
3. Create the tag and the GitHub release together, so the workflows find the release with its notes: Releases, "Draft a new release", a new tag `vX.Y.Z` on `main`, the changelog's notes; or `gh release create vX.Y.Z --target main --notes-file <notes>`. Do not push the tag on its own first. For the first release with the npm package, do steps 1 to 3 of "The npm package" below before this step.
4. The tag starts two workflows. `.github/workflows/release-assets.yml` builds the Claude Desktop extension, checks it (`npm run test:mcpb`) and attaches `seekwide-X.Y.Z.mcpb` to the tag's release; if the tag has no release yet, it creates one whose notes point to the changelog, for you to edit. `.github/workflows/publish-npm.yml` checks that the tag is `v` plus the version in `plugin/package.json` and that the tagged commit is on `main`, installs and runs the tests, and publishes `plugin/` with `npm publish --provenance --access public`. It skips the publish, with a notice, when that version is already on npm.
5. Check the release page for the `.mcpb`, and the package: `npm view seekwide version` shows the new version, and the version's page on npmjs.com shows a provenance section that names this repository, the commit and the workflow run. `npm audit signatures`, run in a project that installed it, checks the provenance and the registry's signatures.

### The Claude Desktop extension

Install the tool that packs it once, exactly as `desktop/package-lock.json` locks it: `npm ci --ignore-scripts` in `desktop/`. Then `npm run build:mcpb` builds `dist/seekwide-<version>.mcpb` (the folder is git-ignored) with `scripts/build-mcpb.js`: it copies the npm package's files (plugin/package.json's `files`) into a temporary folder, installs `parse5` there from `plugin/package-lock.json`, writes `manifest.json` from the template `desktop/manifest.json` with the version and the server's tool list, and validates and packs it with that `@anthropic-ai/mcpb`. It needs Node.js 22 or later and the npm registry, or npm's cache, for the installs. `npm run test:mcpb` builds it again in a temporary folder and checks it; CI runs it on every pull request, and the release workflow before it uploads. The bundle is not signed (`mcpb sign` needs a code-signing certificate). To try a build, open the `.mcpb` in Claude Desktop; remove an older Seekwide extension first.

### The npm package

The workflow uses npm's trusted publishing: npmjs.com trusts this repository's `publish-npm.yml`, and the workflow proves that it is that file with GitHub's OpenID Connect token, so no npm token is kept in the repository's secrets. A trusted publisher is set in the settings of a package that exists, so the first version is published by hand, once:

1. On your own machine, signed in to npm (`npm login`, with two-factor authentication), in a fresh clone at the release commit on `main` (a clone, because `files` names whole folders and any untracked file in them would be published; `npm pack --dry-run` in `plugin/` lists what goes): `npm publish --access public` in `plugin/`. npm asks for a one-time password. This version has no provenance; the ones the workflow publishes do.
2. On npmjs.com, open the package's Settings, "Trusted Publisher", choose GitHub Actions and enter the owner `omerbatutandogan`, the repository `seekwide` and the workflow file `publish-npm.yml`; leave the environment empty.
3. In the same Settings, under "Publishing access", choose to require two-factor authentication and disallow tokens. The workflow keeps working, since trusted publishing uses no token.
4. Create the tag and the release (step 3 of the list above). The workflow finds the version already on npm and stops there; the next release is published by it.

npm's trusted publishing needs npm 11.5.1 or later and Node.js 22.14.0 or later; the workflow installs npm 11.21.3. Provenance is made only for a public repository on GitHub-hosted runners, which this is. A package can have one trusted publisher at a time. (npm's documentation on trusted publishing and provenance, read on 2026-12-11.)

## Reporting a wrong finding

A finding that is wrong on your site is the most useful report you can send. Open an issue (the "Wrong finding" form asks for these) with:

- the check id (for example `seo.canonical.multiple`),
- the URL, or the HTML and response headers of the page,
- what Seekwide reported and why it is wrong.

A confirmed false finding gets a regression test from your example.

### An example, from report to fix

A review of real sites on 2026-12-03 found a wrong `links.internal.redirect` finding (rule set 0.2.7, `CHANGELOG.md` 0.13.0). The sites are not named in the changelog or the test.

1. The report. Check id `links.internal.redirect`: 49 findings, one per page, for the link `/customer_authentication/redirect?locale=en`. The finding was `likely`, and its detail said the site can mean a temporary redirect (a login, a region, a cart). The response headers, which the form asks for on a redirect: a `302` whose `Location` is the account page on the store platform's own host, with no return parameter. Why it is wrong: this is the store's account link, and the link is right.
2. The judgement. The note for the check in `docs/CHECKS-SPEC.md` says a temporary redirect (302, 303 or 307) is often meant, so its finding is `likely`, and a login that sends the visitor back is not a unit. This redirect leaves the site and has no return parameter, so the rule did not cover it.
3. The test. `a temporary redirect that leaves the site for a sign-on page is not a unit (review of real sites, 2026-12-03)` in `test/checks/links/redirect-temporary.test.js` builds that redirect with `makeRedirect` and checks that it is left out of the units. A permanent redirect off the site and a sign-on page on the site without a return parameter still fail.
4. The change. A temporary redirect that leaves the site and ends at a sign-on page is no longer a unit: `endsAtSignOn` in `plugin/server/src/checks/links/internal.js` asks `namesSignOn` in `plugin/server/src/util/sign-on.js` about the final path. The spec has a new sentence for it, and `RULES_VERSION` was raised to 0.2.7 because the check reports differently.

## Adding or changing a check

1. Describe the rule in `docs/CHECKS-SPEC.md` first: what a unit is, when it fails, severity, weight, confidence, what it needs, and the official documentation it rests on.
2. Implement it in `plugin/server/src/checks/<module>/`. A check is a pure function of the crawl data: no network, no clock, no randomness.
3. Add a test for a failing case, a passing case, and a case the check does not apply to.
4. Set `last_verified` to the date you read the documentation.
5. Run `node scripts/gen-checks-doc.js` to update `docs/checks.md`.
6. Bump `RULES_VERSION` in `plugin/server/src/config.js` when an existing check changes what it reports.

Rules of thumb without an official source can only be `info` checks with weight 0.

## Your first contribution

The smallest change that helps is a check. This walks through one that exists, `seo.html.lang_missing` (a page whose `<html>` has no `lang` attribute), because a new check has the same parts: a spec row, a definition, a test and a generated line in `docs/checks.md`. For something to work on, see the issues labelled [good first issue](https://github.com/omerbatutandogan/seekwide/labels/good%20first%20issue) and say in the issue that you take it. A rule you will not write yourself goes in the "New check proposal" form. If a rule needs data the crawl does not record yet, open an issue before you write code.

Install the plugin's dependencies once (see "Before you start") and branch from `dev`.

1. The spec row. Find the rule:

   ```bash
   grep -n "seo.html.lang_missing" docs/CHECKS-SPEC.md
   ```

   The row gives the unit (every html page), when it fails (`html_lang` is null), severity and weight (`low / 1`), confidence (`confirmed`) and the key of its official page (`LANG`). The reference list at the end of the file gives the URL of that key and the date the page was read. For a new check, read the official page first, write the row, and add the page and the date to the list.

2. The definition. It is `langMissing` in `plugin/server/src/checks/seo/html.js`. `...SEO` supplies the module, the engine and `last_verified`; `doc_ref: DOCS.LANG` names the page (the URLs are in `common.js` next to it); `run(ctx)` returns one result per unit, `pass` or `fail` with the page's `url`, a `selector` and `evidence` (`observed`, `expected`), from fields of the page record such as `page.html_lang`. The checks of a new file are added to the list in `index.js` of the same folder. A check whose page you read on another day sets its own `last_verified`, as `article.js` there does.

3. The test. It is `seo.html.lang_missing fails html pages without a lang attribute` in `test/checks/seo/page.test.js`. `makePage` (`test/helpers/factories.js`) builds a crawled page, and `audit` (`test/checks/seo/helpers.js`) runs the check through the real engine and returns the `units` it looked at, the pages that `failed` and the `findings`. The test has a page that passes, one that fails and one the check does not apply to (a 404 is not an html page). Run it alone:

   ```bash
   node --test test/checks/seo/page.test.js
   ```

4. The numbers other files state. A new check in the seo module changes the ids, the table of severities and the `last_verified` dates in `test/checks/seo/index.test.js`, `checks_total` in `test/integration/audit.test.js` and the counts of checks in the README ("What it does today"). `npm test` names the tests that fail; the README is yours to update.

5. `docs/checks.md` is written from the definition (title, description, recommendation, documentation link, `last_verified`) and is never edited by hand:

   ```bash
   node scripts/gen-checks-doc.js
   ```

   Your check's row and the counts should be the only changes in `git diff docs/checks.md`. CI runs the same script with `--check`.

6. Run the checks (see "Checks to run"). `npm run check` runs all of them.

Then open the pull request into `dev` and fill in its template.

## Ground rules

- Scripted checks decide scores. Model judgment never does.
- The crawler stays polite and honest: it obeys robots.txt, identifies itself, and never tries to get past a block.
- No new runtime dependencies without a discussion first. The plugin installs on every user's machine.
- `plugin/LICENSE` is a copy of `LICENSE` and the versions in `plugin/package.json` and `plugin/.claude-plugin/plugin.json` are the same; `node scripts/check-directory-rules.js` fails when they are not.
- No stubs, `TODO` comments or skipped tests in a pull request.
- What Claude Code sees (the skills, the references, the tool descriptions and schemas, the server instructions and a few tool results) is compared with a snapshot by `test/claude-code-surface.test.js`. A change to it fails that test. When the change is meant, run `node scripts/claude-code-surface.js --write`, say so in the pull request, and expect the evals to be run again.
- Tests must not send requests outside `127.0.0.1`.

## Checks to run

One command runs every check CI runs, in order, and stops at the first that fails:

```bash
npm run check
```

It installs the plugin's dependencies in `plugin/` when they are missing, then runs the tests, the strict type check, the check that `docs/checks.md` matches the code, the plugin directory rules, `claude plugin validate` (the marketplace at the root, then `plugin/`) and `npm audit` (in `plugin/`). It needs Claude Code on your `PATH` and a connection to the npm registry. The same checks, one by one:

```bash
npm test
```

The code is plain JavaScript with JSDoc types, checked in strict mode. TypeScript is not a dependency of the plugin, so install it without saving (`npm run check` does this for you):

```bash
npm install --no-save --ignore-scripts typescript@7.0.2 @types/node@22.20.5
```

This runs in the repository root and writes only `node_modules/`, which is not committed.

```bash
npx tsc -p jsconfig.json
```

```bash
node scripts/gen-checks-doc.js --check
```

```bash
node scripts/check-directory-rules.js
```

```bash
claude plugin validate . --strict
```

```bash
claude plugin validate plugin --strict --profile directory
```

```bash
npm audit --omit=dev --prefix plugin
```

The TypeScript version is pinned in three places, which change together: here, `.github/workflows/ci.yml` and `scripts/check.js` (which fails when it and the workflow differ).

## Evals

The skill-flow evals in `evals/` run real Claude sessions and cost tokens; see [evals/README.md](evals/README.md). **Review a pull request's changes under `evals/` before you run them:** a case's `scaffold.sh` runs as a bash script on your machine, outside the eval sandbox, and its recorded transcripts are replayed into a session that may use Bash, Edit and Write.

## Updating the Public Suffix List

Which hosts belong to the audited site's organisation depends on a copy of the [Public Suffix List](https://publicsuffix.org/) in `plugin/server/data/public-suffixes.txt` (its version is on the file's `VERSION` line). To update it, download the list from the one address its maintainers ask for, regenerate the copy, and run the checks above:

```bash
curl -fsSL -o /tmp/public_suffix_list.dat https://publicsuffix.org/list/public_suffix_list.dat
```

```bash
node scripts/gen-public-suffixes.js /tmp/public_suffix_list.dat
```

A new copy can change what the checks report, so raise `RULES_VERSION` in `plugin/server/src/config.js` and name the list's version in `CHANGELOG.md`. The copy stays under the Mozilla Public License 2.0, as its header says.

Some hosting services give each customer a host of their own but are not on the list, which would make all their customers one site. They are kept in a hand list next to it, `TENANT_DOMAINS` in `plugin/server/src/util/public-suffix.js`. Add a domain there only with the service's own page that says each customer gets a host under it, quoted with its address and the date it was read in the comment above the list, and drop one that the Public Suffix List has taken in. The tests in `test/util/public-suffix.test.js` check that two customers of every listed domain are two sites; a change to the hand list also raises `RULES_VERSION`.

The codes an hreflang value may use are in `plugin/server/data/iso-codes.json`, written from the JSON files of Debian's [iso-codes](https://salsa.debian.org/iso-codes-team/iso-codes) package (on Debian or Ubuntu, `apt install iso-codes` puts them in `/usr/share/iso-codes/json`). Regenerate it with the package's version, then raise `RULES_VERSION` and update the counts in `test/checks/seo/hreflang.test.js`:

```bash
node scripts/gen-iso-codes.js /usr/share/iso-codes/json 4.16.0
```

The LocalBusiness types are in `plugin/server/data/local-business-types.json`, schema.org's LocalBusiness and every type below it. To update them for a new schema.org release, download its types file, regenerate, raise `RULES_VERSION` and update the count in `test/checks/seo/local.test.js`:

```bash
curl -fsSL -o /tmp/types.csv https://raw.githubusercontent.com/schemaorg/schemaorg/main/data/releases/30.1/schemaorg-current-https-types.csv
```

```bash
node scripts/gen-local-business-types.js /tmp/types.csv 30.1
```

