# Appointment waitlist and class capacity review corrections

Implementation started at `f8fea5b6a4984e3354bcb75931d64c68bc53552d` and was reconciled to integration base `cfd39b7578f3154bb843c5c08d9e61f7fc182a6d`. The correction covers [spec #178](https://github.com/dsbowersock/atmoshaper/issues/178) story 24 and issues #180, #184, #185, #213, #215, #221, and #223.

## Implementation

1. Add the owner’s release choice in Booking Settings. Keep `waitlistTimedOffers` for the first-come or timed setting and add a default-false staff-only flag. An older settings form preserves staff-only mode. Serialize mode changes with automatic reservations and transport attempts on the practice row. Retire queued automatic releases and discard notices whose transport has never started, including their unused holds. Keep attempted notices, claims, and staff notices. Authorized reception can send either contact type through the existing staff release flow.
2. On expiry or decline, read the retired notice through the release pointer. Match its exact start, provider, venue, and full occupied provider and resource windows. Apply scheduling eligibility, ranking, and prior-recipient exclusions, and allow another variant with that exact footprint. End the release when nobody is eligible or the opening is unavailable.
3. Snapshot capacity and queue a fee-review cancellation in the outcome transaction. Schedule notice delivery after commit in the fee-review path and verified SMS cancellation route. Preserve the existing fee and SMS receipt contracts.
4. Allow a first-come alert to use the existing exact-opening replacement flow. Require the same practice client and a later source appointment. An account session or the signed original guest management link verifies the source. A timed guest also verifies the opening contact. The source remains booked until the proposed appointment confirms under ordinary approval and payment rules.
5. Use the locked count of enrolled seats plus active group and attendee holds when deciding whether a named override is available. Keep the published limit and existing commitments and audit the additional reservation.

## Verification

- Focused Node tests cover legacy mode defaults, fee-review release capture and post-commit dispatch, verified SMS duplicate handling, and the named class override when payment holds fill the class.
- Check migrations on a fresh disposable database and upgrade an existing database containing both first-come and timed settings.
- Exercise desktop and mobile first-come moves for an account and a guest with the signed original link, staff-only mode with queued work and manual contact, and advancement after expiry or decline while another start in the cancellation window remains bookable. Use loopback SMTP and synthetic data.

The existing timed advancement matcher and first-come booking action failed the new exact-opening and replacement regressions before the correction. With the correction, the account replacement retained the original while awaiting payment. The signed guest retained the original while awaiting approval, and a capability for another practice client was rejected. A real disposable PostgreSQL transaction preserved attempted, claimed, and staff notices while retiring an unused automatic hold. In a separate class fixture, ordinary enrollment reported full before and after a named override, both existing payment holds settled through the application’s reconciliation functions, and the published capacity stayed fixed. Fresh and seeded database migrations passed.

Independent review found that an in-flight channel could prove it never started transport after an owner selected staff-led only. Clearing its provisional attempt now uses the same practice lock as the mode change and retires the automatic timed hold when neither channel attempted delivery and the notice remains unclaimed. Both regression cases failed before the fix. The corrected delivery flow passed with synthetic email and SMS outcomes against disposable PostgreSQL. The retired holds released their reservations, staff-led messages remained due, and restoring timed mode did not retry a retired notice.

The mobile Chromium run reached the first-come guest move link and confirmed that ineligible original booking links were denied. Desktop rendering stalled before the move section loaded, and mobile Chromium crashed opening the competing claim page. The wider browser run also failed before its exact advancement assertion. Complete those desktop and mobile workflows against the Browser QA build artifact.
