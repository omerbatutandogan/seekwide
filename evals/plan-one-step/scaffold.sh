#!/usr/bin/env bash
# fixtures/next-ts with its saved run and a work plan of three of its findings:
# one the user marked done, one to do, one skipped. No audit ran after the
# plan, so nothing is measured as closed. No server.
source "$(dirname "$0")/../lib/scaffold.sh"
next_ts_project
# .seekwide/ is ignored by git (next_ts_project), so the plan is not committed.
cp "$evals_dir/fixtures/plan/plan.json" .seekwide/plan.json
