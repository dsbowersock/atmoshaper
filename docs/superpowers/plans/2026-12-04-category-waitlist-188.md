# Category-only appointment waitlist requests

[#188](https://github.com/dsbowersock/atmoshaper/issues/188) extends the existing appointment waitlist after the first-come release work in #180. It uses the catalog's reusable workspace category IDs, including subcategory IDs. A request matches services assigned to the selected category. The public picker labels subcategories with their parent and lists only categories represented by published primary services on that booking page.

## Enrollment and management

- Calendar → Booking → Appointment waitlist has a category request setting. Its four choices rank the primary service by highest or lowest price or shortest or longest client duration. Off is the default. It pauses new category enrollment and matching. Issued offers retain the service they already selected.
- A client may choose a category in the existing waitlist form. Requested windows, a required or preferred provider, the practice's published location preference, exact add-ons, pressure, and notice consent follow their existing rules. The entry stores the category and no exact primary variant. The private management page and Calendar Requests show the category.
- Exact requests and their idempotency identities stay compatible. Category request keys use a separate selection field in the same established waitlist request scope.

## Release and claim

- Automatic and staff-led releases evaluate the category's published variants using ordinary appointment availability and the waitlist cutoff. Requirements and occupied intervals must pass before ranking. For tied metrics or incomparable prices, use preferred provider and start, earliest start, and stable variant/provider IDs in that order. Service ranking chooses within each client's category. Timed client priority keeps #184's ordering and uses the price of the variant actually selected when that optional priority is enabled.
- A notice stores the exact selected variant. Historical exact notices can still read their variant from the entry. The regular opening page shows the actual variant, time, provider, price, and terms for review. The claim rechecks the current availability and explicit requirements. Confirmation closes the matching category entry. Failed claims and staff withdrawal leave the entry active.
- Staff can send or withdraw a category alert or timed offer in Calendar Requests. The client reviews the selected service through the offer link. Staff direct conversion continues to use exact service requests.
- Location requirements use the practice's legacy published location label and identity. Selecting and binding individual fixed venues for waitlist releases remains the separate #178 fixed-location item.

## Verification

1. Replay the migration on a fresh disposable PostgreSQL database and upgrade the prior migration chain with a legacy exact entry and notice.
2. Verify category ranking and mixed currency, missing price, and tie behavior. Confirm request ownership reflects the category without changing the exact request digest.
3. In desktop and mobile Chromium, enable category ranking from Calendar, enroll through public booking, verify staff targeting and withdrawal, then cancel an ordinary booking and advance a timed offer from the oldest exact entry to the category client. Verify excluded services, required locations and providers, and full requested windows. Change the ranking after issue and verify the same selected offer terms before booking and staff approval.
4. Run the existing first-come contest, staff release, verified guest offer, notice-channel, and replacement regressions against loopback captures. Check TypeScript, targeted lint, Prisma validation and the changed paths on the final local head.
