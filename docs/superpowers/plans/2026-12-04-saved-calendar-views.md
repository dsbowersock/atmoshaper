# Staff Calendar saved views for #224

[Issue #224](https://github.com/dsbowersock/atmoshaper/issues/224) lets current practice members save and reopen named Calendar views with a Day, Week, Month, or Agenda range and optional staff, location, and resource filters.

## Implementation

- Add saved preferences to the current practice membership. This keeps each member's list with their existing workspace identity, including when another practice is selected or the membership is removed. Keep the existing display preferences and account preference sync contracts.
- Read the available selectors from current practice membership, fixed-location grants, and resource bookings. Resource records belong directly to the practice. Members with restricted location access can select resources used on bookings at the locations they can currently view. Save validates the same choices while holding the existing Calendar operator lock.
- Reopen the selected view through the authenticated Calendar route. Keep the selected day and work with the latest authorized schedule. A saved filter that becomes unavailable keeps the practice view empty until the member clears or repairs the filter. Personal and Together continue to use their existing sources. Day, Week, 5-day, Month, and provider display settings remain available through the existing controls.
- Use a seven-day agenda with chronological entries, the existing operational event details, and the Calendar's previous, next, and date navigation. Appointment and resource reservations continue through their existing scheduling actions and use the same blocking intervals.

## Verification

- Exercise the normal browser route on desktop and mobile Chromium. Save and reopen all four ranges, check the three filters separately, update an appointment after saving, and verify account, practice, membership, and fixed-location isolation.
- Apply the membership migration to a disposable PostgreSQL database that already includes the integrated migrations. Run the focused Calendar, permissions, and reservation checks and validate the schema, TypeScript, lint, and browser lane selection.

## Local results

- Desktop and mobile Chromium passed the saved view journey at `c402a825`. The tests exercised four saved ranges, intersecting filters, live appointment changes, account and workspace isolation, a stale save after venue permission revocation, and reopening after venue or membership revocation.
- Mobile verification exposed a clipped saved list in the original popover. The rerun covered both opening and saving in the viewport-bounded dialog.
- The populated disposable PostgreSQL upgrade preserved the existing member and Calendar grant and added an empty saved-view list. The existing location-permission browser journey passed on both devices earlier in the branch.
- The subsequent reconciliation with `528592d1` brought Square deposits and its browser registration into the branch. The saved-view source and corresponding browser fixture stayed identical to the tested version. The combined inventory assigns both Chromium projects to each of its 55 ordinary browser specs.
- Desktop and mobile Chromium passed again after the navigation correction. After venue access was revoked, jumping from a historical date to today kept the unavailable-view message and the empty schedule. A focused component check reproduced the lingering loading state on the previous source and passed for missing and revoked views on the corrected source. The correction also passed 69 focused Calendar checks, both lane inventory checks, TypeScript, targeted lint, and Prisma validation.
