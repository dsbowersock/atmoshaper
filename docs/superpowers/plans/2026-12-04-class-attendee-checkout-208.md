# Attendee-paid class enrollment

[#208](https://github.com/dsbowersock/atmoshaper/issues/208) extends the class
publication and reservation flow in [#178](https://github.com/dsbowersock/atmoshaper/issues/178).
The public booking and staff Calendar journeys use a disposable Postgres
database, a synthetic clock, and an inert Stripe checkout fixture.

## Publication and access

- Staff can choose attendee-paid enrollment when publishing a client-facing
  class with booking for others, a supported USD service price, and a confirmed
  practice Stripe seller. The existing organizer-paid and unpaid enrollment
  choices remain available.
- An organizer enters a name and a distinct email address for each attendee.
  The organizer copies a separate link for each person and distributes it.
  AtmoShaper stores a keyed proof of the normalized email scoped to the class.
  It sends no invitations, and no attendee information is included in the
  Stripe request.
- The link requires an AtmoShaper account with the corresponding verified email
  to open or pay the share. First dispatch binds it to that account for retry
  and for the receipt. Organizer and staff views show payment status by name.
  Only the attendee's assigned account can open their Checkout or receipt.

## Capacity and settlement

- An invitation holds one seat for up to 30 minutes, shortened when needed to
  leave time for Checkout before the class starts. An unclaimed invitation
  releases its seat when that hold ends. The attendee can try again if the
  class is still open for payment and a seat remains.
- Each payment swaps the invitation hold for a durable attempt before calling
  Stripe. A lost response keeps that seat committed and retries the same
  Checkout against the same Stripe connected account with the same
  idempotency key. The signed webhook or buyer return can reconcile that
  original session. If neither can establish a terminal outcome, the seat
  remains held for reconciliation.
- Verified Stripe expiry or terminal failure releases just that share. A later retry first takes
  an available seat under the class lock and uses a new attempt and key.
  Verified payment commits exactly one attendance record under that lock.
  Individual enrollment, the group checkout hold, session moves, and
  attendee-paid commitments all use the same class reservation boundary.
- Reconciliation always uses the original seller and exact single-seat
  amount. Changes to the current seller's authorization can prevent a new
  checkout, while an existing transaction can still settle in its original
  seller account.

## Verification

- Exercise the published class, organizer list, isolated payment links, buyer
  return, and staff attendance on desktop and mobile Chromium. Exercise expiry,
  capacity reallocation and concurrent retries, response loss, wrong merchant,
  wrong amount, and repeated settlement at the same entry points.
- Run the established free and organizer-paid class regressions. Validate the
  full migration chain on an empty local database and upgrade populated
  ordinary and organizer-paid class records, including their attendance
  statuses and the organizer-paid receipt.
