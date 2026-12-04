# Social booking links

[Issue #234](https://github.com/dsbowersock/atmoshaper/issues/234) uses the published booking page and the first-party attribution from [#235](https://github.com/dsbowersock/atmoshaper/issues/235).

1. Add a social booking link choice to the practice share card in Calendar → Booking → Public page. A practice owner or staff member with view and change access for every location and unassigned bookings can copy the practice URL or a current primary service offer URL. Use the active branded URL when configured. The existing publication and scheduling access checks cover the practice, and service choices use current public catalog and roster eligibility.
2. Send clients to the ordinary booking page. A service choice preselects a published offer. The public flow rechecks the service, dates, providers, booking rules, and terms at booking time. Carry the first-party label through the existing sign-in return and persist `SOCIAL_LINK` on the accepted booking group for Calendar reports.
3. On disposable PostgreSQL, exercise copying, real sign-in, a schedule and terms change after copying, booking review, receipt, report attribution, and publication withdrawal on desktop and mobile Chromium. Cover restricted access, excluded offers, and stale or unsupported source claims at the existing booking seams.

## First-party verification

Desktop Chromium passed on `ab1a9b1d`. Mobile Chromium passed on `ecb3ec17`, which includes the mobile test's font and scroll readiness checks and the #220 integration through `a5fe0e1d`. The first desktop attempt lost its Chromium renderer. The fixture now closes each actor's browser context before opening the next one. A mobile tap opened an adjacent disclosure while the page was settling.

On both devices the owner copied a practice link and a selected service link, and staff could copy the practice link before their location scope was restricted. Both links reached the ordinary sign-in gate. The service and source survived credential sign-in. The selected appointment used the newer schedule, cancellation terms, and manual approval policy. The booking receipt showed the updated arrival, and Calendar's social booking link count was one. Removing the service dropped the preselection from the old link. Unpublishing the practice disabled booking from the copied address.

The reconciled candidate passed focused booking action, publication, sharing, URL, and report tests. The action accepted ordinary bookings with unsupported, forged, and foreign-practice channel claims while leaving the channel unset. Changed-file lint, TypeScript, Prisma validation, and the inherited disposable database upgrade passed.

## Partner verification

This work covers practice-owned links pasted into social profiles or posts. Meta Page and Instagram booking actions require a supported partner, an eligible synthetic Page or business profile, and authorized configuration and acceptance testing. Keep #234 open for this provider check. [Meta action buttons](https://en-gb.facebook.com/business/news/instagram/making-it-easier-to-do-business-on-instagram/)
