# One-payer class checkout

[#207](https://github.com/dsbowersock/atmoshaper/issues/207) implements the organizer-paid class flow in [#178](https://github.com/dsbowersock/atmoshaper/issues/178). The agreed acceptance surfaces are public booking, the staff Calendar roster, and the disposable reservation and payment fixtures.

## Publication and purchase

Staff can publish per-seat checkout on a client-facing class when booking for others is enabled and the practice has a confirmed Stripe seller. The selected class service variant supplies the USD seat price. Existing classes retain their current enrollment flow. The organizer can name up to 12 attendees, confirm permission to share their names, and review the full group price and merchant before proceeding. The first checkout dispatch must begin within four minutes of holding the seats. The Checkout session expires 35 minutes after the hold began, before the class starts.

The public class list, single-seat claims, group checkout and Calendar session moves use the same class capacity boundary. A booked group's attendee names and attendance are separate from the one organizer's payment and receipt. Staff see the confirmed attendees and a count of seats still being held. Stripe receives the opaque session reference and price, with no attendee names.

## Settlement and recovery

The server freezes the original connected account, seller identity, price, attendee names and return origin when it places the hold. Checkout dispatch claims the hold under the class lock and uses one durable idempotency key. A buyer return or signed Stripe event verifies the Checkout session and exact full PaymentIntent in the original account. One database commit converts the hold to every attendee enrollment and records the one payment. Replays reuse the saved order and attendance records. Confirmed payments remain attached to the original practice seller.

A hold expires locally when Checkout has never been dispatched. After dispatch, the original Stripe session must verify a terminal result before seats can be released. An expired session or purchaser cancellation releases the whole hold. A transport failure can be retried with the same checkout key within the existing safe replay window. If Stripe gives no session or terminal result, the seats stay held for recovery. This preserves the full group through ambiguous provider outcomes.

## Implementation checks

- Exercise staff class publication, the existing free class flow and capacity override, group review, the organizer's private receipt, and per-attendee Calendar attendance on both Chromium device projects.
- Use the existing test-only Stripe request preload with a loopback payment fixture. Challenge concurrent capacity, repeated checkout submission, full-price verification, expiry and reallocation, cross-merchant events, and concurrent settlement replay.
- Validate the Prisma schema and apply the full migration chain to a fresh local database and the group migration to a previously migrated local database. The additive class setting keeps older classes in their existing enrollment path.
- Attendee-paid checkout is tracked separately in [#208](https://github.com/dsbowersock/atmoshaper/issues/208).
