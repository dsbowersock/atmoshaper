# Verified guest timed waitlist offers

[#186](https://github.com/dsbowersock/atmoshaper/issues/186) extends the existing timed appointment reservation to guests. Use the release matcher, the ordinary booking picker and mutation, and the established practice mail budget. A guest can receive a timed offer when the public practice and exact provider allow guest booking. A guest with an active timed offer for the same contact in the same practice cannot receive another.

1. Reserve eligible guest entries using the same occupied intervals, scheduling locks, deadline, advancement and approval rules as account entries.
2. Show a generic email-verification form for anonymous visitors to an exclusive opening. A request sends a short-lived code to the existing entry contact. Bind verification to that notice and the requesting browser. Consume the code once, and keep the verified browser credential private.
3. Recheck the recipient and the offer in the ordinary booking transaction. Freeze the specific guest entry on the booking so later practice approval can close it. Render an existing receipt only for the verified browser.
4. Verify through the real waitlist opening and booking pages, the practice Calendar, and controlled SMTP. Exercise forwarding, code and claim replay, policy changes, expiry, mismatched contacts and staff approval. Run the existing account and timed advancement suites alongside the new guest case, with fresh and upgrade migration checks.
