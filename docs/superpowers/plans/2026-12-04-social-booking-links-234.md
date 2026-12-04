# Social booking links

[Issue #234](https://github.com/dsbowersock/atmoshaper/issues/234) uses the published booking page and the first-party attribution from [#235](https://github.com/dsbowersock/atmoshaper/issues/235).

1. Add a social booking link choice to the practice share card in Calendar → Booking → Public page. A practice owner or staff member with view and change access for every location and unassigned bookings can copy the practice URL or a current primary service offer URL. Use the active branded URL when configured. The existing publication and scheduling access checks cover the practice, and service choices use current public catalog and roster eligibility.
2. Send clients to the ordinary booking page. A service choice preselects a published offer. The public flow rechecks the service, dates, providers, booking rules, and terms at booking time. Carry the first-party label through the existing sign-in return and persist `SOCIAL_LINK` on the accepted booking group for Calendar reports.
3. On disposable PostgreSQL, exercise copying, real sign-in, a schedule and terms change after copying, booking review, receipt, report attribution, and publication withdrawal on desktop and mobile Chromium. Cover restricted access, excluded offers, and stale or unsupported source claims at the existing booking seams.

## Partner verification

This work covers practice-owned links pasted into social profiles or posts. Meta Page and Instagram booking actions require a supported partner, an eligible synthetic Page or business profile, and authorized configuration and acceptance testing. Keep #234 open for this provider check. [Meta action buttons](https://en-gb.facebook.com/business/news/instagram/making-it-easier-to-do-business-on-instagram/)
