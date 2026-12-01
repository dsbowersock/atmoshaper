# Square full-prepayment pilot acceptance

[Issue #164](https://github.com/dsbowersock/atmoshaper/issues/164) uses the approved isolated appointment pilot and the existing Square Sandbox seller. The hosted application revision for these checks is 7dd347d4. See the [pilot scope](2026-12-01-private-appointment-pilot-158.md) and [Square Sandbox collection method](2026-12-01-square-confirmed-checkout-162.md).

## Verification sequence

1. Verify the isolated database identity, signed-in synthetic buyer, test seller and original active USD location. Use the Owner's hosted booking settings to enable full prepayment during the coordinated fixture window. Use only published synthetic appointment times and the official Square Sandbox card sources.
2. Submit an automatic booking through the buyer's hosted picker. Verify that the group and appointment await verified payment. Open Square Checkout with the original seller, location and quoted amount shown to the buyer. The version-checked Square Orders API opens the exact checkout order for the Square Sandbox Payments API. Confirm capture and require a matched application receipt and confirmation without invoking the application status action.
3. Repeat with manual acceptance. Verify the buyer cannot open checkout and there is no deadline before approval. Use the hosted Owner approval action on the exact request. Verify the approval opens checkout for the scope saved at booking, then finish payment and confirm.
4. Leave a separate checkout untouched through its actual hold deadline. Authenticate the hosted expiry path, confirm the same appointment is released and the same Square link and order are canceled, then book the exact time through the hosted picker as the other synthetic buyer. Use a separate order for the card decline.
5. Use a separate booking and real delayed Sandbox capture to verify late receipt handling. Track simulated deadline or race inputs explicitly. Read the resulting review status as the original seller and confirm the appointment and calendar event remain canceled.
6. Restore the fixture's payment and approval settings and check them independently. Retain only sanitized evidence in Git.

## Evidence

| Case | Execution mode | Result |
| --- | --- | --- |
| Automatic full prepayment | Hosted app and Square Sandbox | The hosted shopper selected the original seller and $1.50 quote. The appointment and calendar event stayed requested while the checkout was unpaid. The Sandbox Payments API captured one card payment for the original Square order and location. Signed settlement produced the exact app receipt and confirmed the booking. The signed-in buyer saw the confirmation. |
| Manual acceptance and full prepayment | Hosted app and Square Sandbox | The request had no payment deadline, checkout link or payment action before approval. The Owner approved the exact request in the hosted calendar. The buyer saw the original seller, location and $1.50 quote, and opened one order while the appointment remained requested. One matching Square capture and signed settlement confirmed the appointment and calendar event. |
| Declined card | Hosted app and Square Sandbox | Square returned the expected test card decline. An independent Payments API read found exactly one failed payment for that order, location and USD amount. The appointment and calendar event remained requested, and the hold stayed awaiting payment with zero paid receipts. |
| Abandonment before the natural deadline | Hosted app and Square Sandbox | The app remained awaiting payment. Square returned the original link, a draft order and zero tenders. The hosted expiry endpoint returned HTTP 401 with either a missing bearer or an incorrect bearer. |
| Delayed settlement after release | Hosted app and Square Sandbox with simulated deadline | An actual Sandbox card authorization on the original order left the booking awaiting payment. The test moved only this synthetic hold's deadline into the past. The buyer's hosted payment page released the slot and canceled the appointment and calendar event. Square captured the exact authorized payment through PayOrder. The first Payments API read lagged the order's tender projection, and an independent read confirmed completion without another capture. Signed settlement retained exactly one matching receipt in late review. The original seller saw the receipt and review message, an unrelated Owner could see neither, and the canceled appointment and event remained canceled. |
| Cancellation and notification race | Deterministic simulation | Two expiry invocations contend for the same checkout. A payment observed during cancellation or projected after the canceled-order read is retained for review. The appointment stays released. A lost cancellation response checks the original order without issuing a second cancellation request. |
| Expiry authentication and exact cancellation target | Deterministic simulation | The expiry route rejects missing and incorrect worker authorization. Its provider adapter cancels the exact saved link using the original seller's token. |
| Late notifications from other payment scopes | Deterministic simulation | A notification for the wrong seller or location leaves the pending hold and receipt untouched. The matching notification records the original payment in review. |

The test restored the original Square practice payment and acceptance settings. The focused Square checkout, Square booking policy and shared prepayment suites passed 57 tests.

The natural expiry fixture is scheduled to become eligible at 22:06:44 UTC on December 1. Scheduled execution, provider cancellation and the follow-up booking of the same slot still need verification. Cloudflare sign-in is required to provision the temporary scheduler.
