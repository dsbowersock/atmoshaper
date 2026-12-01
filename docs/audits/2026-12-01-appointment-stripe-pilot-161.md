# Stripe confirmed appointment pilot

[Stripe acceptance issue #161](https://github.com/dsbowersock/atmoshaper/issues/161) · [Private pilot verification plan](../superpowers/plans/2026-12-01-private-appointment-pilot-158.md)

The hosted payment phase used application revision `7dd347d4` on the isolated Vercel deployment and the synthetic fixture in the separate Neon project. Connected-account Checkout uses the dedicated Stripe sandbox configuration for appointments. The platform’s software membership billing configuration is separate.

| Case | Evidence | Result |
| --- | --- | --- |
| Connect hosted onboarding | Hosted provider sandbox | AtmoShaper's signed-in synthetic Owner created one test-mode Accounts v2 merchant and received a Stripe-hosted onboarding link. The browser displayed Stripe test mode and advanced through password and business-type setup to personal detail verification. Merchant readiness and public seller confirmation are pending. |
| Buyer and authorized reception | Hosted provider sandbox | Pending seller readiness. Separate confirmed synthetic appointments carry $1.50 USD each. |
| Stripe signed automatic settlement | Hosted provider sandbox | Pending. A browser return will be blocked during the two successful cases so only provider delivery can write the initial receipts. |
| Decline and abandonment | Hosted provider sandbox | Pending. Separate appointments let each case assert the absence of a paid receipt while retaining the booking. |
| Independent status recovery | Hosted provider sandbox | Pending. A distinct appointment will use the authorized signed-in status check with the dedicated endpoint temporarily disabled, followed by endpoint restoration and readback. |
| Duplicate submission | Hosted provider sandbox | Pending. Reopening the buyer Checkout will verify that both requests return the same processor session. |
| Response timeout after Stripe accepted Checkout | Simulation | The first Stripe request creates the simulated session and loses its response. The dispatch claim remains, the first-dispatch token is retired, and the retry submits the original parameters and idempotency key. An authoritative expired session cannot reopen the stale URL. |
| Duplicate and out-of-order delivery | Simulation | Pending, successful, repeated and late failure signals leave one payment and preserve the original merchant receipt. |

The 21 focused Stripe Checkout, ingress and reception tests passed at `d535bb69`. The signed ingress simulation also checks the exact Connect account, raw-body authentication, and retry when reconciliation fails.
