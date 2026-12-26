#!/usr/bin/env bash
set -euo pipefail
origin="https://pilot.sewsiness.com"
health="$(curl --proto '=https' -fsS --max-time 15 "$origin/api/native/health")"
printf '%s' "$health" | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get("ok") is True and d.get("service") == "sewsiness-native" and d.get("version") == 1 else 1)'
for app_origin in "${@:-https://localhost}"; do
  reply="$(curl --proto '=https' -fsS --max-time 15 -D - -o /dev/null -X OPTIONS \
    -H "Origin: $app_origin" -H 'Access-Control-Request-Method: POST' \
    -H 'Access-Control-Request-Headers: content-type,authorization' "$origin/api/native/session")"
  if ! printf '%s\n' "$reply" | grep -Eq '^HTTP/[0-9.]+ 204([[:space:]]|$)' \
     || ! printf '%s\n' "$reply" | tr -d '\r' | grep -Fxiq "Access-Control-Allow-Origin: $app_origin"; then
    echo "The isolated pilot backend does not accept this app origin yet." >&2
    exit 1
  fi
done
echo "Pilot backend responds and allows native app requests. A real test account is still needed to validate sign-in."
