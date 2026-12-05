#!/usr/bin/env bash
set -euo pipefail
test_port=${PLAYWRIGHT_PORT:?Expected a dedicated browser test port}
[[ "$test_port" =~ ^[0-9]+$ && "$test_port" != "3000" && "$PLAYWRIGHT_BASE_URL" == "http://127.0.0.1:$test_port" ]]
node scripts/assert-browser-qa-database-target.mjs \
  "--expected-fingerprint=${MASSAGELAB_BROWSER_QA_DATABASE_FINGERPRINT:?Expected the disposable database fingerprint}" >/dev/null
export OUTLOOK_CALENDAR_ENABLED=true
export OUTLOOK_CALENDAR_CLIENT_ID=fixture-outlook-calendar-client
export OUTLOOK_CALENDAR_CLIENT_SECRET=fixture-outlook-calendar-secret
export OUTLOOK_CALENDAR_REDIRECT_URI="$PLAYWRIGHT_BASE_URL/api/calendar/outlook/callback"
export CALENDAR_SYNC_ENCRYPTION_KEY=fixture-outlook-calendar-encryption
export NODE_OPTIONS="--import=\"$PWD/tests/browser/outlook-calendar-preload.mjs\""
exec npm run dev -- --hostname 127.0.0.1 --port "$test_port"
