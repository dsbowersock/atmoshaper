# Named resources and resource pools

[Issue #191](https://github.com/dsbowersock/atmoshaper/issues/191) started from the integrated fixed-venue waitlist at `5c92c58643005f08b077cdbbab0cf57fa9c05c75`. The staff workflow is Calendar → Services → Resource pools. Staff create or update an interchangeable set, then select it under **Required resource pools** in a service. Existing named item requirements remain under **Required resources**. Service edits keep per-variant assignments unless staff explicitly apply or remove the requirement.

## Allocation

- Three additive tables store practice pools, their active-resource membership, and variant requirements. Existing named requirements and `CalendarResourceBooking` records retain their identities. Pool edits keep the allocation on committed appointments.
- Each pool and named requirement uses a distinct active practice item. Matching can move a flexible requirement to an alternate item to satisfy a more restricted pool. An incomplete match fails as a whole.
- Booking calculates the occupied interval using the existing service timing and any venue hours. The public option keeps its service, providers and client-facing times. The server locks all eligible candidates in item-ID order, checks current occupancy, selects the actual items and writes the existing Calendar reservation rows. Staff see their names on the Calendar event.
- Timed waitlist offers retain their exact item IDs through claim while those items remain eligible. Existing waitlist and prepayment expiry rules still determine when an item becomes available. The ordinary booking form contains no resource identifiers. A booking replay uses its persisted result.
- A couples visit reserves one shared physical room from either one named requirement or one pool. Class publishing keeps its explicit room and includes any additional service requirements. Mobile visit eligibility requires a resource-free service. Pools are practice-wide and existing fixed venue hours still govern which slots appear.
- Staff appointment composition reserves its assigned items for the whole Calendar event. Staff appointment import includes the allocated item IDs in its existing preview and apply comparison. For #192, the starting point is the actual reservation rows. That issue needs its own phase intervals and overlap checks so a released room can be booked while the original service continues.

## Verification

The focused availability test reproduced the missing pool restriction before implementation. The integrated regression selection includes booking traffic and replay, shared Calendar locks, fixed-venue and mobile checks, class entitlement and waitlist traffic. The resource browser fixture uses different providers and competing clients for the last room, then books a third service with the alternate room and named warmer at the same time. All database and browser work uses disposable loopback fixtures.

Both Chromium projects passed on `8ce62a074e972f1d0ffb09b7fdcf95c789c2c02d`, with the integration branch at `0ebe4c1a4f8061149193f9cc4549b364e0ac1a32`. The fixture loaded both clients' choices before sending concurrent submissions. PostgreSQL required a retry during the resource read on each project. One appointment kept the last room, the occupied start disappeared from the other client's availability, and Calendar showed the alternate room and named warmer on the third appointment.

The 160 focused checks passed on the matching application and Node test source at `9c70e78a61f4695255617daff23a4db86092e8c2`. The 162-check CI harness covered the 42-spec and 84-pair browser manifest. TypeScript, changed-file lint, Prisma generation, and schema validation passed. A clean database replayed all 98 migrations. The upgrade from the current integration applied `20261204033000_calendar_resource_pools` and retained the legacy named requirement, resource identity, event and buffered occupancy.
