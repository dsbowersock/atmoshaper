# Appointment waitlist design and delivery plan

December 3, 2026. The owner confirmed the appointment waitlist design as a baseline. Product decisions are recorded in the [parity audit](../../audits/2026-12-03-scheduling-booking-parity.md#agreed-direction). The implementation sequence and persisted representation below are proposed.

## 1. Entry and preferences

- Extend the current appointment waitlist and keep existing open entries usable. Check how saved provider choices work today before assigning a strict or flexible meaning to old entries.
- Let clients set a service variant and add-ons, acceptable dates and times, and relevant provider or location requirements and preferences. Offer a private path to review or leave the waitlist. Permit entry when only unsuitable openings are available.
- Support an entry tied to an existing appointment. Preserve the original appointment, its payment relationship, and accepted terms until the move succeeds. Apply the existing reschedule rules and show any new provider, location, price, or terms for explicit confirmation.
- Close an entry after the client leaves, their last requested window passes, or they book a matching appointment through any channel. A declined, withdrawn, or expired offer leaves the entry active.

## 2. Opening detection and matching

- Start from the scheduling operations that make time newly bookable, including cancellation, rescheduling, added availability, and removed blocks. Recalculate with the ordinary booking rules before matching any entry. Account for the published roster, service eligibility, pressure or workload limits, hours, prep, processing, cleanup, and booked resources.
- Use the practice's normal notice cutoff unless it configured a shorter waitlist cutoff. Leave time for required approval, card setup, or checkout before offering the opening.
- Associate notifications and timed offers with a specific bookable interval and service choice. Recheck after a change to the opening. Each entry and each client may have one active timed offer per practice. Several exact openings may appear in a first-come notification.
- Rank by longest waiting by default. If enabled, prioritize the higher-priced eligible service. The proposed tie-breaker is longest waiting. Record an authorized staff override with its reason.

## 3. Release modes and reservation

| Mode | Client experience | Practice behavior |
| --- | --- | --- |
| First-come notification | The client can select an exact opening and start the usual booking process. | Alert matching clients. Validate availability at claim time so simultaneous claims cannot overbook. |
| Timed offer | One verified client can claim the reserved opening before the displayed deadline. | Use the full occupied interval for the reservation. Default the offer window to 15 minutes, allow a practice setting, and shorten it near the start time. When an offer ends, recheck the slot before offering it to the next client or returning it to public booking. |
| Staff-led release | Staff send a targeted alert or a timed offer to the chosen client. | Use the same availability, consent, messaging, and claim rules as the selected release method. |

The proposed implementation uses the existing scheduling authority for provider and resource occupancy. Waitlist notifications describe openings. Every reservation passes through the scheduling transaction. Choose the persisted representation during implementation design after checking the current event and payment-hold contracts. Keep offer, claim, and booking lifecycles distinct.

An authorized staff member can withdraw an offer when the opening is no longer available. Record the reason, notify the client, preserve the entry, and verify the slot before another release. Repeat handling of the same opening, release, or claim should produce one commitment and one corresponding notice per selected channel.

## 4. Claim, communication, and payments

- Verify that the claimant is the intended recipient before exposing an exclusive offer or committing a booking. Use the matching signed-in account or verify the guest contact when guest booking is allowed. Recheck the client's eligibility and current practice policies when the claim is made.
- Support the client's choice of email, opt-in SMS, or both. Give messages the exact opening and a way to leave the waitlist. Carry only the scheduling details needed for that message. Keep clinical data within the existing local-first boundary.
- Acceptance uses normal booking policy to confirm, request approval, collect required card details, or start payment. The offer deadline and checkout deadline are separate. Once the booking flow accepts a claim, coordinate the reservation and the ordinary pending approval or payment hold so an expiry or retry cannot release a time still reserved by the other workflow.
- For a reschedule, retain the earlier booking if the claim, approval, or payment fails or expires. Preserve the existing payment and accepted terms until the practice's existing rules authorize any change. Verify any operations involving a different price or provider through the normal payment and appointment flows.

## 5. Work order and verification

| Increment | Work | Acceptance evidence |
| --- | --- | --- |
| Entry and matching | Preferences, entry management, matching with real booking availability, staff visibility. | A flexible provider entry qualifies when the preferred therapist is unavailable. A required-provider entry stays ineligible for that opening. Existing entries keep their behavior. A matching booking made elsewhere closes the relevant entry. |
| First-come and staff release | Detect new bookable time, issue exact-slot alerts, enforce claim and notification rules. | A cancellation and a manually opened block both produce the expected alert. Two clients claim the same opening concurrently. Only one gets the appointment or hold. |
| Exclusive timed offers | Reserve the full provider and resource interval, cap active offers, implement expiry and withdrawal, and support both priority settings. | Public booking and staff Calendar see consistent occupancy. Expiry progresses once to the next eligible client. An invalidated slot produces a withdrawal and leaves the client's entry active. |
| Booking and reschedule integration | Use existing guest, approval, payment, and reschedule policies and explicit terms acceptance. | An identity mismatch is rejected. Approval and payment use their normal deadlines. A failed change leaves the original appointment and its payment intact. |

Use synthetic data for concurrent claims, retries, overlapping provider and resource buffers, daylight-saving transitions, guest verification, policy changes, and handling of expired payment. Verify the desktop and mobile booking surfaces and the staff Calendar. Test provider and message integrations through the applicable approval gates.

The appointment waitlist is the first improvement in the broader parity effort. Classes and courses have their own roster, capacity, and attendance requirements. Review which parts of the waitlist can serve that domain when its booking and capacity model is defined.
