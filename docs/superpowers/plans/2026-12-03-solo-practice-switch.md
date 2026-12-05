# Solo practice switching acceptance

[Issue #228](https://github.com/dsbowersock/atmoshaper/issues/228) exercises one independent practice through its owner Calendar and public booking page on both desktop and mobile Chromium. The case starts with a new workspace, previews the four import templates, activates the imported service, and publishes the practice’s link. It checks the full reservation in the staff Calendar and the distinct client-facing arrival and finish, then confirms attendance and moves the booking.

The complete local acceptance also pays at reception through the practice’s existing pay-at-the-appointment policy. The test-mode Stripe adapter answers the same scoped Checkout requests the application normally sends. It verifies the imported price and currency, recognizes payment only after the simulated Checkout form is submitted, and confirms the stored receipt in both reception and the client’s payment view. A clock used only by the fixture web process moves to the visit and then advances past it so the same client can book again from that visit. Two matching clients receive the exact cancellation link for the new appointment and race to claim it. A third waitlist client requests a different time and receives no notice.

## Running locally

Use a credential-free checkout and an authorized disposable loopback Browser QA database with all current migrations. Set the normal fingerprinted Browser QA variables and use a loopback web base URL. Run the browser case against the isolated fixture with these additional inputs.

- Set `ATMO_SOLO_SWITCH_CLOCK` to a unique temporary file under `/tmp` containing `0`. The fixture advances and resets its own clock during each browser case.
- Set `ATMO_SOLO_SWITCH_STRIPE_PORT` to a free port for the loopback Stripe adapter.
- Start a loopback SMTP sink that accepts only synthetic `@example.invalid` addresses. Set `ATMO_SOLO_SWITCH_SMTP_PORT` to its listen port and `ATMO_WAITLIST_QA_MAILBOX` to its newline-delimited JSON mailbox. Each line contains `recipient` and decoded plain-text `data`.
- Set `ATMO_SOLO_SWITCH_REQUIRE_FULL=1` and `PLAYWRIGHT_START_COMMAND='bash tests/browser/solo-practice-switch-web.sh'`. Run `npm run test:browser -- --project=desktop-chromium --project=mobile-chromium tests/browser/solo-practice-switch.spec.ts`. The complete run fails if a required fixture input is missing.

The standard Chromium CI lanes cover the import, publishing, booking, confirmation, and rescheduling steps. The complete run uses the two loopback provider adapters. External merchant onboarding, live provider acceptance, and cash recording require their own verification.
