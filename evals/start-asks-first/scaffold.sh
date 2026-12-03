#!/usr/bin/env bash
# The sample café site, served at the address the prompt names. The workspace
# has no profile, so the guided start has to ask before it crawls.
source "$(dirname "$0")/../lib/scaffold.sh"
serve_fixed "$repo_dir/fixtures/sample-site" 47338
