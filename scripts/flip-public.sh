#!/usr/bin/env bash
# Flip the repo public, enable GitHub Pages (workflow source), dispatch the
# pages workflow, and report the live URLs. Uses the stored git credential —
# the token is read into memory, never printed, never written anywhere.
set -euo pipefail

REPO=0xv3nm09/determination
CRED=$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill)
TOKEN=$(echo "$CRED" | sed -n 's/^password=//p')
[ -n "$TOKEN" ] || { echo "no stored GitHub credential"; exit 1; }
api() { curl -fsS -m 30 -H "Authorization: token $TOKEN" -H "Accept: application/vnd.github+json" "$@"; }
api_write() { curl -fsS -m 30 -X "$1" -H "Authorization: token $TOKEN" -H "Accept: application/vnd.github+json" "${@:2}"; }

echo "== visibility =="
api_write PATCH "https://api.github.com/repos/$REPO" -d '{"private":false}' | python3 -c "import json,sys; r=json.load(sys.stdin); print('private:', r.get('private'))"

echo "== pages =="
api_write PUT "https://api.github.com/repos/$REPO/pages" -d '{"build_type":"workflow"}' | python3 -c "import json,sys; r=json.load(sys.stdin); print('pages url:', r.get('html_url', r.get('message','?')))" 2>/dev/null || echo "pages may already be configured"

echo "== dispatch pages workflow =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: token $TOKEN" -H "Accept: application/vnd.github+json" "https://api.github.com/repos/$REPO/actions/workflows/pages.yml/dispatches" -d '{"ref":"master"}')
echo "dispatch http: $CODE (204 = queued)"

echo "== run =="
sleep 5
api "https://api.github.com/repos/$REPO/actions/runs?per_page=1" | python3 -c "import json,sys; r=json.load(sys.stdin); runs=r.get('workflow_runs',[]); print('run:', runs[0].get('status'), '/', runs[0].get('html_url')) if runs else print('no runs yet')"
echo
echo "when the run turns green: https://0xv3nm09.github.io/determination/"
