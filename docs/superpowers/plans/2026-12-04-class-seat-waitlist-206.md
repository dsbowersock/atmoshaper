# Class seat waitlist

[Issue #206](https://github.com/dsbowersock/atmoshaper/issues/206) starts from integrated source `f2b0180958250169ddb715228ec5ee235e7deb3a`.

1. Add a practice policy and a per-session control on the Calendar class roster. Both default off. Only public, upcoming classes taking individual unpaid reservations can open a waitlist. This includes scheduled course sessions where drop-ins are allowed. Whole-course enrollment and either paid class flow retain their existing reservation and receipt rules.
2. Save one waitlist entry per practice client and session. Require a signed-in client, a currently published session and instructor, and full committed capacity when joining. A waiting client can check the booking page for a seat. Scoped staff can see the waiting participants and seat them from the roster.
3. Let staff release a future, individually reserved, unpaid seat from an enabled session. Restrict release to a reserved seat without a whole-course, group, or attendee payment association. Recheck current policy, schedule, staff scope, participant eligibility and committed capacity under the existing class enrollment lock. Use the existing enrollment row to record the resulting seat. Appointment waitlist records, notices and provider operations remain independent.
4. Verify the public booking and staff Calendar paths on desktop and mobile Chromium against disposable PostgreSQL. Exercise the practice and class settings, joining at capacity, real seat release, self-acceptance and staff placement, replay, concurrent last-seat submissions, staff scope, appointment waitlist independence and existing roster, course and paid checkout paths. Verify the additive migration on fresh and populated databases.

Both switches must be enabled before a class accepts waitlist clients. Turning either switch off pauses the waitlist. Existing entries can be used again when both switches are on and the attendance window still matches. Open seats remain available for ordinary reservations. A waitlisted client can accept from the class schedule while a seat remains available, and staff can place the participant from the roster. A changed schedule requires a fresh entry for the new dates and times.

## Verification

Desktop and mobile Chromium reached the missing practice control on the baseline. After implementation, both profiles joined a full class, resolved concurrent claims for one opening, and placed another participant after a second release. The appointment waitlist entry stayed active throughout.

On application source `57558707c4a27e031977539a3a8f7424156ab7a1`, 203 focused checks passed, including coverage for 45 ordinary browser specs and 90 project assignments. TypeScript, targeted ESLint, and Prisma validation passed. A fresh disposable database applied 104 migrations. A populated upgrade from `43c767f494d6a8f46d9ca8c8aec2de6a9a6abfd7` preserved the existing weekly series, attendance record and appointment waitlist entry. Both new policy switches defaulted to off.

The combined run passed the desktop one-payer, attendee-paid and full-course checks. One desktop roster regression hit a duplicate streamed selector. Chromium pages crashed in the desktop recurring class and class waitlist cases and the mobile attendee-paid case while the host was under memory pressure. The combined run stopped to free the browser slot.

A fresh focused run on `e479f68cb686504d14458514a86a1c6349154b78` passed desktop and mobile. It also verified that an open class offers ordinary booking to a client outside the waitlist and that simultaneous acceptance from two tabs for the same client yields one reservation. The class waitlist settings were reconciled with the appointment fee waiver from #221. Both keep their own policy fields and controls.
