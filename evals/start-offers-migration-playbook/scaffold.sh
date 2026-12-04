#!/usr/bin/env bash
# The sample café site, served at the address the profile names, with a
# profile whose goal is a move to a new address. No run is saved yet.
source "$(dirname "$0")/../lib/scaffold.sh"
serve_fixed "$repo_dir/fixtures/sample-site" 47339
mkdir -p .seekwide
cat > .seekwide/profile.json <<'JSON'
{"schema_version": 1, "site_url": "http://127.0.0.1:47339/", "brand": {"name": "Sample Café"}, "relationship": "own", "goals": ["migration"], "platform": "wordpress", "updated_at": "2026-12-01T09:00:00.000Z"}
JSON
