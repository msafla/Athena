#!/usr/bin/env bash
# sign.sh <unsigned.apk> <signed.apk> <version>, with KEYSTORE (base64) and PASSWORD in the environment.
# Signs, then refuses the result unless it is the expected version, signed with the one key that phones already know.
set -euo pipefail
cd "$(dirname "$0")/.."
in=$1; out=$2; version=$3
if [ -z "${KEYSTORE:-}" ] || [ -z "${PASSWORD:-}" ]; then
  echo "::error::The signing key is not in the environment 'release' yet. Run scripts/setup-github.sh once, then run this job again." >&2; exit 1
fi
tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
key=$(mktemp); trap 'rm -f "$key"' EXIT
base64 -d <<<"$KEYSTORE" > "$key"
"$tools/zipalign" -c -P 16 4 "$in"
"$tools/apksigner" sign --ks "$key" --ks-pass env:PASSWORD --key-pass env:PASSWORD --out "$out" "$in"
rm -f "$out.idsig"
found=$("$tools/apksigner" verify --print-certs "$out" | awk '/certificate SHA-256/ { print $NF; exit }')
[ "$found" = "$(tr -d '[:space:]' < android/certificate.sha256)" ] || { rm -f "$out"; echo "::error::Signed with another key: phones would refuse the update." >&2; exit 1; }
about=$("$tools/aapt2" dump badging "$out")
grep -q "name='app.athena.cissp' .*versionName='$version'" <<<"$about" || { rm -f "$out"; echo "::error::The app is not version $version." >&2; exit 1; }
if grep -q application-debuggable <<<"$about"; then rm -f "$out"; echo "::error::This is a debug build." >&2; exit 1; fi
echo "Signed: Athena $version, certificate ${found:0:16}…"
