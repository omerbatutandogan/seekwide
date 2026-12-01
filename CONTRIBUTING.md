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

## Reporting a wrong finding

A finding that is wrong on your site is the most useful report you can send. Open an issue with:

- the check id (for example `seo.canonical.multiple`),
- the URL, or the HTML and response headers of the page,
- what Seekwide reported and why it is wrong.

A confirmed false finding gets a regression test from your example.

## Adding or changing a check

1. Describe the rule in `docs/CHECKS-SPEC.md` first: what a unit is, when it fails, severity, weight, confidence, what it needs, and the official documentation it rests on.
2. Implement it in `plugin/server/src/checks/<module>/`. A check is a pure function of the crawl data: no network, no clock, no randomness.
3. Add a test for a failing case, a passing case, and a case the check does not apply to.
4. Set `last_verified` to the date you read the documentation.
5. Run `node scripts/gen-checks-doc.js` to update `docs/checks.md`.
6. Bump `RULES_VERSION` in `plugin/server/src/config.js` when an existing check changes what it reports.

Rules of thumb without an official source can only be `info` checks with weight 0.

## Ground rules

- Scripted checks decide scores. Model judgment never does.
- The crawler stays polite and honest: it obeys robots.txt, identifies itself, and never tries to get past a block.
- No new runtime dependencies without a discussion first. The plugin installs on every user's machine.
- `plugin/LICENSE` is a copy of `LICENSE` and the versions in `plugin/package.json` and `plugin/.claude-plugin/plugin.json` are the same; `node scripts/check-directory-rules.js` fails when they are not.
- No stubs, `TODO` comments or skipped tests in a pull request.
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

