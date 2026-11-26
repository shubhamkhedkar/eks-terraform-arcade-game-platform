#!/usr/bin/env bash
# Builds the image, starts it with docker compose (read-only, no capabilities), checks the
# endpoints and hardening, then tears everything down.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
PORT="${CLOUDHOPPER_PORT:-18080}"
export CLOUDHOPPER_PORT="$PORT"
export GIT_COMMIT="${GIT_COMMIT:-$(git rev-parse HEAD 2>/dev/null || echo local)}"
BASE="http://127.0.0.1:${PORT}"

cleanup() { docker compose down -v --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT
pass() { echo "ok  - $*"; }

docker compose up -d --build --wait --wait-timeout 60 >/dev/null
pass "container healthy"

[[ "$(curl -fsS "$BASE/healthz")" == "ok" ]]
pass "/healthz returns ok"

curl -fsS "$BASE/" | grep -q '<title>Cloudhopper</title>'
pass "index page served"

for asset in styles.css src/main.js src/game.js src/levels.js; do
  curl -fsS -o /dev/null "$BASE/$asset"
done
pass "static assets served"

headers="$(curl -fsSI "$BASE/")"
for h in content-security-policy x-content-type-options referrer-policy x-frame-options; do
  grep -qi "^$h:" <<<"$headers" || { echo "missing header $h" >&2; exit 1; }
done
grep -qi '^server: nginx\s*$' <<<"$headers"
pass "security headers present and nginx version hidden"

[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/")" == "403" ]]
[[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/.git/config")" == "403" ]]
[[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/src/reach.js")" == "404" ]]
pass "POST and dotfiles refused, build-only modules not shipped"

curl -fsS "$BASE/version.json" | grep -q "\"commit\": \"${GIT_COMMIT}\""
pass "version.json carries the build commit"

cid="$(docker compose ps -q game)"
[[ "$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$cid")" == "true" ]]
[[ "$(docker compose exec -T game id -u)" == "10101" ]]
if docker compose exec -T game touch /usr/share/nginx/html/x 2>/dev/null; then
  echo "root filesystem is writable" >&2
  exit 1
fi
pass "runs as uid 10101 with a read-only root filesystem"

echo "compose smoke test passed"
