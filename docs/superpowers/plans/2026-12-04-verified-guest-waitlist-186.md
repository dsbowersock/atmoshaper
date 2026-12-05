# Verified guest timed waitlist offers

[#186](https://github.com/dsbowersock/atmoshaper/issues/186) extends the existing timed appointment reservation to guests. Use the release matcher, the ordinary booking picker and mutation, and the established practice mail budget. A guest can receive a timed offer when the public practice and exact provider allow guest booking. A guest with an active timed offer for the same contact in the same practice cannot receive another.

1. Reserve eligible guest entries using the same occupied intervals, scheduling locks, deadline, advancement and approval rules as account entries.
2. Show a generic email-verification form for anonymous visitors to an exclusive opening. A request sends a short-lived code to the existing entry contact. Bind verification to that notice and the requesting browser. Consume the code once, and keep the verified browser credential private.
3. Recheck the recipient and the offer in the ordinary booking transaction. Freeze the specific guest entry on the booking so later practice approval can close it. Render an existing receipt only for the verified browser.
4. Verify through the real waitlist opening and booking pages, the practice Calendar, and controlled SMTP. Exercise forwarding, code and claim replay, policy changes, expiry, mismatched contacts and staff approval. Run the existing account and timed advancement suites alongside the new guest case, with fresh and upgrade migration checks.

## Verification

The guest browser regression first reproduced the lack of a timed offer. The final desktop and mobile Chromium runs passed all six guest, account and advancement cases using disposable PostgreSQL, loopback SMTP and the local expiry worker. The guest journey checked that a forwarded link reveals no offer details, a code is usable once in the requesting browser, a changed contact or guest booking policy blocks redemption, and an altered submission cannot use another email. Two simultaneous requests yielded one booking. Staff approval closed the correct entry, and the guest receipt displayed the current appointment status.

Application source revision be868361fa36c8fda21210742ec742194e3f2520 passed TypeScript, targeted lint, Prisma validation, 130 focused booking and Calendar tests and 162 CI harness checks. A fresh disposable PostgreSQL database applied all 82 migrations. The exact integration baseline at 0877152fbe3e0e437cb96b3c16b229e21bf601e8 upgraded with only the guest verification migration. The follow-up integration from f0b15345 changed the project records and the separate schedule-change browser fixture.
