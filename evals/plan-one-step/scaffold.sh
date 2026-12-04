#!/usr/bin/env bash
# fixtures/next-ts with its saved run and a work plan of three of its findings:
# one the user marked done, one to do, one skipped. No audit ran after the
# plan, so nothing is measured as closed. No server.
source "$(dirname "$0")/../lib/scaffold.sh"
next_ts_project
cp "$evals_dir/fixtures/plan/plan.json" .seekwide/plan.json
git add -A
git commit -qm "Plan"
