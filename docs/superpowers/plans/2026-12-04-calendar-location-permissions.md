# Calendar role and location permissions for #222

[Issue #222](https://github.com/dsbowersock/atmoshaper/issues/222) adds owner-managed Calendar visibility and booking changes to the fixed-location model from #193.

## Permission behavior

Owners keep access to their complete practice. Owners set Staff and Therapist role defaults under Practice team → Calendar permissions. A member can inherit each capability or receive an explicit replacement scope. Each scope can include all fixed locations, selected fixed locations, and items without a fixed location. Choosing selected locations with every box clear denies that capability. Current memberships without configured permissions retain their established role behavior. Therapist ownership checks continue to limit schedule changes, request reviews, and class roster access to the established role boundaries.

A booking change requires visibility and change permission for the affected location. A replacement that releases an original booking also checks the original location. Locationless appointments, classes, reminders, and practice availability use the existing unassigned scope. Staff-created fixed-location appointments retain their selected venue and time zone. Provider and room conflicts remain authoritative across every location, including appointments outside the staff member's view.

## Implementation and validation

- Resolve location authorization from current practice membership and persist role policies on the practice and individual overrides on membership rows. Validate selected venue IDs within the exact practice. Deleting the membership removes its overrides.
- Apply permission predicates before listing Calendar events, requests, waitlist entries, and reception records. The Square receipt applies merchant and current private-pilot authority together with Calendar visibility. Square fee review checks current Calendar visibility for the appointment before using the merchant grant. Scope class roster detail and sidebar counts. A permission revision forces the next sidebar request to use current authority, including after revocation.
- Recheck write permission inside the existing practice lock on booking creation, changes, requests, roster attendance, imports, staff-led waitlist offers, check-in and service start. Read-only staff can see progress for appointments they can view. The account and guest check-in paths use the existing booking credential. Sending or withdrawing a generic staff-led opening requires unassigned access as well as access to the request location. Updating the permission revision on the same row invalidates a stale serializable snapshot. Continue to lock provider and resource reservations in the existing order.
- Verify the owner form, inherited and individual permissions, same-practice venue isolation, direct roster access, sidebar counts, and a stale submission after revocation in desktop and mobile Chromium. Verify fixed-location public booking, competing reservations, and the existing class roster journeys against disposable local PostgreSQL.
- Reuse the same membership and location checks for follow-up Calendar features. Refunds and capacity overrides have separate authorization in #223.
