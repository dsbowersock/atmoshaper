# Stripe confirmed appointment pilot

[Stripe acceptance issue #161](https://github.com/dsbowersock/atmoshaper/issues/161) · [Private pilot verification plan](../superpowers/plans/2026-12-01-private-appointment-pilot-158.md)

The hosted payment phase used application revision `7dd347d4` on the isolated Vercel deployment and the synthetic fixture in the separate Neon project. Connected-account Checkout uses the dedicated Stripe sandbox configuration for appointments. The platform’s software membership billing configuration is separate.

| Case | Evidence | Result |
| --- | --- | --- |
| Connect hosted onboarding and seller | Hosted provider sandbox | The signed-in synthetic Owner created one test-mode Accounts v2 merchant and completed Stripe-hosted onboarding after the owner accepted the agreement. Stripe reported active cards and payouts. The hosted flow left the public DBA blank. The separately authorized DBA-only update on the same test merchant projected into the v1 public seller field and preserved the statement descriptor. The AtmoShaper Owner confirmed the public seller and descriptor through the hosted application. |
| Buyer and authorized reception | Hosted provider sandbox | Buyer and granted reception staff each opened Stripe Checkout for a separate confirmed appointment at $1.50 USD. The app displayed the recorded seller and statement descriptor. Stripe Checkout displayed the exact seller, amount and sandbox label. Staff without the merchant grant could not view or open the reception checkout. |
| Stripe signed automatic settlement | Hosted provider sandbox | Each successful Checkout recorded one $1.50 direct test charge and one matching durable app receipt with the original merchant and descriptor. Stripe reported the connected account completion event with zero pending deliveries for each case. The clean browser returned to app sign-in before any authenticated recovery. The buyer and authorized reception could each read the corresponding app receipt. |
| Decline | Hosted provider sandbox | Unverified after the browser action ended without a visible result. The exact separate session remained open and unpaid with one pending attempt, no Stripe PaymentIntent and no paid receipt. |
| Abandonment | Hosted provider sandbox | The scoped cancel return led to the buyer's appointment payments list, where the unpaid appointment remained selectable and resumable. Expiring its exact test session at Stripe led to a signed expiry delivery. AtmoShaper recorded an expired attempt and kept the appointment confirmed with no paid receipt. |
| Independent status recovery | Hosted provider sandbox | Browser approval review blocked submission as a possible duplicate. The exact separate test session remained open and unpaid with one pending attempt, no Stripe PaymentIntent and no paid receipt. The dedicated test Connect endpoint was restored and read back enabled after the bounded check. |
| Duplicate submission | Hosted provider sandbox | Reopening the same buyer Checkout reused its only saved Stripe session. Final settlement still produced one charge and one receipt. |
| Response timeout after Stripe accepted Checkout | Simulation | The first Stripe request creates the simulated session and loses its response. The dispatch claim remains, the first-dispatch token is retired, and the retry submits the original parameters and idempotency key. An authoritative expired session cannot reopen the stale URL. |
| Duplicate and out-of-order delivery | Simulation | Pending, successful, repeated and late failure signals leave one payment and preserve the original merchant receipt. |

The 21 focused Stripe Checkout, ingress and reception tests passed at `d535bb69`. The signed ingress simulation also checks the exact Connect account, raw-body authentication, and retry when reconciliation fails.

Stripe Checkout defaulted to saving payment details with Stripe Link. Clearing the optional saving checkbox removed the phone requirement and let the browser submit the official test card. The synthetic transactions moved no real funds.
