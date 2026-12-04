# Timed room moves during a service

[Issue #192](https://github.com/dsbowersock/atmoshaper/issues/192) builds on the #191 shared resource allocator at `886105438ac3d094e8754fc1f1b49757f8c56118`. Calendar → Services lets practice staff choose the first room, the second room, the move time in minutes from the client-facing start, and whether to release or keep the first room. Each room can come from a named resource or a resource pool. The move applies to every active variant and must occur before the shortest active variant ends. Additional required resources still cover the full reservation.

## Scheduling

- The first room opens with prep. The second room opens at the move and covers processing and cleanup. The first room is either released at the move or reserved until the full reservation ends. The provider covers the buffered interval and any passive processing. All overlaps use half-open intervals so another booking can start at the exact release boundary.
- Public booking returns the established client times and uses a public service version in the selected option. Room identities and private occupancy stay server-side. The submit transaction rechecks the current catalog, locks all eligible room IDs through the shared Calendar allocator, and stores each actual interval. A committed booking uses the existing replay receipt.
- Staff appointment composition schedules phase windows in service order. Calendar moves translate the committed room intervals, including after a catalog edit, and decline a duration change that would invalidate them. Staff review and handoff check the actual room intervals. Appointment imports require explicit buffered time that can contain both phases and compare the actual room intervals between review and apply.
- A timed waitlist offer stores the provider's full interval and the exact room intervals. Candidate searches, other appointment and class availability checks, and the claim use those intervals. The claim retains the actual room identities. A changed phase configuration requires a new offer. Historical timed offers with no stored room windows still hold their original full interval.
- A room move is available for office appointment services. Couples and classes use separate services with their existing room rules. Mobile services still require no office resources.

## Data and verification

The migration adds the optional service move and timed-offer room windows. The existing Calendar room rows keep their identities and intervals. A staff event can reserve the same room during separate service items, so the uniqueness index also includes the room start.

The move time is a whole number of minutes from the client-facing start. For a 15-minute move in a 45-minute appointment with five minutes of prep, ten minutes of processing, and five minutes of cleanup, a 3:00 PM client start holds the therapist from 2:55 PM through 4:00 PM. The first room releases at 3:15 PM or stays reserved through 4:00 PM. The second room runs from 3:15 PM to 4:00 PM. The client still sees 3:00 PM to 3:45 PM.

The shared regression checks availability at both phase boundaries, provider conflicts during processing and cleanup, timed-offer resource windows, and rejection of changed exact offers. The browser journey verifies staff setup, the public receipt, both room policies, Calendar room labels, and independently recorded provider unavailable time on desktop and mobile. Migration checks use disposable loopback databases with an existing named room booking on the #191 schema and a fresh migration replay.
