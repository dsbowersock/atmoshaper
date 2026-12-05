# Practice booking windows and workload limits

[Issue #190](https://github.com/dsbowersock/atmoshaper/issues/190) extends the appointment booking policy in [spec #178](https://github.com/dsbowersock/atmoshaper/issues/178).

## Staff workflow

- Use **Calendar → Availability** for recurring provider hours and date-specific overrides. Continue resolving overrides, effective weekly schedules, and the older fallback weekly rules in their existing order.
- Use **Calendar → Booking → Booking rules** for minimum notice, the advance window, and which clients can book online. The default admits new and returning clients. A restricted mode verifies the appointment recipient before making times available.
- Keep provider rest, daily and weekly appointment limits, and massage-minute limits in **Providers** and **Capacity**. The appointment week starts Monday in the practice time zone. Past work in the current period contributes to the limit.

## Implementation

1. Add an open-by-default practice eligibility setting. Confirm history within the practice through the signed-in client's own identity or a recipient-verified waitlist opening. Ignore cancelled, no-show, pending, and future bookings when determining prior visits. Earlier records remain valid as client history. People booking for another attendee can contact the practice when that attendee cannot be verified online.
2. Use the same eligibility decision in the public route and final booking transaction. Keep restricted availability outside the shared cache. Protect practice and provider policy changes with the existing Calendar lock sequence. Preserve the explicit shorter waitlist notice window for exact offers.
3. Align availability and the final workload check so earlier completed and still-confirmed appointments count in the relevant period. Limit the history read to the recent period and the provider's possible rest window.
4. Confirm settings and stale submissions on the existing desktop/mobile public booking and staff Calendar seams. Verify both client groups, schedule exceptions, notice and advance windows, capacity, and continued visibility of a compatible prior booking. Run focused tests against disposable PostgreSQL.

## Verification

- The baseline HTTP regression found no eligibility control and exposed a time after an earlier appointment exhausted the daily limit. The combined share baseline also displayed an empty schedule to guests under a restricted policy. The corrected embed explains the restriction and links to sign-in through the public booking page with the selected service.
- The populated local PostgreSQL upgrade retained an existing policy's notice and advance settings, assigned open eligibility, and preserved its confirmed appointment and Calendar event. A restricted policy can recognize an earlier guest booking after the client signs in with the email used for that visit.
- The desktop and mobile journeys cover recurring hours and an exception, advance and notice windows, earlier workload, stale availability after a capacity change, both eligibility modes, and preservation of an existing booked appointment. Exact waitlist openings keep their separate notice window and can use an already verified claim to identify a guest.
- Staff conversion uses the current waitlist recipient's verified account and practice client record. The regression uses a recipient with a completed visit under an older guest record and a staff account with no visit history. The new-client rule shows feedback in Requests and leaves the entry open. The returning-client rule confirms it for the recipient.
