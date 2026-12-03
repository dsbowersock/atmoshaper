# Practice and therapist booking publication

[#141](https://github.com/dsbowersock/atmoshaper/issues/141) adds owner controls in Calendar → Booking settings → Public page. Save the public display name and select practitioners, preview the real booking picker privately, and publish after a visible primary service has a bookable time. Owners can unpublish through the same screen. The public pages share the existing booking sequence and automatic or manual acceptance rules.

The Calendar practice slug and previously configured branded URL do not change with a display-name edit. A listed practitioner's address is allocated once within the practice. Removing someone from the public roster keeps their address reserved for relisting. Named therapist links respect the existing staff-label visibility setting. An explicitly configured roster limits both public queries and new booking submissions.

The migration adds the roster-selection state and nullable practitioner addresses. Explicit legacy publication choices are preserved. Existing branded address pairs with an implicit policy retain public booking eligibility. Other missing policies become drafts and their original address resolves to the unavailable view until the owner publishes. New workspaces start in draft. Paid client scheduling follows the practice eligibility established by #150.

Verify draft isolation, no-service and no-time publication failures, a successful owner publication, both existing practice URLs, provider-specific links, display-name stability, and automatic and manual submissions with synthetic data. Provider payment, cross-practice availability, departure and clinical records are covered separately.
