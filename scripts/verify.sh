#!/usr/bin/env bash
# verify.sh <signed.apk> <unsigned.apk> <version>
# Accepts the signed app only if it holds exactly what CI built, under the one key that phones already know.
set -euo pipefail
cd "$(dirname "$0")/.."
signed=$1; built=$2; version=$3
no() { echo "::error::$1" >&2; exit 1; }
tools=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
certs=$("$tools/apksigner" verify --print-certs "$signed") || no "The signature is not valid."
[ "$(awk '/certificate SHA-256/ { print $NF }' <<<"$certs")" = "$(tr -d '[:space:]' < android/certificate.sha256)" ] || no "Signed with another key: phones would refuse the update."
about=$("$tools/aapt2" dump badging "$signed")
grep -q "name='app.athena.cissp' .*versionName='$version'" <<<"$about" || no "The app is not version $version."
if grep -q application-debuggable <<<"$about"; then no "This is a debug build."; fi
python3 -I - "$signed" "$built" <<'P' || no "The signed app is not the one built from this source."
import hashlib, sys, zipfile
def held(path):
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        if len(names) != len(set(names)): sys.exit(f"{path}: a name appears twice")
        return {n: hashlib.sha256(z.read(n)).hexdigest() for n in names}
a, b = held(sys.argv[1]), held(sys.argv[2])
different = sorted(n for n in a.keys() | b.keys() if a.get(n) != b.get(n))
for name in different: print("differs:", name, file=sys.stderr)
sys.exit(bool(different))
P
echo "Athena $version: same content as the build, known key."
