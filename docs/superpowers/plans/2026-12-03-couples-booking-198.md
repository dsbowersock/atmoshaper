# Couples appointments for #198

[#198](https://github.com/dsbowersock/atmoshaper/issues/198) adds a public
couples visit for a signed-in purchaser and one guest or dependent. The
practice enables booking for others and explicitly offers couples visits on a
primary service. Each offered variant needs one active required room in the
practice. Both appointments use that variant. The ordinary fixed-location
picker remains available. Mobile and waitlist entries use their existing
individual booking workflows.

## Reservations and payment

- The usual public planner finds one pair of distinct eligible therapists
  with the same client start and full reservation. It uses the existing
  practice policy, provider hours, capacity limits, connected busy time, and
  room and timed waitlist occupancy. A preferred provider remains the
  purchaser's therapist. The available companion can use another therapist.
- The public booking action rechecks the listed service, terms, attendee,
  providers, and room under the existing transaction and Calendar locks.
  Both provider events keep the same room interval so the room stays reserved
  while either event is active. The initial booking ignores only its own first
  event when checking the second room write.
- Both appointments use the signed-in purchaser's PracticeClient and one
  explicit couples BookingGroup. Their billing routes and accepted terms
  retain the ordinary merchant snapshots. The existing payment hold handles
  the grouped checkout where online payment is enabled and transport is
  configured.
- Staff approve or decline the pair in a single Calendar request and can see
  the two attendee names in the Combined Calendar view. The purchaser sees
  the pair in one receipt and can cancel both using the ordinary booking
  policy. The companion's link grants read-only access to their appointment.
  The guest receives that link through the existing confirmation or reminder
  setting. The purchaser receives messages for a dependent.

## Follow-up boundary

[#199](https://github.com/dsbowersock/atmoshaper/issues/199) can use
`BookingGroup.couplesBooking` and the two explicitly ordered appointments in
its scoped staff change flow. Retain the original shared room and full period
when changing one attendee or provider. A standalone Calendar drag and an
individual purchaser replacement are disabled for this group. Group-aware
provider, venue, and membership-departure changes should use the same scoped
path. The existing `/calendar/handoffs` route runs venue and entitlement-lapse
proposals and transfer, cancellation, and reassignment for individual
appointments. The `/calendar/team` removal action can create an automatic
departure transfer. #199 must fence or coordinate those paths for couples
before the parent specification is ready so one appointment cannot leave the
shared visit through a separate handoff.

## Verification

The reservation planner test first found zero valid shared-start options.
After the planner update, it offered the intended pair with the same client
window, including each therapist's prep and cleanup. The focused booking
action test holds one synthetic Square checkout and proves that a conflict on
the second therapist rolls back the first appointment and room write. A
replay uses the original receipt. A changed companion conflicts.

The desktop and mobile Playwright scenario uses an authorized service editor,
two purchasers contending for the same pair, an independent therapist who
needs the same room, and a separate guest attendance page. Approval and
decline operate from Calendar, and the guest's synthetic email grants access
to their appointment until the purchaser cancels. The booking and mail
fixtures use disposable local PostgreSQL and loopback delivery.

All six Chromium cases passed on `acafad9fd5dbc8cde3064b6176183919f3402d60`.
The desktop and mobile couples cases verified one winning reservation, the
same room held against a third therapist, a single staff approval, both
attendee labels, authorized receipt access, a companion-only attendance link,
reopening after cancellation, and paired decline. The four fixed-venue cases
covered concurrent booking and the practice-local availability correction.
The exact runtime also passed 177 focused checks, TypeScript, and changed-file
lint. The CI registry passed all 162 harness checks with 40 specs and 80
device and spec pairs.

A fresh database applied all 94 migrations. A populated database at the
previous 93-migration baseline retained the ordinary service, booking group,
purchaser, confirmed appointment, and original timing through the upgrade.
