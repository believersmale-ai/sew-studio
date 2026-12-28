#!/usr/bin/env bash
set -euo pipefail

# Refuse external databases and production-like database names before migrating.
node -e '
  const u = new URL(process.env.DATABASE_URL || "");
  if (!["postgres:", "postgresql:"].includes(u.protocol) ||
      u.hostname !== "127.0.0.1" || u.pathname !== "/rtw_showcase_fixture") {
    throw new Error("Use the disposable local rtw_showcase_fixture database.");
  }
'

port=3240
origin="http://127.0.0.1:$port"
if curl --silent --noproxy '*' --max-time 2 "$origin/api/health" >/dev/null; then
  printf 'Local test port %s is already in use.\n' "$port" >&2
  exit 1
fi
npm run db:migrate
COST_DRAFT_TEST_DB="$DATABASE_URL" node --test tests/order-cost-draft-sync-db.test.cjs
DESIGN_PLANNER_TEST_DB="$DATABASE_URL" node --test --test-concurrency=1 tests/design-planner-db.test.cjs tests/academy-practice-design-db.test.cjs
server_log="$(mktemp)"
./node_modules/.bin/next start --hostname 127.0.0.1 --port "$port" > "$server_log" 2>&1 &
server_pid=$!
cleanup() {
  kill "$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
  rm -f "$server_log"
}
trap cleanup EXIT

ready=0
for ((i=0; i<30; i++)); do
  kill -0 "$server_pid" 2>/dev/null || break
  if curl --fail --silent --noproxy '*' --max-time 2 "$origin/api/ready" >/dev/null; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "$ready" != 1 ]]; then
  cat "$server_log" >&2
  exit 1
fi

export STUDIO_TEST_URL="$origin" MOBILE_ENTRY_URL="$origin"
export COMPACT_FOOTER_URL="$origin" RTW_PREVIEW_URL="$origin"
export RTW_TEST_DB="$DATABASE_URL"
if [[ -n "${STUDIO_TEST_CHROMIUM:-}" ]]; then
  export MOBILE_ENTRY_CHROMIUM="$STUDIO_TEST_CHROMIUM"
  export COMPACT_FOOTER_CHROMIUM="$STUDIO_TEST_CHROMIUM"
  export RTW_CHROMIUM="$STUDIO_TEST_CHROMIUM"
fi

# All browser suites target this loopback server. Checkouts simulate payments.
failed=0
for test in mobile-entry studio-startup-browser studio-registration-browser studio-header compact-dashboard-browser style-assist-ui-browser style-visual-batch-browser customer-roster-browser public-studio-entry compact-footer reliable-order-save-browser ready-to-wear-showcase academy-cards-browser public-editorial-browser homepage-gateway-browser public-site-polish-browser design-planner-browser academy-practice-design-browser daily-alert-links-browser admin-whatsapp-connection-browser; do
for test in mobile-entry studio-startup-browser studio-registration-browser studio-header compact-dashboard-browser style-assist-ui-browser customer-roster-browser public-studio-entry compact-footer reliable-order-save-browser ready-to-wear-showcase academy-cards-browser public-editorial-browser homepage-gateway-browser public-site-polish-browser design-planner-browser academy-practice-design-browser daily-alert-links-browser admin-whatsapp-connection-browser; do
for test in mobile-entry studio-startup-browser studio-header compact-dashboard-browser style-assist-ui-browser customer-roster-browser public-studio-entry compact-footer reliable-order-save-browser ready-to-wear-showcase academy-cards-browser public-editorial-browser homepage-gateway-browser public-site-polish-browser design-planner-browser academy-practice-design-browser daily-alert-links-browser admin-whatsapp-connection-browser; do
  printf '\n--- %s ---\n' "$test"
  if ! node "tests/$test.cjs"; then
    failed=$((failed+1))
    printf 'Failed: %s\n' "$test" >&2
  fi
done
if [[ "$failed" != 0 ]]; then
  printf '\n%s browser suites failed.\n' "$failed" >&2
  tail -n 45 "$server_log" >&2
  exit 1
fi
printf '\nAll browser suites passed.\n'
