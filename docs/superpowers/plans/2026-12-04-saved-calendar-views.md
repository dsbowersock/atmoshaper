# Staff Calendar saved views for #224

[Issue #224](https://github.com/dsbowersock/atmoshaper/issues/224) lets current practice members save and reopen named Calendar views with a Day, Week, Month, or Agenda range and optional staff, location, and resource filters.

## Implementation

- Add saved preferences to the current practice membership. This keeps each member's list with their existing workspace identity, including when another practice is selected or the membership is removed. Keep the existing display preferences and account preference sync contracts.
- Read the available selectors from current practice membership, fixed-location grants, and resource bookings. The resource catalog belongs to the practice and has no venue relation. A member with restricted location access can select resources seen on bookings at the locations they can currently view. Save validates the same choices while holding the existing Calendar operator lock.
- Reopen the selected view through the authenticated Calendar route. Keep the selected day and work with the latest authorized schedule. A saved filter that becomes unavailable keeps the practice view empty until the member clears or repairs the filter. Personal and Together continue to use their existing sources. Day, Week, 5-day, Month, and provider display settings remain available through the existing controls.
- Use a seven-day agenda with chronological entries, the existing operational event details, and the Calendar's previous, next, and date navigation. Appointment and resource reservations continue through their existing scheduling actions and use the same blocking intervals.

## Verification

- Exercise the normal browser route on desktop and mobile Chromium. Save and reopen all four ranges, check the three filters separately, update an appointment after saving, and verify account, practice, membership, and fixed-location isolation.
- Apply the membership migration to a disposable PostgreSQL database that already includes the integrated migrations. Run the focused Calendar, permissions, and reservation checks and validate the schema, TypeScript, lint, and browser lane selection.
