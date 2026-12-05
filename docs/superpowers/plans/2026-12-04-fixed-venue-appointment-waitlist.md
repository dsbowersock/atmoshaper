# Fixed venues on the appointment waitlist

[Spec #178](https://github.com/dsbowersock/atmoshaper/issues/178) stories 18, 19, and 37 cover required and preferred venue choices and replacement terms. The individual appointment flow extends the [fixed-location booking contract](2026-12-04-fixed-location-booking-193.md) and the [appointment waitlist](2026-12-03-appointment-waitlist.md).

## Entry and availability

- Clients choose any currently published venue, or mark one preferred or required. Booking selection supplies the initial venue. Waitlist windows remain in the practice time zone, as labeled on the form. Management displays the venue's current published name.
- A required venue must admit the full reservation. A preferred venue ranks ahead of alternatives for a selected service, and helps break tied category rankings. Other published venues are eligible where the live provider, room and venue hours permit the sequence. Provider time and room capacity can be shared between venues.
- Legacy practice-ID preferences still identify the generic public location. Existing notices with no fixed venue resolve through their original exact keys even after fixed venues are published.

## Notices, claims and Calendar

- Migration `20261204025000_waitlist_fixed_venue` adds a nullable venue ID to the opening notice. The exact key already includes the venue publication version. New first-come alerts and timed offers record both. The exact recheck rejects unpublished, changed or occupied openings. The confirmed appointment keeps the accepted venue snapshot.
- Guest and signed-in claims use their existing proof and policies. A fixed-venue move presents the replacement venue and terms. The original remains reserved until the replacement confirms. Mobile visits, delegated appointments, and couples bookings keep their existing waitlist exclusions.
- Staff see entries within their current view scope. Sending, converting, replaying or withdrawing uses the current grant on the actual venue. Staff enter the opening in the selected venue's time zone.

## Acceptance

- Verify public venue selection and management, a first-come guest claim for a preferred alternative, an ineligible required venue, venue substitution and legacy exact links.
- Verify timed guest proof, provider and room contention, cross-venue account and guest moves, and an original retained after expiry or rejection.
- Verify staff access changes against loaded controls, venue-local start times, a stale unpublish, and legacy unassigned permissions.
- Run focused Node tests, TypeScript, lint, and disposable PostgreSQL migration and Playwright desktop and mobile checks. Use loopback-only synthetic providers.
