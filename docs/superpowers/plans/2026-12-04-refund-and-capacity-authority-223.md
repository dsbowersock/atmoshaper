# Refund authorization and class capacity overrides

[Issue #223](https://github.com/dsbowersock/atmoshaper/issues/223) extends the location permissions from #222 and the private class roster from #203.

## Permission and refund behavior

- Owners can set individual and role-level refund and capacity scopes on the existing Calendar permissions page. Staff defaults grant neither capability. Therapists can receive capacity overrides for their own classes. Each capability uses the same selected-location and unassigned-item rules as Calendar visibility.
- Staff authorize a refund from an eligible Stripe or Square reception receipt. The appointment must have a settled receipt for the original merchant. Authorization requires current Calendar visibility and refund authority for every covered location, plus existing access to the receipt's merchant. The receipt's environment and processor identifiers must match the recorded merchant connection.
- The app records the exact approved USD amount, original receipt binding, actor, and authorization reference in the private Calendar audit history. One receipt accepts one authorization and an exact retry returns the same reference. The original merchant uses the established #167/#168 refund workflow, verifies prior refunds, and reconciles the provider outcome. The app continues to show the original gross receipt.

## Class roster behavior

- Staff with booking changes and an explicit override for unassigned work can reserve one additional seat for a named practice client after the regular class is full. Therapist access remains limited to their own roster. The form binds the rendered occurrence and requires a controlled operational reason.
- The override locks the same instructor schedule, practice, event, resource and class enrollment rows as ordinary writes. It checks confirmed status, open enrollment, original reservation times, instructor availability and all required resources under those locks. A successful reservation and private audit commit together. A duplicate for the same attendee retains the original enrollment and attendance.
- Public seat availability continues to use the published limit. Staff see the published limit and the actual number reserved. Attendance remains a separate roster action.

## Local verification

Verify owner grants, stale submissions after revocation, competing retries, scoped merchant receipts, current resource conflicts, and the ordinary public capacity and attendance flows in desktop and mobile Chromium with a disposable PostgreSQL fixture. Use only synthetic Stripe test and Square sandbox receipt configuration with collection disabled. Prisma schema and migration history are shared with the current integration branch.

The final class permission correction at `9c8c8d47` passed desktop and mobile, including a stale submission after revocation and loss of the old room reservation. The prior run passed the owner grants, one-off class and recurring class cases on both devices. The same refund files passed both devices at `29ba3bf6`, covering a revoked location grant, a revoked merchant grant, concurrent authorization retry, exact gross receipts, and buyer privacy. Chromium exercised the original merchant handoff with synthetic receipts and collection disabled.

The focused Calendar, booking, payment and CI harness run passed 278 tests. Both import tests and all 16 departure tests also passed with the integrated fixture corrections. TypeScript, targeted lint, Prisma generation and validation, and the integrated diff check passed. Local PostgreSQL applied 89 migrations fresh and upgraded through the latest 91 migrations. #223 uses the existing Calendar audit and permission records.
