#!/usr/bin/env bash
# notes.sh <version>: the text of a release, from the changelog. The app shows its first list.
set -euo pipefail
cd "$(dirname "$0")/.."
text=$(awk -v v="## $1" '$0 == v { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md)
grep -q '^- ' <<<"$text" || { echo "CHANGELOG.md has no list for $1" >&2; exit 1; }
cat <<EOF
![Athena: CISSP revision, by answering](https://raw.githubusercontent.com/msafla/Athena/v$1/docs/social-preview.png)

$text

### Install

**Phone** (Android 12 or later): download \`athena.apk\` below and open it. Already installed: the app offers the update by itself.
**PC**: download \`athena.html\` and open it in Chrome, Edge or Firefox.
**PC, encrypted, with Docker**: download \`compose.yaml\`, run \`docker compose up -d\` beside it, open <http://127.0.0.1:4341>.

### Verify

\`\`\`sh
sha256sum -c SHA256SUMS
gh attestation verify athena.apk --repo msafla/Athena
\`\`\`
EOF
