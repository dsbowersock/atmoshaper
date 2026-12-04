#!/usr/bin/env bash
set -euo pipefail

test_port=${PLAYWRIGHT_PORT:?Expected a dedicated browser test port}
[[ "$test_port" =~ ^[0-9]+$ ]]
[[ "$PLAYWRIGHT_BASE_URL" == "http://127.0.0.1:$test_port" && "$test_port" != "3000" ]]
node scripts/assert-browser-qa-database-target.mjs \
  "--expected-fingerprint=${MASSAGELAB_BROWSER_QA_DATABASE_FINGERPRINT:?Expected the disposable database fingerprint}" >/dev/null

export ATMO_APPOINTMENT_STRIPE_ENABLED=0 ATMO_APPOINTMENT_STRIPE_SETUP_ONLY=0
export ATMO_APPOINTMENT_SQUARE_ENABLED=1 ATMO_APPOINTMENT_SQUARE_MODE=sandbox ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED=0
export ATMO_APPOINTMENT_SQUARE_APPLICATION_ID=fixture-square-deposit-app
export ATMO_APPOINTMENT_SQUARE_APPLICATION_SECRET=fixture-square-deposit-app-secret
export ATMO_APPOINTMENT_SQUARE_ENCRYPTION_KEY=fixture-square-deposit-encryption
export ATMO_APPOINTMENT_SQUARE_WEBHOOK_SIGNATURE_KEY=fixture-square-deposit-signing
export ATMO_APPOINTMENT_SQUARE_ORIGIN="$PLAYWRIGHT_BASE_URL"
unset ATMO_APPOINTMENT_PILOT_WORKSPACE_ID ATMO_APPOINTMENT_PILOT_OWNER_USER_ID ATMO_APPOINTMENT_PILOT_BUYER_USER_ID
export NODE_OPTIONS="--import=$PWD/tests/browser/square-deposit-preload.mjs"
exec npm run dev -- --hostname 127.0.0.1 --port "$test_port"
