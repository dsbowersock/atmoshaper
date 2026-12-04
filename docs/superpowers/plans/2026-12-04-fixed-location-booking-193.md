# Fixed practice location booking

[Issue #193](https://github.com/dsbowersock/atmoshaper/issues/193) adds published fixed locations with weekly opening hours and a time zone. Practice owners and staff use **Calendar → Booking → Locations** to add a venue, edit its public address, set its hours, and control booking visibility. A venue follows the existing public page publication gate. A practice with no published fixed location keeps its existing booking and location-label behavior.

## Scheduling contract

1. Resolve the selected location inside the booking's practice and require publication before offering slots. Use the venue's zone for the public week, grid, and hours. Evaluate provider schedules and policy limits in their existing practice zone. Convert both sets of hours to instants before determining whether prep, service, processing, and cleanup fit.
2. Treat venue windows as local half-open intervals. Adjacent windows may cover a reservation spanning midnight. For a venue open overnight, staff enter the first day's end as 24:00 and the second day's start as 00:00. At a forward clock change, missing wall times yield no slots. At a backward clock change, clients can select either occurrence of a repeated time if its occupied interval fits.
3. Use the existing provider-wide lock and shared Calendar, timed offers, imported busy time, and resource conflict checks. Public availability projects only eligible times from those private conflicts. Keep provider eligibility and existing resource requirements independent of the venue.
4. Include the fixed location ID and publication revision in the exact option identity. Recheck the venue under the practice lock before inserting. Store the accepted label, public address, zone, and hours with the appointment. A later venue edit preserves the original receipt, client booking view, and payment confirmation.
5. Preserve practice-ID waitlist preferences and existing exact opening links. Individual fixed venues in future waitlist matching need their own release and offer acceptance with the timed guest flow from #186. Mobile visits and travel buffers (#194), location-specific role grants (#222), and saved Calendar filters (#224) have separate work.

## Verification

- Test fixed location identity, foreign practice rejection, a provider's private overlapping event, spring and autumn clock changes, and continuous hours through midnight at the availability seam.
- Exercise the staff form and the public browser journey on desktop and mobile in disposable PostgreSQL. Race two bookings at different venues for the same provider and instant, then reopen the confirmed receipt after staff renames the venue.
- Apply migration `20261204010800_practice_fixed_locations` on fresh and existing fixtures. Verify that preexisting appointments and their practice location labels are carried forward without rewriting stored rows.
