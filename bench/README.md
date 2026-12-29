# Benchmark

What the improvement loop measures. `node bench/run.js` prints progress to stderr and one JSON object as the last line of stdout: `primary` (0-100), `sub_scores`, `ok`, `violations` and the measured values in `raw`. It takes 75 to 95 seconds at a load average of 25 to 50, and minutes on a busier machine; `raw.load_average` tells how busy it was. `--write-reference <file>` keeps the values together with the list of the expectations that are right.

| Part | Weight | What it measures | 50 points | 100 points | Alone |
|---|---|---|---|---|---|
| accuracy | 60 % | expectations of the labelled cases (`cases/FORMAT.md`) that the audit gets wrong | as many as at the start | none | `node bench/accuracy.js --only html-lang` |
| speed | only guarded | processor instructions to crawl, check and report the 200 pages of `site.js` | as at the start | half | `node bench/speed.js` |
| coverage | 20 % | branches of `plugin/server/src` that the tests take | as at the start | 97 % | `node bench/coverage.js` |
| simplicity | 20 % | excess complexity, length and duplication, defined at the top of `simplicity.js` | as at the start | 60 % of it | `node bench/simplicity.js` |

Speed is guarded and not rewarded, because faster code hardly shortens an audit: a crawl of 200 pages pauses for 207 seconds between its requests, and the whole audit computes for about 8.

The start is `baseline.json`. In between, and below 50, the points lie on a straight line. Run alone, each part explains its number: the wrong expectations, the time per phase, the files with the most uncovered branches, the worst functions and duplicates.

## Gates

`primary` is 0 and the exit code 1 when one of these holds; `violations` names it.

- A test fails, is skipped or is a todo; there are fewer tests than in the reference; code hides from the coverage measurement.
- The type check, `scripts/gen-checks-doc.js --check` or `scripts/check-directory-rules.js` fails.
- A labelled case is broken, or an expectation that was right in the reference is wrong now.
- A part has fewer points than the reference, by more than its `tolerance` in `run.js`: 3 for speed (3 % more instructions) and half a point for coverage, both above what the same code varies by on a busy machine; a quarter of a point for simplicity (7 more branches in functions that are over the limit already); nothing for accuracy.

Tests that fail get one more run, alone, because a busy machine can push a test over its own time limit; `raw.retried_tests` lists them. The reference is the file given with `--reference`, or the baseline. Exit code 2 means that nothing was measured; stderr says why. Two runs never overlap: the second waits up to 15 minutes. A part run alone does not wait.

## What it cannot see

- Findings without a label. `raw.speed.findings_hash` changes with anything the audit finds on the speed site, so only a change meant to alter findings may change it.
- Checks that need a public site, Google or another service, image files or an import: no case can cover them, and no request leaves this machine.
- Waiting: network time, politeness delays and memory. Instructions count work, not seconds.
- Whether a test asserts anything useful, whether a name is good, and lines that are only long.
- Another machine or another version of Node: the instruction counts of `baseline.json` hold for the one it was written on (macOS on Apple Silicon).

The benchmark calls `createCrawlManager`, `buildContext`, `runChecks`, `allChecks`, `createToolDeps` and `createTools` where they are now; moving or renaming one of them breaks it.
