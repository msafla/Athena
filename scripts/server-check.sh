#!/usr/bin/env bash
# server-check.sh <image>: starts the image as compose.yaml does, and looks at what really runs.
set -euo pipefail
cd "$(dirname "$0")/.."
image=$1; name=athena-check; port=${PORT:-4397}; at=http://127.0.0.1:$port
work=$(mktemp -d)
sed -e "s|image: .*|image: $image|" -e "s|127.0.0.1:4341:4341|127.0.0.1:$port:4341|" compose.yaml > "$work/compose.yaml"
run() { docker compose -p "$name" -f "$work/compose.yaml" "$@"; }
end() { run down -v >/dev/null 2>&1 || true; rm -rf "$work"; }
trap end EXIT
fail() { echo "FAILED: $1" >&2; run logs >&2 || true; exit 1; }
post() { curl -s -X POST -H "Origin: $at" -H 'Content-Type: application/json' "$@"; }
healthy() { for _ in $(seq 40); do curl -sf "$at/healthz" >/dev/null && return; sleep 0.5; done; fail 'it does not answer'; }

run up -d --pull never >/dev/null 2>&1 || fail 'it does not start'
healthy
box=$(run ps -q athena)
is() { [ "$(docker inspect -f "$2" "$box")" = "$3" ] || fail "$1: $(docker inspect -f "$2" "$box")"; }
is 'user' '{{.Config.User}}' 65532:65532
is 'read-only disk' '{{.HostConfig.ReadonlyRootfs}}' true
is 'no privilege kept' '{{.HostConfig.CapDrop}}' '[ALL]'
is 'none gained' '{{.HostConfig.SecurityOpt}}' '[no-new-privileges:true]'
is 'this computer only' '{{(index (index .HostConfig.PortBindings "4341/tcp") 0).HostIp}}' 127.0.0.1
docker exec "$box" /nodejs/bin/node /app/src/server/health.ts || fail 'its own health check'
docker exec "$box" /nodejs/bin/node -e 'try { require("fs").writeFileSync("/app/x", ""); process.exit(1) } catch { process.exit(0) }' || fail 'it can write in its own code'
docker exec "$box" /bin/sh -c true >/dev/null 2>&1 && fail 'there is a shell'
docker export "$box" | tar -tv | awk '$1 ~ /^[-d].......w./ && $1 !~ /t$/ { print; bad = 1 } END { exit bad }' || fail 'files that anyone can write'

curl -s "$at/" -o "$work/page.html"; grep -q 'name="athena-served"' "$work/page.html" || fail 'the page'
[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: evil.example' "$at/")" = 421 ] || fail 'a foreign name is served'
[ "$(curl -s -o /dev/null -w '%{http_code}' "$at/api/items")" = 423 ] || fail 'the data is open'
token=$(post -d '{"passphrase":"three owls at noon"}' "$at/api/setup" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
[ -n "$token" ] || fail 'no session'
curl -sf -X PUT -H "Origin: $at" -H "Authorization: Bearer $token" --data 'a private answer' "$at/api/items/athena.progress" >/dev/null || fail 'a write'
docker cp "$box:/data" "$work/data" >/dev/null
grep -rq 'a private answer' "$work/data" && fail 'the disk is readable'
[ -s "$work/data/items/athena.progress.bin" ] || fail 'nothing was written'
run restart >/dev/null 2>&1; healthy
[ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$at/api/items")" = 423 ] || fail 'a restart does not lock'
token=$(post -d '{"passphrase":"three owls at noon"}' "$at/api/unlock" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
curl -s -H "Authorization: Bearer $token" "$at/api/items" | grep -q 'a private answer' || fail 'the data did not survive a restart'
began=$SECONDS; run stop >/dev/null 2>&1; [ $((SECONDS - began)) -lt 8 ] || fail 'it does not stop by itself'
[ "$(docker inspect -f '{{.State.ExitCode}}{{.State.OOMKilled}}' "$box")" = 0false ] || fail 'it did not stop cleanly'
echo 'The container is locked down, encrypted, and keeps its data.'
