# Appointment waitlist entry lifecycle

[#179](https://github.com/dsbowersock/atmoshaper/issues/179) extends the existing public booking picker and the Calendar requests list. A client can join for a better match even while the picker shows bookable times. Joining validates the published service catalog and booking access within the existing rate-limited request transaction.

## Scheduling data

- Entries retain their selected primary variant, add-ons, pressure preference, and selected provider. The picker adds up to five date and time windows in the displayed practice time zone. The server stores sorted, merged UTC windows and the original time zone. An appointment must fit inside one window from client-facing start through finish. The last window end is the entry expiry.
- A required provider must deliver the primary service. A preferred provider can guide ranking among eligible openings. The current location choice represents the practice's single published fixed site and uses the practice ID as its key. Fixed multi-location booking under [#193](https://github.com/dsbowersock/atmoshaper/issues/193) will need to carry that site identity forward when it introduces location IDs.
- Existing entries keep their service selection, preferred start, and provider selection. Staff can still use their existing conversion path, including choosing another provider. A legacy entry has no automatic expiry.

## Ownership and integration

- Signed-in clients can see and leave entries under their account from **My waitlist entries**. New guests can reopen the management page in the browser that joined. The page address contains the entry ID, while the one-entry browser cookie proves ownership and the database stores its digest. A legacy guest entry stays available to staff under the existing process.
- Use `openWaitlistEntryWhere(now)` for active candidates. The stored last-window deadline makes expiry effective as soon as the deadline passes. Calendar hides elapsed entries and the owner sees **Expired**. Leaving and staff conversion guard the same open row in their write, so both cannot succeed.
- Opening and booking follow-ups under [#180](https://github.com/dsbowersock/atmoshaper/issues/180) and [#181](https://github.com/dsbowersock/atmoshaper/issues/181) can use `appointmentMatchesWaitlistRequirements` for strict provider, location, and client-facing interval checks after resolving ordinary bookable availability. Preference ranking, alerts, and closure after a matching booking belong to those follow-ups.

## Verification

Exercise joining while another time is bookable, add-on and preference readback, a guest reopening and leaving, visibility from Calendar, access from a different account, and expiry alongside an existing entry. Run the desktop and mobile booking suites, replay and transaction tests, and Prisma migration checks using disposable synthetic data.
