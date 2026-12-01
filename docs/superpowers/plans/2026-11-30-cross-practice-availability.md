# Cross-practice availability

[#142](https://github.com/dsbowersock/atmoshaper/issues/142) follows the published roster and booking routes from #141.

1. Keep rules, schedules, overrides, service eligibility, resources, and booking limits scoped to the selected practice. Read active blocking intervals for those therapists across practices. In another practice's Calendar, present the time as a read-only Busy event with a synthetic display ID.
2. Keep the existing time-selection summary, which shows the therapist's public label before submission. Match the submitted sequence to the same ordered assignments and times. Keep the therapist route pinned to its listed practitioner and honor the practice's existing staff visibility setting.
3. Before creating, moving, or changing the status of Calendar events that affect availability, update the practitioner's revision inside the same transaction. Acquire practitioners in sorted order for multi-therapist bookings. A competing transaction can then read the committed conflict or retry from a fresh snapshot. Use the same lock for member departure and handoff writes that affect scheduling. Reuse the revision to invalidate normal and limiter-outage public options across practices.
4. Validate with synthetic appointments. Check two separate sets of hours, the privacy of the rendered Calendar, the preview and personal link, the shared cache invalidation, and a synchronized concurrent booking attempt across two practices in disposable PostgreSQL.
