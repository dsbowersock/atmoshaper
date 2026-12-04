# Recurring classes (#204)

## Staff and client workflow

- In Calendar, choose **Create class**. Set the first start, service, instructor,
  room, and seat capacity. Choose a weekly or every-other-week schedule and enter
  2–12 total sessions, including the first. Client-facing series use the existing
  class publication rules.
- The schedule repeats in the practice's local time zone. A nonexistent or
  ambiguous local start needs a different time. An unavailable instructor or
  required resource on any date prevents publication and identifies the date.
- Open any occurrence from Calendar or the other-session links on its roster.
  Staff can manage attendance independently. Owners and staff can move an
  unbooked occurrence from that roster. The current booked-time restriction
  protects seats already accepted at a specific time.
- The public schedule offers the individual occurrences through the one-off
  seat flow. #205 owns course-wide enrollment and drop-in rules. #206 owns the
  class waitlist.

## Persistence and scheduling

1. Add a practice-scoped series record and optional position on each class.
   Leave existing class, reservation, and attendee identifiers intact.
2. Resolve all session starts in the practice time zone before opening the
   publication transaction. Hold the provider, operator, and resource locks
   through the conflict checks and writes. Persist an ordinary event, class,
   room reservation, and audit record per occurrence in one transaction.
3. Keep rescheduling on the existing event engine. Preserve the service
   duration and buffers when moving the selected occurrence. Send the rendered
   start and end to reject stale edits. Publish calendar synchronization only
   after the database transaction commits.

## Verification

- Verify fresh migration and upgrade from the one-off class schema on disposable
  PostgreSQL. Exercise the original and recurring class journeys on desktop and
  mobile Chromium, including late-date conflict rollback, independent rostering,
  attendance, and a one-occurrence move.
- Check local dates across daylight-saving changes, existing Calendar and class
  behavior, Prisma generation and validation, TypeScript, and targeted ESLint.
