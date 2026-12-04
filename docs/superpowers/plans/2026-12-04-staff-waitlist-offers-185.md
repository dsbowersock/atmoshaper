# Staff-led appointment waitlist offers

[Issue #185](https://github.com/dsbowersock/atmoshaper/issues/185) extends Calendar Requests with two ways for practice Owners and Staff to contact one selected waitlist client. A first-come alert leaves capacity public. A timed offer applies the practice's timed-offer setting and its existing deadline and holds the exact provider and room intervals. The selection reason is required for staff-led ordering and is recorded privately with the operator, entry, notice, and release mode.

## Implementation

1. Resolve the submitted practice-local start on the selected provider's current booking grid. Check the entry's requirements, consent, account or guest eligibility, and practice policy. Lock the staff workspace and complete reservation sources, then re-evaluate the exact sequence. Commit the selected notice, optional timed reservation, and Calendar audit together. The form has a stable notice identity for retries. An active duplicate for the same client entry and exact opening is rejected.
2. List unclaimed future openings in Calendar Requests. Withdrawing one marks its notice and atomically records the staff reason. The current automatic release, when there is one, stops advancing from that withdrawn offer. Its waitlist entry stays active, and the occupancy lookup releases that notice's reservation. A booking that has already taken over the hold keeps its normal appointment reservation.
3. Dispatch a generic withdrawal using the channels authorized for the opening and the entry's current contact and consent. Separate delivery receipts support worker retry after the withdrawal commits. The withdrawal carries the signed leave link and keeps the staff reason in Calendar. Reuse account and verified guest claims, the existing controlled SMS adapter, the approved email gate, and the appointment/payment policy checks.
4. The existing waitlist model represents the practice location, with individual fixed-venue matching tracked in the scheduling spec. The practice operator lock in `lib/booking-waitlist-staff.ts` is the location-scope integration point for #222.

## Verification

The browser scenario begins in Calendar Requests and covers private role access, an off-grid start, a targeted alert and verified-account boundary, two simultaneous holds, the single-active-offer rule, held buffers, and scoped withdrawal. It checks the client-facing notices and the public availability result, including a race between withdrawal and a booking claim. Test email and SMS use loopback captures. Apply the additive migration to a fresh disposable database and to the previous integrated schema with an existing offer, then check the existing waitlist and CI harness regressions.

Use the #178 integration and review gates for publication and hosted activation.
