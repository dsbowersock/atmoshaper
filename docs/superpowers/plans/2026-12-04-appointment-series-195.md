# Appointment series preview and scheduling

[#195](https://github.com/dsbowersock/atmoshaper/issues/195) uses the staff Calendar appointment composer. Staff choose a weekly or every-other-week schedule of two to twelve requested times. The read-only preview shows each date in the venue time zone, or in the practice time zone for an appointment without a fixed location. It resolves dates independently across daylight-saving shifts. Skipped or repeated local minutes appear as conflicts alongside provider, venue, calendar and resource conflicts. No occurrence is selected initially.

## Save and replay

The preview signs the actor, submitted appointment details, scheduling revision and eligible positions. The browser submits the signed review and an explicit selection. The transaction rechecks the actor’s current practice, therapist and location authority, locks the practitioner and scheduling dependencies in the same order as individual appointments, and rechecks each selected reservation against current availability. A conflict leaves all selected dates unsaved. Staff can preview again and choose a new subset. An exact replay returns the same series. A replay with different positions requires a fresh review.

The regular staff appointment writer stores a separate Calendar event, appointment, service snapshots, merchant ownership, audit and notification intents for each date. Appointment times start at the reviewed client-facing time. Calendar reservations include preparation and cleanup, and resource bookings use the same room phase and pool allocator as ordinary appointments. Staff can open the series from a Calendar occurrence. Its list uses the viewer’s current location scope and links to the matching Calendar date.

## Editing follow-up

[#196](https://github.com/dsbowersock/atmoshaper/issues/196) can use the durable series ID and each appointment’s ID and original recurrence position. Confirmed positions stay sparse after staff omit dates. Appointment status and reservations belong to each appointment. Public booking groups and existing payment relationships retain their separate lifecycle.

## Verification

Exercise the Calendar composer on desktop and mobile against a disposable database. Include an initial cross-practice busy conflict, a venue-local time, a competing room reservation between preview and save, a selected subset, replay and public room availability. Test daylight-saving expansion and the effect of a skipped wall minute. Verify fresh migration and upgrade from existing ordinary appointment rows.
