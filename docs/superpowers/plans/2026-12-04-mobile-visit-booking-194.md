# Mobile visit booking

[Issue #194](https://github.com/dsbowersock/atmoshaper/issues/194) adds mobile visits alongside the practice's fixed locations. A practice owner configures **Calendar → Booking → Locations → Mobile visits** with up to 250 exact five-digit US ZIP codes, weekly hours in the practice time zone, the providers who travel, eligible primary services, and one travel allowance of 5 to 180 minutes for each leg.

## Scheduling contract

1. Clients choose **Mobile visit** and enter the destination ZIP code. The slot finder uses that ZIP, the published profile, and the existing service, provider, and account policies. Mobile booking supports a single opted-in primary service without a required room or equipment. The existing public booking page must be enabled.
2. The configured allowance applies before prep and after cleanup. The full provider reservation must fit the mobile hours and the provider's practice schedule. Both neighboring commitments, including busy time from other workspaces, imported time and timed offers, constrain that reservation. Calendar reserves both legs of each mobile visit even when two mobile visits are adjacent.
3. Staff choose an allowance that covers the routes they accept. The service area check uses the client-entered ZIP. The fixed allowance is independent of street address validation, routing, traffic forecasts, and map providers. The solver guarantees room on the schedule for the configured allowance on each leg.
4. The final request records the street, city, state, and ZIP. It verifies the exact ZIP and profile revision again under the practice lock and checks the provider reservation under the shared Calendar locks. The client receipt and management page use the accepted service time. Changing the mobile profile affects new reservations.
5. The visit address is available to the booking's verified client and practice Calendar users with unassigned viewing rights. Public availability uses only the ZIP and returns client-facing times. Generic audit, notification, and connected-calendar payloads exclude the address. A directly booked mobile visit can use the existing cancellation and approval flows. To change a time or destination, arrange a new mobile booking through the practice. The direct client booking flow collects the destination. Generic Calendar drag, office venue proposals, self-service replacement, delegated attendees, and waitlist matching continue to serve the office booking flow.

## Verification

- Exercise availability with commitments before and after the visit. Compare the client time and the provider's wider reservation and verify office bookings retain their own interval.
- Use pinned Chromium in the disposable PostgreSQL fixture on desktop and mobile. Publish settings, submit outside the service area, book a supported slot, reopen the client receipt, inspect staff Calendar with and without unassigned viewing rights, and race a mobile booking against an office booking whose service time only touches the mobile service time.
- Run the fresh and upgrade fixture migrations and confirm legacy fixed-location records continue to load.
