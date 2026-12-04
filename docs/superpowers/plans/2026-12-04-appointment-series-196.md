# Staff changes to an appointment series

[Issue #196](https://github.com/dsbowersock/atmoshaper/issues/196) continues the [series composer in #195](2026-12-04-appointment-series-195.md). From a Calendar appointment, staff open **Appointment series** and manage an upcoming occurrence. They can edit its date and time or cancel it. The form shows the count for each permitted scope.

## Scope and timing

**This appointment** selects the chosen occurrence. **This and future appointments** includes that occurrence and later positions in the original schedule, even after an earlier occurrence moves out of date order. **Entire series** includes all upcoming confirmed occurrences where service has yet to start. Completed, cancelled, past and started appointments retain their history. Omitted dates from the original preview remain omitted. A scope is available only when the actor can change every included appointment.

Bulk moves apply the anchor's local date and time change to each selected occurrence's current local time. Each date resolves independently in its booked venue or practice time zone. An ambiguous or skipped local minute fails the change. Client duration, buffers, room assignments and room phases follow the occurrence. Provider hours and personal or imported busy intervals, current venue hours and exact room availability are checked at every target. Conflicts leave the whole scope unsaved.

## Commit and lifecycle

The action rederives the scope on the server using the stored original positions. It checks the rendered revision, current provider and location grants, and the selected schedule under the practitioner, practice, Calendar, room and appointment locks. It validates the complete schedule before updating any selected occurrence. Overlaps within the requested change are checked as well as conflicts with external reservations. After validation, the same transaction clears the old blocking intervals before installing the checked reservations. This lets a moved occurrence take another selected occurrence's former slot while preserving PostgreSQL's immediate overlap constraint.

A move retains the appointment identity, booked service and venue snapshots, merchant relationships and payment records, while resetting time-dependent progress and ending any previous card fee authorization for the old time. Cancellation preserves the appointment and its billing records, marks the appointment and Calendar event cancelled, and frees its reservations. A moved or cancelled reservation records normal Calendar audit and notification intents. Waitlist releases and Google Calendar synchronization follow the existing post-commit paths.

## Verification

The focused schedule test covers the original weekly expansion, daylight saving, individual date exceptions and invalid local times. The signed-in desktop and mobile Calendar test exercises sparse selection, a location grant revoked after rendering, stale edits, provider and phased room conflicts, all three move and cancellation scopes, a one-week move into a selected occurrence's former slot, historical occurrence preservation and retained synthetic payment links. The browser test uses a dedicated loopback database and inert provider configuration.

The verified application and test source is `2bf1d6b31b5f71aea4c0d45dabd24dfa73e0a4a6` over integration `bbff6d34c5ae889883e240a076ae2e3ae5065ed5`. Desktop and mobile Chromium both passed the complete staff journey. The focused checks passed 57 of 57, and TypeScript, targeted ESLint and Prisma generation and validation passed. All 106 committed migrations applied to the fresh disposable database. The browser fixtures removed their synthetic practices, series and payment rows. A rolled-back temporary PostgreSQL probe reproduced the old overlap failure and verified that both new reservations retain their blocking status after replacement.
