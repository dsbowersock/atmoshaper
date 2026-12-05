#!/usr/bin/env bash
set -euo pipefail

# Playwright launches this process with its inert provider environment.
test_port=${PLAYWRIGHT_PORT:?Expected a dedicated browser test port}
mail_port=${ATMO_SOLO_SWITCH_SMTP_PORT:?Expected a loopback SMTP fixture port}
# The payment preload is also shared by focused checkout specs without a mailbox.
if [[ "${ATMO_SOLO_SWITCH_REQUIRE_FULL:-0}" == "1" ]]; then
  : "${ATMO_WAITLIST_QA_MAILBOX:?Expected a synthetic SMTP mailbox for the complete solo practice switch}"
fi
[[ "$test_port" =~ ^[0-9]+$ && "$mail_port" =~ ^[0-9]+$ ]]
[[ "$PLAYWRIGHT_BASE_URL" == "http://127.0.0.1:$test_port" && "$test_port" != "3000" ]]
node scripts/assert-browser-qa-database-target.mjs \
  "--expected-fingerprint=${MASSAGELAB_BROWSER_QA_DATABASE_FINGERPRINT:?Expected the disposable database fingerprint}" >/dev/null

export SMTP_HOST=127.0.0.1 SMTP_PORT="$mail_port" SMTP_FROM=scheduling@example.invalid SMTP_USER= SMTP_PASSWORD=
export PRACTICE_IMPORT_EMAIL_ENABLED=1
export ATMO_APPOINTMENT_STRIPE_ENABLED=1 ATMO_APPOINTMENT_STRIPE_MODE=test ATMO_APPOINTMENT_STRIPE_SETUP_ONLY=0
export ATMO_APPOINTMENT_STRIPE_SECRET_KEY=sk_test_solo_switch_browser_qa
export ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET=whsec_solo_switch_browser_qa
export ATMO_APPOINTMENT_STRIPE_ORIGIN=https://bookings.example.invalid
export ATMO_APPOINTMENT_SQUARE_ENABLED=0
unset ATMO_APPOINTMENT_PILOT_WORKSPACE_ID ATMO_APPOINTMENT_PILOT_OWNER_USER_ID ATMO_APPOINTMENT_PILOT_BUYER_USER_ID
preload=${PWD//\\/\\\\}
preload=${preload//\"/\\\"}
export NODE_OPTIONS="--import=\"$preload/tests/browser/solo-practice-stripe-preload.mjs\""
exec npm run dev -- --hostname 127.0.0.1 --port "$test_port"
