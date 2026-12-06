<!-- Open this pull request into `dev`, not `main` (CONTRIBUTING.md, "Branches and pull requests"). -->

## What changes and why

<!-- A few sentences. For a wrong finding, link the issue. -->

## If this adds or changes a check

- [ ] The rule is in `docs/CHECKS-SPEC.md` first: unit, when it fails, severity, weight, confidence, what it needs.
- [ ] It rests on an official page, named in the spec's reference list, and `last_verified` is the date I read it. Page and date: <!-- URL, YYYY-MM-DD -->
- [ ] Tests cover a failing case, a passing case and a case the check does not apply to.
- [ ] `node scripts/gen-checks-doc.js` was run and `docs/checks.md` is committed.
- [ ] `RULES_VERSION` in `plugin/server/src/config.js` is raised if an existing check now reports something different.

## For every pull request

- [ ] `npm run check` passes (at least `npm test`, if Claude Code is not on your `PATH`).
- [ ] No stubs, `TODO` comments, skipped tests or new runtime dependencies.
