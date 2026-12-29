#!/usr/bin/env bash
# Once, by the owner, after `gh auth login`: the card of the repository, its protections, and the signing key.
#   bash scripts/setup-github.sh [signing.properties]
# The key goes into the environment "release" of GitHub, encrypted, readable by the release job of main only. It is never shown.
set -euo pipefail
repo=msafla/Athena
file=${1:-$HOME/.local/share/athena/signing.properties}
gh auth status >/dev/null 2>&1 || { echo "Run this first: gh auth login" >&2; exit 1; }
[ -f "$file" ] || { echo "No signing key: $file" >&2; exit 1; }
of() { sed -n "s/^$1=//p" "$file"; }
api() { gh api --silent "$@"; }

gh repo edit "$repo" --description "CISSP revision by questions: Socratic lessons, spaced review, mock exams, podcasts and an optional AI tutor. Offline, on PC and Android." \
  --add-topic cissp --add-topic cybersecurity --add-topic spaced-repetition --add-topic android --add-topic learning --add-topic offline \
  --enable-wiki=false --enable-projects=false --delete-branch-on-merge
echo "✓ card"

api -X PATCH "repos/$repo" --input - <<<'{"security_and_analysis":{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"}}}'
api -X PUT "repos/$repo/vulnerability-alerts"
api -X PUT "repos/$repo/automated-security-fixes"
api -X PUT "repos/$repo/private-vulnerability-reporting"
api -X PUT "repos/$repo/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
echo "✓ secret scanning, alerts, private reports, read-only workflows"

if ! gh api "repos/$repo/rulesets" --jq '.[].name' | grep -qx main; then
  api -X POST "repos/$repo/rulesets" --input - <<<'{"name":"main","target":"branch","enforcement":"active","conditions":{"ref_name":{"include":["~DEFAULT_BRANCH"],"exclude":[]}},"rules":[{"type":"deletion"},{"type":"non_fast_forward"}]}'
fi
if ! gh api "repos/$repo/rulesets" --jq '.[].name' | grep -qx releases; then
  api -X POST "repos/$repo/rulesets" --input - <<<'{"name":"releases","target":"tag","enforcement":"active","conditions":{"ref_name":{"include":["refs/tags/v*"],"exclude":[]}},"rules":[{"type":"deletion"},{"type":"update"}]}'
fi
echo "✓ main cannot be rewritten, a published version cannot move"

api -X PUT "repos/$repo/environments/release" --input - <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
gh api "repos/$repo/environments/release/deployment-branch-policies" --jq '.branch_policies[].name' | grep -qx main || api -X POST "repos/$repo/environments/release/deployment-branch-policies" -f name=main
base64 -w0 "$(of storeFile)" | gh secret set ANDROID_KEYSTORE --repo "$repo" --env release
of storePassword | tr -d '\n' | gh secret set ANDROID_KEYSTORE_PASSWORD --repo "$repo" --env release
echo "✓ signing key, for the release job of main only"

gh workflow run ci.yml --repo "$repo" --ref main
echo "✓ started: https://github.com/$repo/actions"
