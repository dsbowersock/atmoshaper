# Scheduling, booking, and Calendar integration for #178

[Specification #178](https://github.com/dsbowersock/atmoshaper/issues/178) owns the acceptance criteria. The integration branch `codex/spec-178` started from verified GitHub `main` at `dc1b0b3079f5227444f11a68807a250cf7b25e67`. It then incorporated main commit `36b3deac4f12c48c746e93267f87cfef13dff094`, which introduced the isolated offline browser job and the trusted review-coverage workflow.

## PR #237 release scope and final review

- #234 uses a standard Instagram profile link to the AtmoShaper public booking page. The exact `37d1d9ba` desktop and mobile artifact passed both social-link cases, including selected service, current availability and terms, and staff attribution. Publishing and checking the actual profile link is release setup for the approved live destination.
- #232 resumes after Apple account access is restored and an isolated calendar and revocable test credential are available. #233 resumes when at least five participating practices with Google Maps listings are ready. #236 resumes when a practice selects an outside service it wants to use. All three issues remain open.
- An import email claim stays in place when delivery is uncertain. #240 tracks recovery using an approved mail transport that can deduplicate or verify acceptance. Standalone handoffs preserve linked visits and accepted payment terms. #239 tracks coordinated reassignment and the client approval policy.
- Add guest-requested link recovery for the email recorded for the booking. Preserve signed expiry and appointment scope. Use inert mail to verify correct recovery and denial for a changed recipient or booking, and apply the existing request limits.
- Recover a class attendee payment only with a Stripe Checkout session positively matched to the original attempt and merchant. The canonical provider result remains the authority for the seat. #241 tracks the case where a Checkout session cannot be found and the original request needs authoritative reconciliation.
- Verify the focused corrections, then publish one bounded correction range for Codex, CodeRabbit, and hosted CI. Verify the recorded range and exact PR head before marking the PR ready. Merge and publication require their own approval.

## Implementation order

- Start with waitlist entry (#179), preview and import (#226), and booking self-service (#211) in separate worktrees. Move #180, #227, and #212 forward as those changes are integrated. These paths converge for the synthetic solo-practice switch (#228).
- Keep provider and room occupancy authoritative across waitlist holds, appointment variants and itineraries, and classes. Test the full reserved interval and keep the client-visible appointment time and accepted terms stable. Use the existing transaction and Calendar concurrency boundaries for each new write path.
- Advance independent scheduling, team, class, and operations tickets as worktrees become available. Before two tickets edit a common booking action or Prisma model, agree on the shared change and migration ownership. Pull and integrate changes before starting dependent tickets.
- Verify payment, messaging, provider, and channel behavior with inert or approved test adapters. For a ticket that requires credentials or partner verification, record which acceptance criterion is blocked and leave the ticket open. Keep clinical records in the existing local-first workflows. Live and hosted operations require their own approval.

## Acceptance and reviews

- Run the existing desktop and mobile booking and staff Calendar journeys. For contention and replay, add focused tests at the existing reservation or provider boundary. Exercise migrations only against the disposable local synthetic database.
- Record each integrated batch, its head, the validation results, and the newly unblocked tickets. Treat integrated and tested work as satisfying dependencies while issues await a PR merge.
- Keep one draft pull request. Use closing references for tickets whose acceptance criteria pass. Use the parent as a tracking reference until the whole specification is delivered. Verify CI and the Codex and CodeRabbit review range, head, and changed paths. After grouped corrections, verify the correction range and current-head CI before marking the PR ready.
- Keep Vercel Git deployments disabled for the exact integration branch through `vercel.json` while GitHub CI runs. Deployment approval is separate from the push and draft PR.

## Native dependency graph

GitHub recorded 58 open sub-issues and 44 blocking links at the initial read on December 3, 2026. The right column lists each ticket’s direct blockers. The live GitHub links govern scheduling if the graph changes.

| Ticket | Workflow | Blocked by |
| --- | --- | --- |
| [#179](https://github.com/dsbowersock/atmoshaper/issues/179) | Join and manage the appointment waitlist | — |
| [#180](https://github.com/dsbowersock/atmoshaper/issues/180) | Fill a cancellation by first-come email | #179 |
| [#181](https://github.com/dsbowersock/atmoshaper/issues/181) | Close entries after a matching booking | #179 |
| [#182](https://github.com/dsbowersock/atmoshaper/issues/182) | Offer openings from schedule changes | #180 |
| [#183](https://github.com/dsbowersock/atmoshaper/issues/183) | Reserve and claim a timed offer | #180 |
| [#184](https://github.com/dsbowersock/atmoshaper/issues/184) | Advance timed offers in priority order | #183 |
| [#185](https://github.com/dsbowersock/atmoshaper/issues/185) | Send or withdraw a staff-led offer | #183 |
| [#186](https://github.com/dsbowersock/atmoshaper/issues/186) | Let verified guests claim timed offers | #183 |
| [#187](https://github.com/dsbowersock/atmoshaper/issues/187) | Send opt-in SMS waitlist notices | #180 |
| [#188](https://github.com/dsbowersock/atmoshaper/issues/188) | Match category-only waitlist requests | #180 |
| [#189](https://github.com/dsbowersock/atmoshaper/issues/189) | Publish provider-specific service offers | — |
| [#190](https://github.com/dsbowersock/atmoshaper/issues/190) | Apply practice booking windows and workload limits | — |
| [#191](https://github.com/dsbowersock/atmoshaper/issues/191) | Book services using named resources and pools | — |
| [#192](https://github.com/dsbowersock/atmoshaper/issues/192) | Release a vacated room between service phases | #191 |
| [#193](https://github.com/dsbowersock/atmoshaper/issues/193) | Book across fixed practice locations | — |
| [#194](https://github.com/dsbowersock/atmoshaper/issues/194) | Book mobile visits with travel buffers | #193 |
| [#195](https://github.com/dsbowersock/atmoshaper/issues/195) | Preview and book an appointment series | — |
| [#196](https://github.com/dsbowersock/atmoshaper/issues/196) | Edit or cancel an appointment series | #195 |
| [#197](https://github.com/dsbowersock/atmoshaper/issues/197) | Book for a guest or dependent | — |
| [#198](https://github.com/dsbowersock/atmoshaper/issues/198) | Book a couples visit | #197 |
| [#199](https://github.com/dsbowersock/atmoshaper/issues/199) | Change one part of a couples booking | #198 |
| [#200](https://github.com/dsbowersock/atmoshaper/issues/200) | Book a multi-service visit | — |
| [#201](https://github.com/dsbowersock/atmoshaper/issues/201) | Change one service on an itinerary | #200 |
| [#202](https://github.com/dsbowersock/atmoshaper/issues/202) | Book concurrent service packages | #200 |
| [#203](https://github.com/dsbowersock/atmoshaper/issues/203) | Book a one-off class with a roster | — |
| [#204](https://github.com/dsbowersock/atmoshaper/issues/204) | Schedule recurring classes | #203 |
| [#205](https://github.com/dsbowersock/atmoshaper/issues/205) | Enroll in a course or drop in | #203 |
| [#206](https://github.com/dsbowersock/atmoshaper/issues/206) | Fill a class seat from its waitlist | #203 |
| [#207](https://github.com/dsbowersock/atmoshaper/issues/207) | Book a class group with one payer | #197, #203 |
| [#208](https://github.com/dsbowersock/atmoshaper/issues/208) | Let class group attendees pay separately | #207 |
| [#209](https://github.com/dsbowersock/atmoshaper/issues/209) | Manage the walk-in queue | — |
| [#210](https://github.com/dsbowersock/atmoshaper/issues/210) | Check in and track appointment progress | — |
| [#211](https://github.com/dsbowersock/atmoshaper/issues/211) | Confirm, cancel, and rebook from self-service | — |
| [#212](https://github.com/dsbowersock/atmoshaper/issues/212) | Reschedule from client self-service | #211 |
| [#213](https://github.com/dsbowersock/atmoshaper/issues/213) | Move an appointment from a waitlist offer | #186, #212 |
| [#214](https://github.com/dsbowersock/atmoshaper/issues/214) | Send configurable appointment reminders | #187, #212 |
| [#215](https://github.com/dsbowersock/atmoshaper/issues/215) | Act on bookings and check in by SMS | #210, #214 |
| [#216](https://github.com/dsbowersock/atmoshaper/issues/216) | Collect a deposit with Stripe | — |
| [#217](https://github.com/dsbowersock/atmoshaper/issues/217) | Collect a deposit with Square | #216 |
| [#218](https://github.com/dsbowersock/atmoshaper/issues/218) | Redeem passes and packages when booking | — |
| [#219](https://github.com/dsbowersock/atmoshaper/issues/219) | Redeem gift credit when booking | — |
| [#220](https://github.com/dsbowersock/atmoshaper/issues/220) | Restore booking credits by cancellation policy | #211, #218, #219 |
| [#221](https://github.com/dsbowersock/atmoshaper/issues/221) | Apply cancellation fees and waitlist waivers | #180, #211 |
| [#222](https://github.com/dsbowersock/atmoshaper/issues/222) | Grant Calendar permissions by role and location | #193 |
| [#223](https://github.com/dsbowersock/atmoshaper/issues/223) | Authorize refunds and capacity overrides | #203, #222 |
| [#224](https://github.com/dsbowersock/atmoshaper/issues/224) | Save staff, location, and resource Calendar views | #193 |
| [#225](https://github.com/dsbowersock/atmoshaper/issues/225) | Report on bookings and schedule outcomes | #211 |
| [#226](https://github.com/dsbowersock/atmoshaper/issues/226) | Preview and import clients and services | — |
| [#227](https://github.com/dsbowersock/atmoshaper/issues/227) | Import staff schedules and upcoming bookings | #226 |
| [#228](https://github.com/dsbowersock/atmoshaper/issues/228) | Verify a solo practice switch end to end | #180, #212, #227 |
| [#229](https://github.com/dsbowersock/atmoshaper/issues/229) | Publish booking embeds and QR links | — |
| [#230](https://github.com/dsbowersock/atmoshaper/issues/230) | Add an appointment to a client calendar | — |
| [#231](https://github.com/dsbowersock/atmoshaper/issues/231) | Connect a provider’s Outlook calendar | — |
| [#232](https://github.com/dsbowersock/atmoshaper/issues/232) | Connect a provider’s Apple calendar | — |
| [#233](https://github.com/dsbowersock/atmoshaper/issues/233) | Offer appointments through Reserve with Google | — |
| [#234](https://github.com/dsbowersock/atmoshaper/issues/234) | Take bookings from social channels | — |
| [#235](https://github.com/dsbowersock/atmoshaper/issues/235) | Make bookable practices discoverable | — |
| [#236](https://github.com/dsbowersock/atmoshaper/issues/236) | Support book, request, call, and assisted booking | — |

## Integration checkpoints

### Batch 1 · Client self-service

**Integrated head** `dd248a8da536ff0ce2fcea45b52001b2a1204bab` · **Ticket** #211

Clients can confirm attendance, cancel within the displayed cutoff, and start a fresh booking with current terms. A signed guest link expires and is scoped to the intended booking. Calendar staff can see the confirmation and cancellation. Active handoffs and unsettled ordinary payments require practice assistance.

Both desktop and mobile Chromium journeys passed against disposable PostgreSQL. The focused suites passed 52 booking, waitlist, and capability checks, 23 session and privacy checks, 90 Calendar and payment checks, and the existing Calendar browser regression. TypeScript, targeted lint, the local migration, and the integrated diff check passed. Browser testing exposed and verified the fixes for the missing policy projection and incorrect guest receipt identifier.

#212 and #225 can start. #220 and #221 still have native blockers.

### Batch 2 · Client and service import

**Integrated head** `23424ffb2dc329031ab66d3d43a344c9f967f6a8` · **Ticket** #226

Staff preview client and service CSVs in Calendar, review duplicates and invalid data, and apply the approved rows to their own practice. The import rejects clinical columns. Imported services and variants start inactive and internal until staff configure them.

Both desktop and mobile Chromium journeys passed against disposable PostgreSQL. The cases covered practice isolation, stale-preview rejection, a lost-response retry, duplicate prevention, and saved service price and occupancy. The CI harness passed all 162 checks, including 42 browser project and spec pairs. Four focused Node test files, Prisma generation, TypeScript, targeted lint, and the integrated diff check passed.

#227 can start. The solo-practice acceptance journey in #228 still depends on #180, #212, and #227.

### Batch 3 · Appointment waitlist entry

**Integrated head** `dbc4ee842eb642aa81c101d246d0d7085aa00693` · **Ticket** #179

Clients can join the waitlist while other times are bookable, set up to five requested windows, and choose required or preferred providers and the currently published fixed location. They can view and leave their own entries. Guest management uses a private browser credential. Calendar staff see active entries and must honor required choices when converting them. Expiry is evaluated using the saved final window. Legacy entries retain their original meaning.

All 26 desktop and mobile Chromium checks passed, covering public booking traffic, guest ownership, leaving, expiry, and legacy entries. TypeScript, Prisma validation, the full disposable database migration chain, and the integrated diff check passed.

The integration follow-up registered the waitlist browser spec in both CI lanes and recorded the import route in the server session allowlist. All 162 CI harness checks, 10 session checks, and 101 booking and reservation checks passed. An upgrade from the baseline plus #211 also applied the waitlist migration on local PostgreSQL.

The combined browser run passed 31 of 32 cases. On mobile, one entry displayed stale status after leaving. The correction invalidates both client waitlist views before redirecting. The focused desktop and mobile retry passed both cases.

#180 and #181 can start. Most offer and notification work remains downstream of #180.

### Batch 4 · Staff schedules and appointment import

**Integrated head** `3125703d1c25b079bea2398524324fc18b957bc8` · **Ticket** #227

The Calendar import previews dated staff shifts and upcoming appointments, shows conflicts, and applies the ready rows idempotently. It preserves the client-visible time and full Calendar reservation, including room use and offset-aware timestamps. Notices default off. An explicit opt-in shows a notice in My bookings to linked clients and queues a generic email for unlinked contacts with an address. The live email gate remains off while controlled delivery is verified.

All six desktop and mobile Chromium cases passed. Fresh local PostgreSQL applied 72 migrations. The CI harness passed 162 checks, with 126 focused checks and nine independent-practice integration checks. TypeScript, lint, Prisma validation, and the integrated diff check passed.

#228 still needs #180 and #212. #181 was already eligible and can advance in parallel.

### Batch 5 · Exact waitlist offers and client rescheduling

**Integrated head** `4613e17fcdc043eed658ff6d8958d96342ab62d9` · **Tickets** #180 and #212

#180 at `826db7cc` records a durable release on cancellation, then matches and queues exact-opening email after commit. The ordinary booking flow determines approval, card setup, or payment. The browser tests exercised duplicate cancellation and competing claims through loopback SMTP. Four desktop and mobile cases and 15 focused test files passed.

#212 at `778ecdfa` shows changed replacement terms and holds the original until a replacement confirms. Stale or declined replacements preserve the original. Existing payment activity, a prepayment hold, or saved-card authorization requires practice assistance. Its 32 desktop and mobile cases, 304 focused checks, and 79 synthetic payment adapter checks passed.

The merge preserved both modes and rejects a mixed offer and replacement form. It passed 313 focused checks, TypeScript, targeted lint, Prisma validation, fresh and upgrade migrations, and the integrated diff check. The first combined browser run passed 37 of 40 cases. Both cancellation and replacement paths passed their targeted desktop and mobile retry after restoring the loopback mail fixture and waiting for the reschedule link to settle. The mobile import navigation passed after giving the Calendar import control its own action and waiting for the touch target to settle. The corresponding desktop case also passed.

#182, #183, #187, #188, and #221 can start after #180. #180, #212, and #227 now satisfy the blockers for #228.

### Batch 6 · Close matching confirmed waitlist entries

**Integrated head** `27e59496df266117c1a0162ca7a3876203d3e11b` · **Ticket** #181

Matching confirmed client and staff bookings close the corresponding appointment waitlist entry. Partial approval, decline, failed payment, and nonmatching bookings leave entries active. Guest matching relies on proof for the specific entry. Existing guest management links can renew that proof in the original browser.

Desktop and mobile guest ownership, wrong-browser refusal, and proof renewal passed on the exact head. The preceding application-identical browser run passed public and staff matching, concurrent claims, and receipt replay. Five focused files, TypeScript, lint, Prisma checks, fresh and upgrade migrations, and integrated diff checks passed.

The Calendar recovery, practice-departure, and session fixtures now register the imported access and waitlist modules. All 56 focused tests passed against the integrated branch.

#181 has no direct dependents. #183 is active from the waitlist cancellation frontier, while #228 continues the first solo-practice switching journey.

### Batch 7 · Solo-practice switching acceptance

**Integrated head** `88f76c054fafb872f683890534626e247b20c326` · **Ticket** #228

A synthetic solo practice previewed and imported clients, services, staff hours, and upcoming appointments. Both Chromium projects checked duplicates and import notice choices, published the practice’s booking link, and verified the client appointment and Calendar reservation. They confirmed attendance, rescheduled, completed a $72 synthetic reception payment, verified both receipts, and booked again from the paid visit.

Cancellation sent the exact opening to two eligible clients and excluded the unsuitable request. The repeated cancellation kept a single notice per recipient. Simultaneous claims produced one appointment visible in the winner’s bookings and the staff Calendar.

Desktop and mobile passed both complete journeys with no skips, using disposable PostgreSQL, loopback mail and payment adapters, and an isolated fixture clock. TypeScript, targeted lint, all 162 CI harness checks and their 48 browser project and spec pairs, and all 76 local migrations passed. #228 has no direct dependents. Timed offers (#183) and one-off classes (#203) are active.

### Batch 8 · Timed offers and one-off classes

**Integrated head** `05ff3b9223aeced7fea723842073ffd1b7337f14` · **Tickets** #183 and #203

#183 at `202fa671` holds an exact provider and resource reservation for one verified account per practice. The acceptance window starts at 15 minutes, can be configured, and shortens for imminent appointments. Expiry releases unclaimed capacity. A successful claim transfers the reservation to the ordinary booking or payment flow. Desktop and mobile timed offers passed on the upgraded fixture and the fresh timed and first-come suite passed all four cases. Two hundred focused checks, lint, TypeScript, Prisma validation, and both local migration paths passed.

#203 at `d10dce12` publishes a one-off class with instructor, room, and seat capacity. Staff can record attendance in the roster, and concurrent sign-in enrollment respects capacity. Desktop and mobile checked room and instructor conflicts in both the appointment and class directions, scoped roster access, and attendance readback. The 155-case browser harness, lint, TypeScript, and fresh and upgrade migrations passed.

Runtime and schema changes merged together. Both migrations applied to the disposable combined upgrade fixture. The Chromium lanes cover both journeys across 52 project and spec pairs. All 162 CI harness cases, 11 focused test files, TypeScript, and targeted lint passed on the merge. The existing Calendar fixtures now register the policy, class, and timed reservation modules. A subsequent regression run on the integrated source passed 112 tests, including the independent staff Calendar browser case. All six regular waitlist cases passed in the combined run. Both timed-offer and class journeys passed on desktop and mobile at `5197b97d`.

#184, #185, and #186 can start after #183. #204, #205, and #206 can start after #203. #207 also needs #197, and #223 also needs #222.

### Batch 9 · Advance timed offers

**Integrated head** `f48ceb75570297e16c116b89893d0feaff68b608` · **Ticket** #184

Expiry or a verified decline queues the same opening for the next eligible client. The queue rechecks the provider and resource reservation before offering again. Longest waiting is the default. Practices may use the primary service's published price when candidates have comparable prices in one currency. Ties, missing prices, and mixed currencies use the original wait time and then entry ID. An available opening returns to ordinary booking when the queue runs out.

Both timed-offer and advancement journeys passed desktop and mobile. Concurrent sweeps produced one notice, and a provider block prevented another offer. All 83 focused checks, TypeScript, lint, Prisma validation and generation, and the upgrade migration passed at application source `c8dfd8ae5346fad3d88d6885c82bff00a4ef2258`. Its integration changed only three documentation files. Lane registration added one spec to desktop and mobile. The 162-case CI harness passed with 27 specs and 54 project and spec pairs.

#184 has no direct dependents. #182 and #204 continue from their eligible frontiers. Hosted expiry automation needs separate approval for the migration, scheduler, and its dedicated credential. The local test invoked the authenticated worker against disposable PostgreSQL and loopback SMTP.

### Batch 10 · Schedule-change offers and recurring classes

**Integrated head** `0877152fbe3e0e437cb96b3c16b229e21bf601e8` · **Tickets** #182 and #204

#182 at `1d71ef7c` checks the exact slot after reschedules, dated or named hours, and removed blocks. It uses the shorter optional cutoff for the waitlist while retaining the ordinary booking cutoff and time for required approval, card setup, or payment. All ten desktop and mobile cases and 217 focused checks passed, with fresh and upgrade migrations.

#204 at `08e3ee3e` publishes two to twelve weekly or every-other-week classes. Each session retains its own seats, roster, and attendance, and staff can move an unbooked session. The publication transaction checks every class date before committing. The four Chromium cases and 158 focused checks passed, and the upgrade preserved existing class attendance and room reservations.

The merge kept both sets of scheduling and test dependencies. It passed 199 focused checks, TypeScript, targeted lint, and all 162 CI harness checks covering 28 specs and 56 device and spec pairs. The combined fixture upgraded through 81 migrations. The first combined browser run passed 13 cases. The mobile booking wizard stayed on its first step in one case, and two advancement cases skipped because the test command omitted the local worker credential. The focused retry waited for the visible wizard steps and supplied the controlled worker credential. All four retry cases passed across desktop and mobile, including the three cases missing from the first run.

#182 and #204 have no direct dependents in GitHub. #186, #187, and #193 can run alongside this batch. #213 still depends on #186, #214 on #187, and #194, #222, and #224 on #193.

### Batch 11 · Verified guest claims

**Integrated head** `0a0cc696bc418e82b7e93bda09cfa447ff4c8eca` · **Ticket** #186

A forwarded timed-offer link reveals no details and cannot claim an opening. A guest verifies the email currently recorded on the waitlist entry with a one-use code tied to that notice and browser. The claim is limited to that guest entry and follows ordinary guest eligibility, approval, and payment rules. The client receipt reflects current appointment status after a staff decision.

On exact application source `be868361fa36c8fda21210742ec742194e3f2520`, all six guest, account, and advancement device journeys passed. The journey verified stale, reused, and mismatched proof, simultaneous claims, and approval after booking. All 130 focused checks and 162 harness cases passed along with TypeScript, lint, Prisma, 82 fresh migrations, and the single guest migration over the integrated baseline. The merged source retains the tested runtime and all three browser fixtures. The CI lanes register 29 specs and 58 pairs.

#213 can start because #186 and #212 are integrated. #187 and #193 continue independently.

### Batch 12 · Opt-in SMS waitlist notices

**Integrated head** `db826e677b1161bdb43b994d2a77717f115bcb33` · **Ticket** #187

Clients can choose email, SMS, or both when the corresponding transport is configured. A signed leave confirmation ends the entry without exposing other entries. Withdrawal suppresses future SMS, and each intended channel has its own persisted receipt. SMS-only guests continue to prove the recorded inbox before they can access a timed offer.

All four desktop and mobile cases on the exact source passed, covering channel delivery, retries, withdrawal, invalid leave proof, and SMS-only guest claims through staff approval. The previous application-identical browser run also covered existing email-only contention. The local integration passed 67 focused checks and all 162 CI harness checks. TypeScript, full lint, Prisma, and the fresh and seeded legacy upgrade passed. The upgrade preserved the historic email entry and both email receipt timestamps.

#214 can start because #187 and #212 are integrated. Production SMS provider selection, credentials, and activation require separate approval. Tests used the loopback transport and fictional numbers.

### Batch 13 · Fixed practice locations

**Integrated head** `3339a9f600379b78f991befe40dc6874f4d8d252` · **Ticket** #193

Owners and staff can publish fixed venues with public addresses, weekly hours, and local time zones. Booking intersects venue hours with provider availability and checks the full reservation across locations and workspaces. The accepted venue remains visible after staff edit its listing. Existing one-location appointments and practice-ID waitlist preferences keep their original meaning.

Both desktop and mobile passed fixed-location booking and verified SMS-only guest offers on the merged application source. Booking contention reserved the provider only once, preserved cross-practice privacy, and retained the original venue after rename. The 238 focused checks cover midnight and both daylight-saving transitions. TypeScript, lint, Prisma, and fresh and legacy-row migration checks passed. The independent integration verification passed 138 focused tests and 155 browser harness cases, and the disposable baseline upgraded through 84 migrations. The coordinator ran eight additional device cases covering fixed locations, ordinary rescheduling, verified guest offers, and SMS channel delivery on the combined app.

#194, #222, and #224 can start. Individual fixed-location waitlist matching remains an open parent-spec integration item. It must preserve exact offers and guest verification while matching explicitly selected venues.

### Batch 14 · Move a booking from a timed offer

**Integrated head** `a5d48e1a8425e8ebc210364d3658989af777617f` · **Ticket** #213

Verified recipients can ask to move an eligible later appointment into the exact reserved opening. Guests prove both the waitlist notice and the original booking. The replacement carries the normal terms and approval or checkout rules, and the original retains its reservation until confirmation. Ineligible, expired, concurrent, and rejected attempts preserve the original.

All 14 desktop and mobile cases passed on runtime source `38c17919`. They covered the new account and guest moves, staff confirmation and decline, and the original guest, replacement, and fixed-location journeys. All 104 focused booking checks, 73 inert provider checks, 155 browser harness cases, TypeScript, lint, and fresh and upgrade migrations passed. The integrated branch adds only the independent import fix and its regression to the tested runtime. The final 55-case regression bundle passed.

#213 has no direct dependents. #185 and #214 are running, while #194, #222, and #224 remain eligible.

### Batch 15 · Appointment confirmations and reminders

**Integrated head** `7cc3f2287f5bb712c4c84253ec8f35709ce81a8b` · **Ticket** #214

Practices choose confirmation and reminder timing. Clients can choose email, opt-in SMS, or no reminder. Messages use existing scoped management links and omit appointment details. Retries use durable delivery records. Consent is attached to the stable booking anchor so revoking it still works after staff reorder appointments in a sequence.

The exact four-case desktop and mobile retry passed notice delivery and the account waitlist move, including the reordered sequence opt-out and active receipt. The previous combined browser run passed nine cases and one hidden receipt duplicate required a more precise assertion. The final source passed 114 focused checks, 155 browser harness assertions covering 32 specs and 64 pairs, lint, TypeScript, Prisma, and fresh and upgrade migrations. Independent integration passed all 162 CI harness checks and upgraded the disposable baseline through 85 migrations. The coordinator's first device run passed both mobile cases, while two desktop assertions matched hidden navigation markup. Scoping them to the visible receipt passed all four device cases on retry.

#210 has started. Its tested integration will make #215 eligible. Hosted scheduling, its dedicated secret, migration, and live provider activation need separate approval.

### Batch 16 · Staff-led waitlist offers

**Integrated head** `4bd8b122d5095cf42586c31eecc95081c099ed6d` · **Ticket** #185

Authorized staff can alert a selected client or reserve a timed offer with an explicit private override reason. Staff can withdraw that opening with a reason. The withdrawal releases only the affected hold, preserves the entry, and sends a generic message through the client's chosen authorized channels.

Six desktop and mobile Chromium cases passed on the exact ticket source `d580913e`, covering targeted alerts, exclusive holds, concurrent withdrawal and claim, both controlled channels, and the existing advancement and guest proofs. All 66 focused and 162 CI harness cases, typecheck, full lint, Prisma, and fresh and populated legacy upgrades passed. The integration retained the 19 ticket paths byte for byte and preserved the independent visible-receipt test updates. The integrated source passed separate staff-offer browser cases on both devices, focused and harness runs with the same counts, and the disposable upgrade through 86 migrations.

#185 has no direct dependents. #222 will apply its Calendar location rule to the existing generic offer scope. #188 started independently from #180.

### Batch 17 · Appointment check-in and progress

**Integrated head** `e0f332f69f9b8f544bfffd4f46f0e8b78c9a7e59` · **Ticket** #210

Staff, signed-in clients, and guests with the existing booking capability can record arrival from 30 minutes before the client-visible start until the scheduled finish. Authorized staff can mark a checked-in appointment as in service. The booking and resource reservation remain in Calendar, and a replay retains the original arrival time.

Both Chromium projects passed the new progress journey and six existing self-service and rescheduling cases passed. The source also passed 109 focused checks, the desktop and mobile Calendar fixture, TypeScript, lint, Prisma, and fresh and upgrade migrations. Both device cases passed on the integrated head, and its independent run passed 109 focused tests and 162 CI harness checks. The disposable baseline upgraded through 87 migrations. #215 started because #210 and #214 are integrated. The future #222 merge will apply its location-specific access to the existing Calendar progress checks.

### Batch 18 · Calendar access by role and location

**Integrated head** `96ef90e3a49f8d1ef9ed376588101079b643ccef` · **Ticket** #222

Owners can set role defaults and individual grants for Calendar visibility and booking changes, with selected or all fixed locations and explicit access to unassigned items. Practices retain their existing access until configured. Staff reads and writes recheck current access. The role scope covers check-in, service start, and generic staff waitlist sends and withdrawals.

Eight desktop and mobile cases passed, including fixed-location contention, stale forms after revocation, read-only progress, and restored staff-offer permissions. The source passed 337 focused tests and all 162 CI harness checks covering 35 specs and 70 pairs, TypeScript, lint, Prisma, and fresh and upgrade migrations through 88. Independent integration passed 99 focused tests, 162 harness checks, Prisma, and the disposable baseline upgrade. The integrated permissions and progress browser run passed all four device cases after scoping a pending-booking assertion to the visible receipt. Square provider checks used inert fixtures.

#223 can start because #203 and #222 are integrated. #215 and #188 remain in progress.

### Batch 19 · SMS booking actions

**Integrated head** `97ef24663c17e48ad52bb58838c3dcc47fbecfe6` · **Ticket** #215

A verified adapter callback ties a reply to its delivered booking notice and current consent. Supported replies can confirm attendance, cancel, or record arrival using the ordinary booking rules. An eligible reschedule reply returns the existing scoped review link. Expired, unauthorized, repeated, and unrecognized replies leave bookings unchanged.

The four latest desktop and mobile SMS and Calendar cases passed. Earlier exact runtime verification passed 12 device cases, 217 focused checks, lint, TypeScript, Prisma, fresh and upgrade migrations, and browser-lane registration. The integrated head passed the full 162-test CI harness with 36 specs and 72 pairs. Hosted SMS still needs an approved provider, credentials, and activation.

#215 has no direct dependents.

### Batch 20 · Category waitlist requests

**Integrated head** `102dbaf6c9cbda9832c881ac1c547d30c353c0ad` · **Ticket** #188

Clients can join for an eligible category where enabled. Practices can rank eligible services by price or duration while keeping the existing client priority order. The offer freezes the chosen service and shows its actual booking terms. Required provider, location, and time preferences still apply.

Both exact final device journeys passed, with 154 focused tests, TypeScript, lint, and the upgrade to 90 migrations. Prior 30-case browser coverage and six combined role-scope cases passed on the corresponding runtime, including a mixed-category claim race and stale staff actions after access revocation. Independent integration passed 143 focused and 162 CI harness checks. The upgrade preserved legacy exact-service notices and reservations.

#188 has no direct dependents. Matching an individual fixed venue remains open in the parent acceptance scope. #197 and #223 are in progress.

### Batch 21 · Refund and class capacity permissions

**Integrated head** `969b07263dda5e50c774b325c8f85ee52503d58f` · **Ticket** #223

Owners can grant distinct refund and class capacity permissions with Calendar location scope. Staff refund access also requires authority for the original merchant. An authorized class override admits one named attendee with a private audit reason and respects room and instructor reservations.

The tested runtime `9c8c8d47` passed desktop and mobile refund handoff and class capacity cases, existing recurring class and Calendar role journeys, 296 focused checks, TypeScript, lint, and Prisma. Calendar entry used keyboard activation where the grid overlay intercepted pointer activation. Integration preserved the runtime and independently passed 64 focused checks, all 162 CI harness checks, TypeScript, and changed-file lint. The existing 91 local migrations apply.

#223 has no direct dependents. #197 is ready for integration and #194 is verifying the travel booking flow.

### Batch 22 · Guest and dependent appointments

**Integrated head** `e55eefcd3a0b937e6e91f27443ccf0b684815831` · **Ticket** #197

Practices can allow a signed-in purchaser to name another attendee. The purchaser retains payment, receipt, and booking changes. Staff Calendar shows who is attending, and a guest receives a read-only attendance link that expires at the end of the visit and revokes on cancellation. Dependent notices go to the purchaser.

Desktop and mobile delegated bookings and ordinary guest and account self-service passed all four cases on `dda52e42`. The ticket also passed 152 focused checks, all 162 CI harness checks, TypeScript, lint, Prisma, and fresh and populated upgrades through 92 migrations. The combined source passed another delegated desktop booking and 76 focused tests. Integration verified that all #197 and #223 paths matched their independently tested candidates.

#198 and #207 can start. #194 is combining its separately tested travel workflow with the integrated purchaser and attendee changes.

### Batch 23 · Mobile appointments and travel

**Integrated head** `c0647d2d5a2e82c32b624588a9980ed3f71a560c` · **Ticket** #194

Practices can publish exact five-digit US ZIP codes, practice-local weekly hours, eligible providers and services, and the travel allowance for each leg. The final booking checks the coverage and settings revision and reserves both legs with prep and cleanup. The booking client and staff with unassigned Calendar viewing rights can see the submitted address. Confirmations retain the accepted service time.

Six desktop and mobile Chromium cases passed on combined runtime `16b893ba` for mobile booking, fixed-location contention, and guest and dependent booking. Two further device cases passed on the final public availability fixture `f9e72b07`. The source passed 261 focused tests, all 162 CI harness tests with 39 specs and 78 project and spec pairs, TypeScript, targeted lint, Prisma, and fresh and populated upgrades through 93 migrations. Independent integration verified identical app, schema, and browser fixture paths, and repeated 162 focused and 162 harness checks. The travel allowance uses practice configuration and avoids routing services.

#194 has no direct dependents. #198 can use the combined booking selection guard, and #207 can start from #197 and #203.

### Batch 24 · Couples booking

**Integrated head** `ee0b8be81b82e6d109deff25c2408610fe53ae87` · **Ticket** #198

A practice can publish a couples service for a signed-in purchaser and their guest or dependent. The two eligible therapists and one configured shared room are reserved together. Calendar holds each provider through prep and cleanup. The single pending request and purchaser receipt represent both appointments. A verified guest sees only their attendance. The ordinary merchant and payment rules still own settlement.

Six Chromium cases passed on `acafad9f`, covering both device couples journeys, shared-room contention, staff approval and decline, the companion's email capability, whole-visit cancellation, and four fixed-location regressions. The source passed 177 focused cases, 162 CI harness checks with 40 specs and 80 project and spec pairs, TypeScript, lint, Prisma, and fresh and populated upgrades through 94 migrations. The independent fast-forward matched every tested application, schema, and fixture blob and repeated 162 harness checks and 109 focused cases. Square and mail fixtures were synthetic.

#199 can start from this head. Its linked-change handling also covers the individual venue and membership departure paths identified in the couples receipt. #207 and the fixed-venue waitlist are reconciling with this integration.

### Batch 25 · One payer for a class group

**Integrated head** `24ce91a886dd3a08c716cdc1cfd8ffbc093171b9` · **Ticket** #207

A practice can publish a class with up to 12 named attendees per order and one USD Stripe checkout. The full group reserves seats under the shared class lock. Verified settlement creates every roster row in one transaction. The purchaser can manage the order, and authorized staff see each named attendee. An already dispatched payment with unknown outcome retains its seats until verified settlement or expiry.

Both device journeys passed on the exact candidate. They covered contention, an accepted checkout with a lost first response, same-key replay, verified expiry and reallocation, a wrong merchant or amount, duplicate settlement, private buyer access, and staff attendance. Four existing class and capacity device cases passed on identical class runtime. Also passed 200 focused tests, all 162 CI harness checks, full lint, TypeScript, Prisma, and fresh and populated upgrades through 95 migrations, including readback of earlier attendance. Independent integration passed 63 focused and 162 harness cases. The Stripe checks used inert fixtures.

#208 can start. #199 and the fixed-venue waitlist remain active.

### Batch 26 · Individual fixed venues on the appointment waitlist

**Integrated head** `5c92c58643005f08b077cdbbab0cf57fa9c05c75` · **Acceptance** #178, building on #179, #188, #193, and #222

An entry can require a published fixed venue or prefer one and accept a qualifying alternative. Matching checks current hours and occupancy. The offered venue and publication version must still match when a client claims or moves an appointment. Staff actions recheck current grants for the actual offer venue. Legacy practice-level preferences and existing notice keys retain their original behavior.

Six final Chromium cases passed across desktop and mobile on `52a839b3`, including venue ranking, first-come and timed guest claims, concurrent shared capacity, revocation, and publication changes. Six earlier device cases passed account and guest replacement confirmation and decline. Two earlier mobile fixture failures involved a hidden duplicate and the synthetic SMTP worker lifetime. Both passed after correction. The source also passed 262 focused and CI harness checks, TypeScript, lint, Prisma, and fresh and populated upgrades through 96 migrations. The integrated source and fixtures match the tested candidate. The independent rerun passed 214 focused and harness checks after retrying Chromium through the approved local path.

This completes an acceptance item in the parent specification. The count remains 28 tested sub-issues. #199 and #208 continue, and #191 can start independently.

### Batch 27 · Separate payments for class attendees

**Integrated head** `ccf7174a341e144d8afac60472ba0ed8e714a5fe` · **Ticket** #208

Practices can enable one Stripe checkout per named attendee. The organizer shares individual invitations and sees confirmed and pending commitments. A verified attendee can act on their own invitation and receipt. All choices share the class seat lock. Initial invitations hold seats for up to 30 minutes, and unknown dispatched attempts retain their individual seats until verified recovery or expiry.

Both exact attendee-paid Chromium journeys passed, including two independent receipts, access denial, wrong-seller and wrong-amount rejection, a lost response, verified expiry and reallocation, and concurrent retries. The six ordinary, recurring, and one-payer device regressions also passed across the recorded runs. The ordinary mobile capacity override passed an isolated retry after timing out in the combined run. App, schema, and fixture blobs match the tested candidate. Focused and harness checks, the 14 Calendar scoping checks, TypeScript, lint, Prisma, and fresh and populated upgrades passed. Independent checks repeated 21 focused cases and 155 browser harness checks. Payment was exercised through inert Stripe fixtures.

#208 has no direct dependents. #199 and #191 are active. Course enrollment and the on-site walk-in queue are eligible.

### Batch 28 · Change one part of a couples visit

**Integrated head** `ee4897fb5e0001975da19be8cdc817f473acf5fa` · **Ticket** #199

Authorized Calendar staff can update one attendee or therapist while retaining the two linked bookings, agreed timing, shared room, and original merchant terms. The write rechecks both providers and the room under the shared locks. A replaced guest's previous capability is revoked even if the inbox is reused. Team departure keeps the linked booking in Calendar for coverage and the individual handoff routes respect the group.

Exact combined source `c8136342` passed desktop and mobile when stacked with #208. Earlier ten-case device coverage and four exact selector retries passed after scoping assertions to the visible receipt and waitlist management view. The final tree passed 194 focused and 162 CI harness checks, TypeScript, ESLint, Prisma, all 98 fresh migrations, and a populated upgrade preserving both linked appointments and the seller. Independent integration repeated 35 focused cases, TypeScript, lint, and diff check. Guest notices used the synthetic delivery fixture.

#199 has no direct dependents. #191 enters independent integration and #209 remains active. #205 is eligible based on #203.

### Batch 29 · Named resources and resource pools

**Integrated head** `886105438ac3d094e8754fc1f1b49757f8c56118` · **Ticket** #191

Services can require a named resource, an eligible pool member, or both. The shared allocator reserves distinct items under the existing Calendar locks and shows the actual resources to staff. It respects date, venue, and provider availability. Couples services can reserve a named or pooled shared room, and mobile services still use the resource-free path.

The exact #191 source passed both resource-allocation device cases, 160 focused tests, all 162 browser harness checks, TypeScript, ESLint, Prisma, and a populated upgrade. Independent integration caught an eligibility mismatch in the public couples picker and updated it to use the shared allocation projection. The exact correction passed both devices for pooled couples and resource allocation, and both mobile-visit regressions. The combined run also passed 517 focused cases with three environment-dependent skips, 162 harness checks with 42 specs and 84 project and spec pairs, TypeScript, ESLint, and diff check. Earlier combined tests passed both named-room couples cases and six fixed-venue, staff and waitlist device cases. All 99 local migrations applied and preserved prior named occupancy, linked rooms, and seller snapshots.

#192 is eligible. #205 and #209 are reconciling against this integration.

### Batch 30 · On-site walk-ins

**Integrated head** `5ecc7c33dabbb0b3addedbdfbe3a199c60f754f3` · **Ticket** #209

Authorized staff can record arriving clients, mark them left, or start a booking from their queue. A configured countdown survives refresh. The booking checks current location, provider, and resource eligibility using the shared Calendar allocator. A successful transaction reserves the actual resources and marks the arrival booked. Advance appointment waitlist entries and notices retain their separate scheduling workflow.

All six exact desktop and mobile Chromium cases passed both before and after the independent merge. They verified countdown, current grants, denied openings, simultaneous bookings settling to one appointment, a free pooled room plus the named warmer, and public pooled-room contention. The independently integrated source passed 13 focused suites, 155 harness checks, full lint and TypeScript, Prisma, all 100 fresh migrations, and a populated upgrade preserving the earlier booking and waitlist data. Application and browser fixture blobs match the tested source.

#209 has no direct dependents. #205 is reconciling and #192 remains active. #221 is also eligible.

### Batch 31 · Course enrollment and drop-ins

**Integrated head** `1c5281f2c686e0d489d019ba0fe117df6985083f` · **Ticket** #205

Staff can publish a recurring course for full enrollment and enable drop-ins separately. The public course action locks the chosen sessions in a consistent order, validates each current session and capacity, and records the whole enrollment in one transaction. Staff see attendance in each session roster. Courses use enrollment without checkout, while ordinary recurring classes continue to support their configured payment modes.

The combined course and walk-in Chromium cases passed on both devices. Eight earlier ordinary one-off, recurring, one-payer, and attendee-paid cases also passed across the recorded runs. The independent merge repeated both desktop and mobile course and walk-in cases. Isolated retries recovered a browser process crash and two browser interaction interruptions. All 157 implementation and 43 independent focused checks, the 162 independent CI harness checks with 43 specs and 86 pairs, TypeScript, lint, Prisma, and fresh and populated upgrades through 101 migrations passed.

#205 has no direct dependents. #192 is verifying the combined course and phase workflow, and #221 has started independently.

### Batch 32 · Release a vacated room between phases

**Integrated head** `f2b0180958250169ddb715228ec5ee235e7deb3a` · **Ticket** #192

An office service can use a timed move between two named rooms or pools. Staff choose whether the first room releases at that minute or remains held through cleanup. The second room is reserved from the move through cleanup. The provider remains reserved for the full service, and an exact timed offer retains each room and its interval.

The exact ticket candidate passed both device journeys and 208 focused tests. The source-identical combined integration passed four desktop and mobile course and room-phase cases, including the released-room race. A serialized rerun recovered the Chromium interruption. All 215 independently focused and 162 CI harness checks passed, with 44 browser specs and 88 device assignments, plus lint, TypeScript, and Prisma. Fresh and populated local migration checks reached 102 and preserved prior named occupancy, attendance, and a legacy timed hold. The combined branch also repairs a compiled departure fixture for the new venue, walk-in, and allocator imports. All 17 departure cases passed.

#192 has no direct dependents. #206 and #221 are in progress. The ordinary approval correction is reconciling with this tested head.

### Batch 33 · Waitlist booking fee terms

**Integrated head** `8e0283eb80c2e367006e8327c54df3e15929912f` · **Ticket** #221

Owners can waive late-cancellation and no-show fees on verified exact waitlist claims. The buyer sees the $0 fee before accepting and completes the practice's existing card setup. Server acceptance binds the waiver to the verified opening. The stored terms and source remain available after a policy change or notice removal. Authorized staff review and settle other fees using the signed terms and the original seller scope.

Both exact device cases passed, covering verified claims, forged or stale submissions, buyer receipts, staff access, and a manual review that used the earlier accepted fee. The source passed 225 focused tests, 155 harness checks, lint, TypeScript, Prisma, all 104 fresh migrations, and a populated upgrade preserving the earlier paid fee, consent, claim, and timed reservation. The independent fast-forward retained the exact tested app and repeated 96 focused tests. Calendar form activation used the keyboard in the final fixture after pointer instability. Payment verification used inert Stripe and Square adapters.

#221 has no direct dependents. #206 is reconciling practice Booking settings and test registration, #195 remains active, and #229 has started.

### Batch 34 · Preview and reserve an appointment series

**Integrated head** `4c6a18219e98a985010a7903ee81157d9095985e` · **Ticket** #195

Staff can preview a weekly or alternate-week series, choose available dates, and open its individually timed appointments from Calendar. The commit rechecks authorized practice, provider, room, and venue availability. A newly conflicting date rolls back the selected set, and a replay returns the original series.

Desktop and mobile exercised masked private busy time, exact venue-local display, a competing room reservation between preview and save, subset selection, replay, and matching public availability. The candidate passed 102 scheduling tests, 41 route and session tests, 10 lane and Calendar fixture checks, TypeScript, lint, Prisma validation, and fresh and populated checks through 105 migrations. The independent integration matched the tested application, schema, and browser fixtures and passed 87 focused checks plus advisory-lock, lane-registration, and TypeScript checks. The populated fixture retained appointment terms, booking-group links, and payment holds. [Series implementation](2026-12-04-appointment-series-195.md)

#196 can start now. #206 is verifying the class capacity override cleanup, and #229 is verifying the booking embed from a separate origin.

### Batch 35 · Fill a class seat from its waitlist

**Integrated head** `c88d38dec99b6eceb74d4a3fa5d285472deb2b43` · **Ticket** #206

Both the practice and class session must enable the waitlist. A signed-in client can join a full session and claim an available seat. Scoped staff can release a qualifying reservation or seat someone from the queue. The existing class enrollment lock protects the last seat and clears the exact waitlist entry when staff use the separate capacity override. Paid groups, whole-course enrollments, and the appointment waitlist retain their existing reservation flows.

Independent integration reproduced a stale class waitlist entry after an existing capacity override and verified that the transaction now clears only the seated participant. The exact combined app, schema, and tests matched `8ad5a190`. Both device cases passed after addressing a browser selector in the fixture. All 54 combined checks, two lane checks with 47 specs and 94 device assignments, TypeScript, lint, and Prisma passed. A fresh local fixture applied all 106 migrations, and an upgrade from #195 preserved class attendance and appointment waitlist data. [Class waitlist verification](2026-12-04-class-seat-waitlist-206.md)

#206 has no direct dependents. Series changes (#196) and successive multi-service booking (#200) are underway, and #229 is completing embed and QR verification.

Published `bbff6d34c5ae889883e240a076ae2e3ae5065ed5` with 37 integrated sub-issues, including #195, #206, and #221. Codex completed the exact review with zero findings. The trusted main workflow reports incomplete CodeRabbit coverage on that head. Browser build passed and hosted application checks were underway. The preceding hosted lane 1 was cancelled by the new push. The exact local series candidate `4c6a1821` passed 6,346 unit tests with 10 environment-dependent skips. [Codex review](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7395449965) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47269155641) · [37-ticket hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47268659960) · [Hosted Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47268659958)

### Batch 36 · Change or cancel a staff appointment series

**Integrated head** `bc83c06cec35752e406661596ae1f92115c8b647` · **Ticket** #196

Scoped staff can move or cancel one appointment, the selected original position and following positions, or the applicable series. Transactional checks reject stale forms, permission changes, and any provider, venue, or room conflict. An adjacent-week move replaces all affected old reservations together under the existing PostgreSQL exclusion constraint. Historical appointments, signed terms, and payment links remain intact.

Both device cases passed on `2bf1d6b3` with identical integrated app and tests. The local PostgreSQL probe reproduced the immediate exclusion failure and verified the corrected replacement transaction. All 57 focused tests, four independently repeated Node test files, lint, TypeScript, Prisma, and 106 fresh migrations passed. Local cleanup verified that the browser fixture removed its practices, series, and synthetic payment records. [Series changes verification](2026-12-04-appointment-series-196.md)

#196 has no direct dependents. #190 has started. The #200 candidate passed both devices and is entering independent review. #229 is rechecking provider availability and sign-in continuity from a third-party origin.

### Batch 37 · Book successive services as one visit

**Integrated head** `4332662fca1e1eb77f2782068b178cfecb607f44` · **Ticket** #200

Clients choose compatible services and eligible providers at one location. The itinerary preserves each service's client time and price while Calendar reserves provider and resource time through prep and cleanup. The booking transaction revalidates the sequence and creates one group, and online payment uses one collecting business.

Independent review checked availability, locking and rollback, frozen prices, replay, approvals, and the replacement guards. The #200 application, schema, and accepted browser spec match `1d88e972` after reconciliation with #196. The two device journeys and disposable PostgreSQL migration replay and upgrade were verified on that application revision. The reconciled candidate passed 125 focused Node tests, two browser lane inventory checks, changed-file lint, TypeScript, Prisma validation, and the diff check. [Successive booking verification](2026-12-04-successive-booking-200.md)

#201 and #202 can start after this checkpoint.

### Batch 38 · Share practice and practitioner booking

**Integrated head** `d3b5aea0187bf17ba917fe459e1c5a340f10e7fe` · **Ticket** #229

Calendar offers copyable embeds and downloadable QR codes for published practice and practitioner booking. The dedicated embed reads current public services, booking rules, providers, and venue availability. Continuing opens first-party booking with valid service, venue, and provider selections. Account-only services use the first-party sign-in flow, and hidden or unpublished choices are excluded.

Independent review found and corrected an availability mismatch when a practice requires an explicit provider: a busy first provider no longer prevents browsing an available provider. Both devices verified this case, current venue continuity, publication and account rules, and decoded practice and practitioner QR images on a separate website origin. The combined #229 and #200 journeys passed all four device and spec combinations. Only the final mobile selector changed between `7fd8e821` and `4c722dd5`. All 116 focused checks, two lane assertions with 49 specs and 98 device assignments, TypeScript, lint, Prisma, and the disposable database upgrade passed. [Booking sharing verification](2026-12-04-booking-sharing-229.md)

On the published `bbff6d34` head, hosted Code quality passed 6,347 unit tests with 10 environment-dependent skips. Both Android jobs and Browser build passed. The local full unit run passed 6,346 tests with the same skips and an inherited Chromium screenshot capture interruption. All six tests in the affected file passed in an isolated retry on the same head. The remaining hosted browser jobs were still running at this checkpoint. [Hosted Code quality](https://github.com/dsbowersock/atmoshaper/actions/runs/47268659960/job/144825707624) · [Android checks](https://github.com/dsbowersock/atmoshaper/actions/runs/47268659958)

#229 has no direct dependents. #190, #201, and #202 are underway.

Published `a2d45d29838c54d140a6eaa28806c844ebb2fbde` with 40 integrated sub-issues, including #196, #200, and #229. The full exact local unit suite passed 6,353 tests with 10 environment-dependent skips. Hosted Android, Browser build, and the isolated offline-renderer job passed. Codex found that a staff series cancellation could release a reservation while an already-dispatched ordinary checkout remains collectible. The trusted check recorded the unresolved finding. The correction is underway in an isolated worktree. [Hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47271245700) · [Android checks](https://github.com/dsbowersock/atmoshaper/actions/runs/47271245904) · [Codex finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4795624776) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47271715201)

### Batch 39 · Keep booking rules and provider workload consistent

**Integrated head** `88c0ed42778c8a762267bfabf60c0ba68654cb43` · **Ticket** #190

Practice booking settings can allow everyone or restrict online booking to new or returning clients. A restricted rule uses the visitor's verified practice history, with a sign-in handoff for the public picker and embed. Listing and reserving use the same provider workload evidence, including qualifying appointments earlier in the day. Staff conversion checks the verified recipient linked to the active practice waitlist entry.

The conversion regression reproduced an incorrect booking for a returning visitor under a new-client rule. Both devices verified that the expected refusal leaves the entry open and shows staff feedback, and that the returning-client rule allows the same verified recipient, even with older guest history. All eight exact desktop and mobile cases passed, covering recurring hours, schedule exceptions, notice, advance windows, workload, current client eligibility, and stale submissions. Independent verification passed 133 focused tests, two lane checks, TypeScript, lint, and Prisma. Earlier fresh and populated migration checks used the same migration. [Booking policy verification](2026-12-04-practice-booking-policy-190.md)

#190 has no direct dependents. #201 is rerunning its reconciled device journeys, #202 is awaiting its combined browser rerun, #216 has started, and the separate #196 checkout correction is preparing its regression run.

### Batch 40 · Change one service in a successive visit

**Integrated head** `e3cdf4e7853f9d270c886cb5fcf4c8d5121eda7d` · **Ticket** #201

A signed-in purchaser can change one service with its booked provider and venue in an auto-confirmed visit. The reviewed replacement, affected times, and actual room reservations commit together. Other services retain their booked terms, and a failed or stale submission preserves the whole original visit. Pay-at-appointment visits accept changed prices. Verified settled prepayment remains attached when the selected amount, currency, and seller match. Practice handling is required for settled price adjustments, card authorizations, and manual reapproval.

Independent review reproduced a failure to replay the original booking request after a service changed. The fix uses the original accepted key and checks the submitted original service, provider, and seller. It returns the existing receipt or checkout anchor, and altered descriptors do not change any booking or payment. Eight combined desktop and mobile cases passed at source `c7f7d1cd`, together with 159 focused tests, 162 harness checks, lint, TypeScript, Prisma, and 108 fresh disposable migrations. Development-server closed-stream messages appeared during replay. Browser and database assertions passed. [Itinerary change verification](2026-12-04-successive-booking-change-201.md)

#201 has no direct dependents. #202 is ready to reconcile the concurrent package against this source. The #196 checkout correction and #216 Stripe deposit work proceed independently.

The combined #190 and #201 head exposed five compiled practice-departure tests whose Booking action fixture lacked the existing practitioner Calendar lock dependency. The fixture now shares that dependency across the Booking and Calendar action loaders. All 17 practice-departure tests passed in isolation, including the five authorization cases that failed before the fixture correction.

The separate #196 checkout correction is integrated at `88925cd232cd86eebd09baa19219ee3f1daeb3ee` and matches the app and browser tests at `f9eddb71`. The original app cancelled all four upcoming occurrences after a Stripe dispatch won the shared lock. The corrected path checks every selected occurrence after acquiring the locks used by payment dispatch. An unresolved Stripe or Square operation blocks the full cancellation before reservation, audit, notification, or waitlist writes. A successful cancellation closes unused Stripe preparations and preserves settled and verified-closed receipts. Both device cases passed, as did 72 independently repeated tests, lane checks, TypeScript, lint, and Prisma against the disposable 108-migration schema. Exact follow-up review remains pending. [Codex finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4795624776) · [Checkout validation](2026-12-04-appointment-series-196.md)

The compiled booking URL test also lacked the shared eligibility helper introduced by #190. Passing the real helper restored all three canonical and practitioner link checks. #202 is validating the combined package on both devices, and the separate #216 and #218 tickets have started.

### Batch 41 · Book concurrent service packages

**Integrated application and test head** `74c459d6f0f4650bf14ee5c445969e5beb79bdb6` · **Ticket** #202

Staff can publish one named package of two to four primary services per lead variant. The client reviews the providers, a shared arrival, each finish, and the accepted prices before requesting one visit. The booking transaction rechecks provider eligibility and occupied time, allocates all required resource windows together, and retains one approval or checkout. Individual moves and handoffs preserve the linked reservations for coordinated practice coverage.

Desktop and mobile passed publication, alternative resource allocation, stale-price recovery, grouped approval, Calendar reservations, and receipt retention after withdrawal. Independent verification passed 167 focused checks, two CI lane checks covering 51 specs and 102 pairs, TypeScript, lint, Prisma, and fresh and populated upgrades through 109 migrations. The broader run passed ten cases before yielding Chromium. Its desktop client eligibility case timed out and passed unchanged on the reconciled candidate. The broader run also passed the three desktop successive-itinerary cases, both waitlist conversions, and mobile client eligibility. [Concurrent package verification](2026-12-04-concurrent-packages-202.md)

#202 has no direct dependents. #216 and #218 proceed independently.

Published `99e9fe26797fc93f784b5d0e7f919e7f735562a5` with 42 sub-issues, including #190 and #201, the series checkout correction, and the two fixture repairs. Codex completed the exact review with zero findings. The tested series thread is resolved. The trusted check now reports incomplete CodeRabbit coverage. Authentication succeeded in the dedicated profile, and the independent 43-path committed review from `a2d45d29` again ended at the WebSocket connection error before a completed receipt. [Hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47273781487) · [Codex follow-up](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7395449965) · [Resolved series finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4795624776) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47274134606)

The Android Home job on `99e9fe26` stopped before instrumentation when the SDK system image failed to unpack. The sibling installed-tools job was running when the targeted retry was first requested. The Home job can be retried after that attempt finishes. [Android run](https://github.com/dsbowersock/atmoshaper/actions/runs/47273781449)

#189 has started. #216 is exercising the Stripe deposit journey against inert checkout fixtures, and #218 is building scoped prepaid pass redemption.

### Batch 42 · Collect Stripe booking deposits

**Integrated head** `6fd0db21171f94a2c2ea8250a136f35ad37416cc` · **Ticket** #216

Practices can require a fixed or percentage deposit through the existing Stripe appointment checkout. The accepted terms freeze the visit total, deposit, balance, and original collecting business. Booking and staff Calendar distinguish deposits from full prepayment. Failure releases the held reservation, and reconciliation and refund authorization remain scoped to the original merchant receipt.

Independent review corrected the public and staff labels that still called a deposit full payment. The exact application `aa47621a` passed all four deposit and adjacent package journeys on desktop and mobile, 177 independently focused tests, lint, TypeScript, and Prisma. Fresh and populated checks reached 110 migrations and preserved old policy, holds, consent, and receipt records. Provider tests used a local Stripe fixture. Authentic Stripe Sandbox coverage requires separate authorization for a test Connect merchant, signing setup, and HTTPS callback. [Stripe deposit verification](2026-12-04-stripe-booking-deposits-216.md)

The published `99e9fe26` head passed 6,356 local unit tests with 10 environment-dependent skips. Hosted Code quality, Browser build, the offline-browser job, and both Android checks passed. Android Home passed after the one job retry. [Hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47273781487) · [Android retry](https://github.com/dsbowersock/atmoshaper/actions/runs/47273781449)

#217 has started from the shared Stripe deposit policy. #189 continues its quote replay and provider eligibility corrections, and #218 is checking the pass redemption journey.

Published `00ef106b7b528949becd1e34308c80283bd9899a` with 44 tested sub-issues. The package and Stripe deposit browser cases passed locally. The hosted browser inventory at that head contains 51 specs and 102 device assignments. Both deposit assignments are being added in the next batch. [Published CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47276681345) · [Hosted Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47276681331)

The full local run at `ede63167` passed 6,358 tests with 10 environment-dependent skips and two failures. The concurrent-package staff page uses the request-scoped Server Component session helper, and the fixture now lists the route in its explicit proof inventory. All 10 session proof checks passed on retry. An inherited timer font case also hit a Chromium screenshot interruption. The pinned isolated retry is pending. Browser lanes 1, 3, and 4 passed on the preceding `99e9fe26` head. Lane 2 was cancelled by the newer push.

### Batch 43 · Publish provider-specific service offers

**Integrated head** `a7d409b975ff51cf6330901729a577f769b013ba` · **Ticket** #189

A shared service can publish provider-scoped variants with their own duration, price, visibility, and compatible add-ons. Empty provider restrictions retain the shared service rules. Availability, booking, and waitlist admission enforce the applicable provider choices. The accepted quote and booked timing remain available after a catalog edit.

Independent review reproduced two issues and verified their corrections. Exact retries now recover the original booking receipt or checkout after an offer price changes. Waitlist admission rejects an ineligible required provider while keeping the existing fallback for preferences. Both device cases passed on exact app `80ee716f`, along with 225 focused tests, 10 session-proof tests, TypeScript, lint, and Prisma. Fresh and populated verification reached 111 migrations and preserved the existing variant and appointment snapshots and frozen Stripe deposit. [Provider offer verification](2026-12-04-provider-service-offers-189.md)

Codex completed the published `00ef106b` review with zero findings. That draft head still needs hosted CI and substantive CodeRabbit coverage. #224 has started independently while #217 and #218 continue their booking journeys. [Codex review](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7395449965)

### Batch 44 · Redeem a prepaid booking unit

**Integrated head** `89221b425f4e3c12279390b796b06faa7095f66d` · **Ticket** #218

An authorized owner can record an already-completed purchase without creating a payment. An eligible client can apply a prepaid unit to a supported appointment or priced individual class seat. The reservation and debit commit together, and retry recovers the original receipt. The recorded seller and redemption prevent another collection through Stripe or Square. The existing deposit and card policies retain their payment requirements.

Both devices verified purchaser isolation, staff balance and roster, competing attempts for the last unit, and retry after a lost response. One mobile rate-limiter persistence diagnostic appeared during contention, and the recovered transaction left exactly one confirmed redemption. An additional combined check recovered an accepted provider-specific receipt after its catalog price changed, and altered offer, merchant, or redemption input produced no new write. Independent checks passed 213 cases, including all 10 session proofs, plus TypeScript, lint, Prisma, and fresh and populated 112-migration replay. Stripe deposit cases and the new redemption cases are registered in the hosted inventory, which now covers 53 specs and 106 device assignments. [Pass redemption verification](2026-12-04-booking-pass-package-218.md)

The isolated timer-font rerun at `ede63167` passed all six cases. Both Android jobs passed on the published `00ef106b` head. The trusted review check continues to report incomplete CodeRabbit coverage after the exact zero-finding Codex review. [Android checks](https://github.com/dsbowersock/atmoshaper/actions/runs/47276681331) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47277200017)

#220 also depends on #219. Gift credit (#219) has started, Square deposits (#217) are reconciling with the redemption guards, and saved Calendar views (#224) are in device verification.

### Batch 45 · Collect Square booking deposits

**Integrated head** `528592d10af075d224c3b08a1110a043a4595777` · **Ticket** #217

Square practices can use the same fixed or percentage policy as Stripe. Availability and checkout preserve the agreed deposit, balance, seller, and payment location. Failure, exact retry, cancellation, and refund authorization use the corresponding original receipt. The merged checkout retains the pass redemption guard that prevents another charge on a prepaid booking.

Both Square deposit and pass redemption passed on each device, with identical integrated application, schema, and browser tests at `6374adc7`. The independent pass recorded 227 focused tests, four post-merge fixture checks, TypeScript, lint, and Prisma checks through 112 fresh local migrations. Browser inventory now covers 54 specs and 108 device assignments, including Stripe, Square, and prepaid credit on both devices. Real Square Sandbox verification requires an approved application, seller and location, OAuth grant, signing and return configuration, and authorization for test payments and refunds. [Square deposit verification](2026-12-04-square-booking-deposits-217.md)

The compiled Requests fixture lacked the deposit policy module in three tests on the 46-ticket suite. The fixture now uses the real dependency. All nine tests passed on the integrated Square head, including the signed-in browser journey. The published 44-ticket CI separately reported a missing payment-domain alias in the isolated booking-picker bundle. The picker fixture now compiles the real credit UI and payment helpers and supplies its provider eligibility model. Its two-device retry is pending.

#219, #224, and #230 continue independently. #219 remains the last prerequisite for #220.

### Batch 46 · Save and reopen staff Calendar views

**Integrated head** `5b30e93d7d48f45b8c12e81e1314d0ee4223f806` · **Ticket** #224

Staff save private day, week, month, or seven-day agenda views with staff, venue, and resource filters. Reopening uses current Calendar data and the viewer's current permissions. An unavailable saved view remains empty and does not leave the Calendar waiting for an update. The saved-view list and editor use a bounded mobile dialog.

The corrected app and browser fixture match `4652be17`. Both device cases verified refreshed bookings, all filters, membership isolation, stale-save rejection, and navigation after venue access was revoked. The independent pass ran 69 focused tests, both lane checks, lint, TypeScript, and Prisma. A populated migration preserved membership and its existing grant. Browser inventory now covers 55 specs and 110 device assignments. [Saved Calendar view verification](2026-12-04-saved-calendar-views.md)

The full 46-ticket local suite passed 6,366 tests with 10 environment-dependent skips and the three compiled Requests cases that later passed in the isolated nine-case rerun. Published 44-ticket Code quality reported 6,352 passes, 10 skips, and 10 fixture failures. Subsequent work restored browser lane registration and the RSC, departure, and Requests adapters. Hosted desktop and mobile picker suites failed on their missing bundle alias, reproduced locally and addressed in the fixture. [Hosted quality](https://github.com/dsbowersock/atmoshaper/actions/runs/47276681345/job/144852193023) · [Hosted desktop browser](https://github.com/dsbowersock/atmoshaper/actions/runs/47276681345/job/144853738782) · [Hosted mobile browser](https://github.com/dsbowersock/atmoshaper/actions/runs/47276681345/job/144853738842)

#225 has started independently. #219 is checking expiry of reserved gift credit, and #230 is verifying personal calendar downloads on both devices.

The follow-up picker rerun passed both stale-selection and missing-processor cases on each device at `f0d3f9f7`. That exact 48-ticket head was pushed to draft PR #237, with 48 issue close references and zero deployments. Codex completed with zero findings. Browser build and offline Browser QA passed. The trusted coverage job still reports incomplete CodeRabbit coverage. The dedicated CLI confirmed the first missing range `db095613..52036321` and its 80 paths, then failed before review with `con_err: webSocket connection failed`. [Hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47280485283) · [Hosted Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47280485408) · [Review coverage](https://github.com/dsbowersock/atmoshaper/actions/runs/47281097791)

### Batch 47 · Download a client appointment calendar event

**Integrated source** `6a2032879429d629cab14fd98f7fd480e02bde53` · **Ticket** #230

A confirmed client can download one generic `.ics` event per appointment through the signed-in booking, guest management, or verified delegated attendance flow. The same database snapshot checks current access and confirmation. The accepted client times carry through timezone changes, and the stable UID and persisted appointment revision follow a changed reservation.

Both devices passed existing booking self-service and the corrected calendar download. The new case checked the three booking access paths, daylight-saving fallback, changed venue and time from an already-open page, private-field exclusion, and loss of access after cancellation. Forty focused cases, TypeScript, lint, Prisma, and the browser lane inventory passed. The independent timestamp regression failed against the earlier serializer and passed after the persisted-revision correction. A supplemental broad harness was interrupted for the next browser run. Third-party calendar app import remains unverified. [Calendar download evidence](2026-12-04-client-appointment-calendar.md)

#230 has no native dependents. #219 and #225 continue, and independent discovery work (#235) can start.

### Batch 48 · Apply gift credit to an appointment

**Integrated head** `0cb10e99475e146912b286911e7ae0cd5c4d915c` · **Ticket** #219

The purchaser sees the amount covered by the gift, any remainder due, and the reviewed balance. Eligible single appointments support full coverage, collection at the appointment, or a mixed Stripe or Square checkout on the original merchant. Provider settlement and expiry reconcile that same payment hold. A locked transition releases reserved credit once when the approved checkout window can no longer open.

The worker passed gift credit and adjacent package/pass journeys on both devices, 174 focused cases, lint, TypeScript, and Prisma. Its populated upgrade preserved the existing package balance, merchant, and commitment. The independent correction at `1ac58bd1ab4858aa2b2914607cf3d861a082750c` passed its explicit desktop and mobile cutoff race, retry, $28 balance recovery, and zero processor Checkout starts. Separate synthetic actors and a controlled clock observation keep the test within the production throttle. Focused checks covered future manual requests, ordinary approvals and already-applied credit. Tests used loopback Stripe, in-process Square, and disposable PostgreSQL. [Gift credit verification](2026-12-04-booking-gift-credit-219.md)

#220 can start because #211, #218, and #219 are integrated. #225 and #235 continue independently.

### Batch 49 · Report on bookings and schedule outcomes

**Verified integration source** `9aa8c888d725cef83e192693d9531382d7ba4f63` · **Ticket** #225

Staff Calendar reports reconcile future bookings, utilization, cancellations, no-shows, booking sources, and repeat appointments within the selected practice-local dates and current Calendar access. Prior past confirmed and completed appointments use the same eligibility as Book again. Independent desktop and mobile Chromium passed four report and real rebooking cases. The combined source passed 82 focused cases, lane inventory, lint, TypeScript, and diff checks. #235 continues independently. [Report verification](2026-12-04-calendar-booking-reports.md)

### Batch 50 · Find bookable practices and services

**Verified integration source** `f9adf9962b1d5fc8fd5e77b2e867003411fe4b43` · **Ticket** #235

Owners opt in separately after publishing a booking page. Discovery checks current scheduling entitlement, the public roster, and client-visible primary offers. Listings show the public practice name, public location label, and eligible services. A matching offer opens its branded booking page and survives sign-in. The usual booking flow rechecks eligibility, times, and terms. A practice-bound first-party source is saved when the booking is created and retained on exact retry. Calendar reports preserve precedence for waitlists, walk-ins, and imports. [Discovery implementation](2026-12-04-practice-discovery.md)

The exact discovery journey passed desktop and mobile Chromium, including owner opt-in, excluded services, booking confirmation, Calendar, report attribution, and withdrawal. The 152 focused tests, TypeScript, targeted lint, Prisma, and all 115 fresh disposable migrations passed. Upgrading the verified 114-migration base applied only the discovery migration. The existing policy remained published with discovery disabled, and its confirmed booking kept a null entry channel.

Independent Codex review of the 26 changed paths found no issues. The inherited staff report passed every role on mobile. Desktop verified owner and staff totals, then Chromium's compositor crashed during the staff access-revocation reload. The same host-level compositor failure coincided with earlier desktop therapist timeouts both before and after the discovery change. The inherited #225 report had already passed both devices, and #235 leaves report scope unchanged. #234 can use the verified first-party attribution. External partner listings and social booking actions remain subject to eligibility and authorized provider verification.

### Batch 51 · Restore booking credit after cancellation or no-show

**Verified integration source** `88c7a751ec83b7449b937b4df6c0a754cbaf3029` · **Ticket** #220

Owners set the notice window and three independent credit decisions. The client accepts the terms at redemption, and cancellation or no-show records the outcome against the original credit and commitment. The exact notice cutoff qualifies as ordinary cancellation. A lapsed gift hold releases reserved credit through the payment hold lifecycle. In the settled mixed case, the original $22 Stripe receipt and seller remained on the booking after the $50 gift restoration. Six concurrent PostgreSQL attempts produced one restoration, and incorrect purchaser and booking scopes were refused.

Desktop and mobile Chromium passed class-seat cancellation, lapsed gift reservation, late cancellation, and no-show at `d941a397`. Mobile also passed the mixed Stripe case there. Desktop passed that case independently at `7936f489` after two Chromium compositor failures. The reconciled application passed 267 focused tests, TypeScript, scoped lint, Prisma validation, and all 116 disposable migrations. The populated upgrade preserved prior balances and original payment context.

Independent Codex review covered the exact base `7780a72d` through all 32 changed paths. TypeScript and nine focused test files passed. The test-only correction at `88c7a751` adds the cancellation terms dependency to the existing public-booking browser bundle. Its local Webpack compilation reproduced the missing import and passed with the corrected fixture. The device acceptance and compilation checks used local fixtures. [Credit restoration verification](2026-12-04-booking-credit-cancellation-220.md)

### Batch 52 · First-party social booking links

**Integrated candidate** `4333ad1b8263aa1434f9e4f50b9c26f853560b41` · **Partial ticket** #234

Owners and staff with full Calendar view and change scope can copy a tagged practice link or an eligible primary appointment offer from the published page settings. The ordinary booking page carries the selection and source through sign-in, rechecks current availability and terms, and records the tagged source for Calendar reports. The copied address follows current publication and offer eligibility.

Desktop Chromium passed at `ab1a9b1d`. Reconciled mobile Chromium passed at `ecb3ec17`, with TypeScript, targeted lint, Prisma validation, and 116 migrations on disposable PostgreSQL. Independent Codex review found no issues across the five changed paths from `a5fe0e1d` to `4333ad1b`. An independent run passed all 59 cases across five focused test files. The final candidate changes only the verification plan after the reconciled mobile pass. #234 remains open for partner acceptance, and the integrated acceptance count remains 53. [Social link implementation and verification](2026-12-04-social-booking-links-234.md)

### Batch 53 · Outlook Calendar connection

**Integrated candidate** `6a9fc8060caa52384cbc53f38b6db8da843d5bdd` · **Partial ticket** #231

Desktop and mobile Chromium passed synthetic Microsoft OAuth with PKCE, token rotation, selected private busy intervals in Calendar and ordinary booking, adjacent availability, and generic exports on the chosen writable calendar. Both devices verified lost-response recovery, scoped export deletion, and disconnect isolation. The independent correction clears cancelled intents when dispatch never occurred or the first attempt was definitively rejected. It retains uncertain attempts for recovery and reconciles existing exports beyond the first-export window.

The corrected candidate passed 77 focused tests, including the disposable PostgreSQL export regression, plus TypeScript, targeted lint, and Prisma validation. Reconciliation with the first-party social links had no changed paths in common. The original Outlook candidate passed 265 focused tests and fresh and populated local migration checks. The corrected candidate uses the same Prisma schema and migration and preserves existing Google selections, busy intervals, and export configuration.

The queue correction at `6aae570d60b88094ab255fe74b347fc1c1ea6ca8` advances a queued appointment past a full batch of unresolved retirements on the next sync. Retirements retain their original mapping for later exact recovery, and a current first-dispatch receipt stays with its original sync. Independent verification passed 70 focused Outlook and Google checks, TypeScript, and targeted lint after replaying all 117 migrations in disposable PostgreSQL. [Export queue evidence](2026-12-04-outlook-calendar-231.md#export-queue-correction)

Keep #231 open until an approved Entra test application, authorized synthetic Outlook mailbox, and isolated writable non-default calendar verify actual consent, selected busy reads, generic export creation and later updates or cancellation, and disconnect. The integrated acceptance count remains 53. [Outlook implementation and acceptance plan](2026-12-04-outlook-calendar-231.md)

### Appointment waitlist and class capacity review corrections

The reviewed local application head is `a30edb572b8a7b3b4448466ceb199a7a57e04995` on base `cfd39b7578f3154bb843c5c08d9e61f7fc182a6d`. The correction adds the staff-led release choice, anchors timed advancement to the original opening, allows account and signed-guest first-come moves, dispatches committed releases from card-review cancellation and verified SMS cancellation, and counts active paid seat commitments for named class overrides. The bounded Codex correction handles definitive no-attempt transport results under the practice lock so switching to staff-led release cannot strand an unused automatic hold.

All 177 focused Node checks, TypeScript, and targeted lint passed. Fresh and seeded migrations passed on disposable PostgreSQL. Application action regressions verified account payment and signed-guest approval with the original kept until confirmation. Disposable PostgreSQL verified both channel settlements, staff delivery eligibility, the class override and settlement of existing holds. Browser QA for staff-led settings and action, exact expiry and decline advancement, and first-come account and guest moves remains pending across desktop and mobile. Merge to main still requires completed CodeRabbit coverage of these changes. The accepted ticket count remains 53. [Implementation and acceptance limits](2026-12-04-spec-178-waitlist-review.md)

### First-party service actions

**Integrated application source** `2959bd89b5778893164465289460d34aaef7dcd9` · **Partial ticket** #236

Owners can prepare eligible actions after saving the public roster, then publish a Call-only page with a designated public phone and without online appointment times. Public booking shows the contact only while published. Book and Request use current rules and record practice booking action attribution. Request requires manual approval, and the availability and write paths refuse a stale service or approval decision. The combined review verified service actions alongside first-come waitlist moves and exact resource allocation. All 236 focused cases passed with zero skips, and a fresh disposable PostgreSQL database replayed all 119 migrations. TypeScript, scoped lint, Prisma generation and validation, and the booking-picker fixture build passed.

Desktop verified Book and Request, and desktop and mobile verified Call-only withdrawal and republication before the draft-save correction. Mobile Book and Request reached their expected URLs, and the local development app failed to render the picker or sign-in consistently. Complete desktop and mobile first publication, and mobile Book and Request, on the exact Browser QA build artifact. #236 remains open for verification with a supported assisted-booking provider and authorized synthetic practice access. The integrated acceptance count remains 53. [Service action plan and verification](2026-12-04-owned-service-actions-236.md)

## Provider verification dependencies

Local adapters and owned-link behavior can progress independently. The following acceptance criteria also require authorized provider-side test access. Keep these tickets open while that evidence is outstanding.

| Ticket | Required approval or access |
| --- | --- |
| #231 Outlook provider Calendar | Approved personal Outlook acceptance passed. The dedicated application accepted personal Microsoft consent and the isolated test calendar verified private busy selection, generic create and move, cancellation, and scoped disconnect. Synthetic tests separately verified exact uncertain-export recovery. [Acceptance evidence](#approved-outlook-acceptance) |
| #232 Apple provider Calendar | Apple account recovery is pending. Acceptance requires an authorized synthetic iCloud account with two-factor authentication, a supported revocable test credential, and an isolated writable target. Verify principal and collection discovery, availability changes, conditional generic creates, moves and cancellations, interrupted-write recovery, and scoped disconnect and revocation. [Apple Calendar app access](https://support.apple.com/en-us/102654) · [CalDAV protocol](https://datatracker.ietf.org/doc/html/rfc4791) |
| #233 Reserve with Google | Google Actions Center Appointments Redirect approval, Partner Portal Sandbox operator access, authorized sandbox SFTP and conversion credentials, an eligible opt-in practice with a matching physical Google Maps listing, an approved Google-reachable non-production HTTPS host, and permission for sandbox configuration, feed upload, conversion, and synthetic booking. Verify eligibility, current terms and availability, and a booking from the Google Sandbox entry reaching the same Calendar. [Platform policies](https://developers.google.com/actions-center/verticals/appointments/redirect/policies/platform-policies) · [Sandbox setup](https://developers.google.com/actions-center/verticals/appointments/redirect/integration-steps/setup) |
| #234 Social channels | An eligible synthetic Meta Page or Instagram business profile, a supported partner and approved account, configuration, and test or Sandbox access for its booking button. First-party tagged-link behavior is verified separately in Batch 52. [Meta booking actions](https://developers.facebook.com/docs/facebook-business-extension/fbe/guides/business-configurations) |
| #236 Assisted booking | A supported assisted-booking provider, an authorized synthetic partner practice, and approved test access to verify the same availability, client eligibility, and practice approval on an assisted request. |

The #232 CalDAV prototype stays isolated on `codex/spec-178-232` at `64bec18e8955ac07ecccdfb1155b144f682d7b2e`. It passed 136 focused checks, TypeScript, and targeted lint using synthetic provider behavior. The approved Apple setup must establish what the real server permits before registering a runtime connection or counting acceptance.

Google documents a redirect for eligible wellness merchants. Search and Maps send the client to a merchant- or service-specific booking page, which completes the booking under AtmoShaper's own rules. The approved Sandbox landing must present eligible bookable services and meet Google's first-step account and payment restrictions. Existing practice-owned links provide the reusable destination. [Redirect overview](https://developers.google.com/actions-center/verticals/appointments/redirect/overview) · [Integration policies](https://developers.google.com/actions-center/verticals/appointments/redirect/policies/integration-policies) · [Sandbox review](https://developers.google.com/actions-center/verticals/appointments/redirect/integration-steps/integration-review)

## Review receipts

Draft PR #237 opened at `db0956136636544d09efce9202e5f36f7ace673d`. Codex completed its initial review with zero findings. CodeRabbit reported the exact range from `dc1b0b3079f5227444f11a68807a250cf7b25e67` to that head. Its 30 selected paths matched the full Git range. Its six findings concern cancellation terms, guest-link navigation, booking-detail refresh and recovery, and carrying the rebooking choice through authentication. These findings are pending a grouped correction.

Codex completed the broader PR review at `3ecaee90f98d6f9456ba4db9e4ce725e07b668e1` with zero findings. CodeRabbit rate-limited that 55-path range and reported a 48-minute wait for another included review. The selected list from the rate-limited attempt does not establish coverage.

The CodeRabbit CLI authenticated under its dedicated permission profile. Both the committed-range attempt and its bounded retry failed with `con_err: webSocket connection failed`. The requested delta was `db095613..3ecaee90`, with 36 verified changed paths. The CLI attempt provides no review coverage.

The initial review corrections are integrated at `d5a5245d0fc7856608eebf25f2263f277e0f3157`. The six-path correction requires current cancellation terms for fresh client bookings, retains exact replay, preserves the rebooking service through both authentication entry points, and refreshes booking details and retry feedback. #212 had already repaired guest navigation between fragments. The correction adds a regression for changing and returning to the fragment.

The correction worktree passed six desktop and mobile browser cases, 58 focused booking action cases, TypeScript, targeted lint, and migration checks. The exact merged correction paths match the tested worktree and the combined desktop and mobile retry passed all six cases. The prior published head `52036321` passed 432 booking and Calendar regression checks with three gated skips when run with standard file isolation. Codex and CodeRabbit follow-up coverage remains pending for the applicable correction delta.

Codex completed the 92-path PR review at `52036321`. It found that an expired session could drop replacement intent during sign-in. Both sign-in entry points now retain the replacement reference and verify ownership after sign-in. The three changed paths at merge `5197b97da58b28a024d58bf4b9df817656bb789b` match the tested source `9ea651e7389d3067d999aab077294f0159bbb91d`. Its six desktop and mobile cases include the preserved replacement, successful sign-in, and refusal for an unrelated guest. Five focused files, lint, TypeScript, Prisma generation, and 78 local migrations passed. This correction awaits its own review coverage.

Hosted CI at `52036321` passed the browser build, all four browser lanes, and both Android jobs. Code quality and the aggregate check failed after a Chromium click timed out in the existing offline renderer test. A focused local retry rendered all 84 enabled backgrounds and passed the signed expiry, revocation, and replay checks. The next published head gets a fresh CI run.

At PR head `8d72bcc58e3ce82dd4bc6d9057117ee2d274b729`, CodeRabbit selected 126 paths from `dc1b0b30` and skipped review because the app limited the PR to 100 files. The acknowledgement also reported the included allowance unavailable. The verified CLI range `52036321..8d72bcc5` contains 68 paths. CodeRabbit CLI 0.9.7, using its dedicated profile, returned `con_err: webSocket connection failed` before producing a receipt. Two candidate ranges contain 80 paths (`db095613..52036321`) and 68 paths (`52036321..8d72bcc5`). The exact changed-path manifests are retained locally. The fallback hostname requires authorization before a retry. [CodeRabbit skip](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7395434374) · [CLI network requirements](https://docs.coderabbit.ai/cli/network-requirements)

Codex completed review of `8d72bcc5` and found that imported appointments bypass the existing generic Google Calendar export. Integration `a7404bc72d560ceed01facb11085b2282378affd` exports only newly committed Calendar events, in bounded groups, through the practitioner's existing active connection. The three shipping files match the browser-tested source `b67669ad`. Eight Chromium cases, 105 reservation and 86 provider checks, full lint, TypeScript, Prisma, and local upgrades passed. The committed action regression failed on the pre-fix tree and passed on the integrated head. It verifies that provider dispatch observes committed data and import replay does not export again. The correction awaits review coverage. The aggregate CI job, Code quality, Browser build, all four browser lanes, and both Android jobs passed at `8d72bcc5`. [Codex finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4793633318) · [CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47237654582) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47237654668)

Codex completed review of the 154-path head `6b46a1ce0459008ef0a2afbd87b72700491bf6cc`. It found that a confirmed imported appointment can leave its matching waitlist entry active. The correction at `93a75ed14ad89dd3e42cd97d8a881b7f98ae8326` applies the existing resolver in the same import transaction. The matching entry closes and different practice, time, provider, or required venue entries remain active. The compiled regression reproduced the error before the fix. All eight desktop and mobile import cases, 174 focused checks with three host-specific skips, typecheck, lint, and Prisma passed. Correction review coverage remains pending. The exact-head Actions workflows registered after a delay. [Codex finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4793824749) · [CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47242061294) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47242061330)

At `6b46a1ce`, Code quality, Browser build, both Android jobs, and browser lanes 1 and 4 passed. Lanes 2 and 3 were cancelled when the newer `7266803a` workflow started. The latter publishes 19 tested sub-issues and its CI is running. Codex completed review of the 198-path head and found that unavailable unsent openings can repeatedly occupy the bounded delivery recovery batch. This follow-up remains open. [Codex finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4794106239) · [Current CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47245862781) · [Current Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47245862885)

Code quality at `7266803a` recorded five failures in existing harnesses. Three Calendar cases lacked the staff waitlist dependency in the compiled fixture and passed on the integrated #222 source. The two remaining cases reproduced locally. The compatibility correction retains explicit fixed-field mail construction and registers the existing booking replacement helper in the URL fixture. All 16 affected cases and the authentication mail checks passed locally. Two hosted browser lanes failed because the public-booking Webpack fixture did not include the new venue, reminder, and waitlist notice components. The fixture now bundles the existing child components and location formatter. All 24 desktop and mobile cases passed. Lanes 3 and 4 and both Android jobs passed on the published head. The next published head will verify the fixture corrections in CI. [Code quality job](https://github.com/dsbowersock/atmoshaper/actions/runs/47245862781/job/144749106821) · [Browser lanes](https://github.com/dsbowersock/atmoshaper/actions/runs/47245862781)

The delivery recovery correction at `da82de14d909f720adfb9e9d3fec7e9d3233c69e` defers still-eligible undelivered notices for 60 seconds and processes new delivery intents first. Existing ambiguity fences remain in place. The regression reproduced the stale batch on both devices. The corrected standalone source passed 16 browser cases and 45 focused tests. The #188 combination at `a4476a3f` passed six browser cases, 47 focused tests, Prisma, lint, TypeScript, and the disposable upgrade. The final local merge preserves #215 and registers 37 specs and 74 browser pairs. Correction review remains pending.

Upstream [#238](https://github.com/dsbowersock/atmoshaper/pull/238) advanced main to `36b3deac` during work on `877b8692`. PR #237 reported a merge conflict and two startup failures from the new review workflow. The local reconciliation retained both sets of project notes and the CI assertions. The scheduling runtime and schema retain the previous integration blobs. The next push will run against the reconciled base; substantive CodeRabbit coverage still needs a completed service receipt. [Review workflow run](https://github.com/dsbowersock/atmoshaper/actions/runs/47249988341)

The #222 pre-merge validation held candidate `920b6c8d` because the Square detail query could lose the current-owner predicate and fee actions could bypass current Calendar visibility. Commit `9125af0f` preserves both receipt predicates and rechecks location under the fee lock. Both focused regressions failed before the correction and passed after it. The corrected #222 implementation and its #210 scope changes are integrated at `96ef90e3`.

The full local suite at `877b8692` ran 6,316 tests, with 6,292 passes, 14 failures, and 10 environment-dependent skips. The import test data now supplies its category at `27165949`, the compiled practice departure loader recognizes category ranking at `f76676d2`, and the Square fixture loads real Calendar location permissions. Exact focused reruns passed the affected 2 import, 16 practice and departure, and 17 Square tests. The corrections were confined to test fixtures. Current-head CI must confirm the combined result.

Codex review of `877b8692` identified the practice and venue timezone split in staff appointment availability and missing Google Calendar export after verified SMS cancellation. Review of `27165949` identified the category-only filter in working-hour openings, and review of `6c27bbb6` identified missing waitlist releases when a shift import adds bookable hours. The trusted review job recognized the `27165949` receipt and reported its unresolved finding. [Staff booking timezone](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4794316441) · [SMS cancellation export](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4794316444) · [Category working-hour openings](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4794347708) · [Imported-hours openings](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4794461164) · [Review coverage](https://github.com/dsbowersock/atmoshaper/actions/runs/47251124218)

The four corrections are integrated at `cce23ba9f0a32603d81e95e99421cb3d827eceaa`. Its application and tests match exact tested source `e7525c14`. Staff creation, replacement approval, and rescheduling evaluate the provider's practice-local hours while the venue determines local entry and display. The manual override retains the selected venue. Authenticated SMS cancellation exports only newly cancelled events after commit. Both availability editing and shift import can queue openings for a category-only entry, and import replay leaves the original release intact.

Six Chromium cases passed on desktop and mobile, covering venue time, explicit override, manual category-only release, and a replay-safe imported shift. Typed source checks, lint, Prisma generation, 156 focused tests, and 12 independent integration tests passed. The SMS provider check used a synthetic two-event Google sink. Correction follow-up review is pending. #198 and #207 continue from the integrated source.

The complete local CI unit suite at published `6c27bbb6` passed 6,317 tests with 10 environment-dependent skips. The isolated offline browser job, browser build, and Android installed-tools journey passed in hosted CI. The hosted Android Home job lost its emulator during the legacy-link journey and was retried once on the same head. [Local suite counterpart](https://github.com/dsbowersock/atmoshaper/actions/runs/47252290078) · [Android retry](https://github.com/dsbowersock/atmoshaper/actions/runs/47252289870)

Published `da6498afa052adaa6e84aa0b817d10366d965b96` brought #194 and the four corrections to PR #237. Codex completed the exact follow-up with zero findings. The eight earlier Codex threads were resolved after verifying their integrated fixes. The trusted check then reported incomplete CodeRabbit coverage. The previous hosted Browser QA, Code quality, and Android Home retry were cancelled by the new push. The current hosted Browser build and isolated offline-browser job passed, with the remaining jobs running when this receipt was recorded. [Codex follow-up](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7395449965) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47254739169) · [Current hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47254254980)

The full local CI unit suite on `da6498af` passed 6,321 tests with 10 environment-dependent skips. Both hosted Android journeys passed on the same head. [Hosted Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47254254981)

Hosted Code quality and Browser QA lanes 1–3 also passed at `da6498af`. Lane 4 had spent more than 19 minutes installing Chromium when the next tested batch was prepared. The workflow run and its next exact-head retry remain the evidence for that lane. [Browser lane 4](https://github.com/dsbowersock/atmoshaper/actions/runs/47254254980/job/144779219255)

The combined local unit run at `b730a331` exposed an unresolved class-group payment dependency in the Calendar role-denial fixture. The fixture now records class seller and booking-policy reads and still asserts a denied request reads only its membership. All 14 cases in the affected file passed on retry. The correction changes only the compiled fixture and this receipt.

Published `e1833f21133d2cf457e1136a940ed899d148fc59` added #198, #207, the fixed-venue acceptance, and the fixture correction. Review and hosted checks were requested on that exact head. The predecessor lane 4 Chromium installation was superseded when the new CI started. [Hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47257781466) · [Hosted Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47257782513)

Codex completed the exact `e1833f21` review with zero findings. The trusted workflow recognized the receipt and reported incomplete CodeRabbit coverage. The preceding combined local unit run had 6,330 successes, one compiled fixture failure repaired by the repeat, and 10 environment-dependent skips. [Codex review](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7395449965) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47258369886)

Local `0ebe4c1a` CI unit verification finished with 6,333 passes, 10 environment-dependent skips, and one failure in the request-scoped session inventory. The combined correction at `88610543` adds the verified attendee, couples, and pool render callers, updates the compiled resource adapters, and supplies the existing Calendar Webpack stand-in for Next's link component. All 10 session proof tests and the affected fixtures passed in the 517-case combined run.

Published `62841744978e1c51efb2a8bcab33f951a0825635` added #191, #199, and #208. The prior head passed all four hosted Browser QA lanes, Browser build, the isolated offline-browser job, and both Android journeys. Its Code quality job was still installing Chromium when the new checkpoint superseded it. [Prior hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47257781466) · [Current hosted CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47261552790) · [Current Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47261552866)

The local unit run on `62841744` exposed a public resource projection assertion tied to the earlier inline query and a separate Calendar test loader missing Next's link dependency. The projection test now checks the exact shared named and pooled selections. The Calendar loader exercises the same privacy assertions with a local link stand-in. Both failures were reproduced separately and the two files passed all 17 tests after the test-only correction.

That run finished with 6,330 passes, eight failures, and 10 environment-dependent skips. The remaining six failures shared a service editor fixture missing the pure allocator import and empty legacy resource relation arrays. The editor fixture now supplies both, and all six cases passed the isolated retry. The exact-head Android Home job lost the emulator during the existing legacy-link case, and one hosted retry was requested. [Android retry](https://github.com/dsbowersock/atmoshaper/actions/runs/47261552866)

Hosted Code quality at `62841744` reproduced the same eight fixture failures and identical test totals as the full local run. The corrected files passed the 23 affected cases locally. New hosted CI is required on the repaired integration. [Hosted Code quality](https://github.com/dsbowersock/atmoshaper/actions/runs/47261552790/job/144802122735)

Both Android jobs on `62841744` passed after one rerun of the failed emulator job. [Hosted Android retry](https://github.com/dsbowersock/atmoshaper/actions/runs/47261552866)

The exact Codex review of `62841744` found that ordinary pay-at-appointment requests can leave the booking group requested after all staff approvals. This prevents confirmation and reminder delivery and rejects the delegated guest attendance link. The supported correction will preserve payment and sibling-approval checks and verify existing records. [Codex finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4794983671) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47262044402)

Integrated the three-path correction at `f1b3d90f58cb71c21ebb45b6cc8c6ddc35de8e05`. Staff approval promotes ordinary booking groups only after all appointments and Calendar events are confirmed. A narrow migration repairs equivalent historical rows and keeps existing payment and delivery records. The exact combined source passed four desktop and mobile cases for live and legacy guest and dependent approvals, 69 focused tests, lint, TypeScript, and fresh and populated checks through 103 migrations. The existing auto-confirm notice workflow also passed both devices. A separate desktop couples probe cleared approval and guest delivery before timing out at the Team action. The mobile probe passed, and both combined couples device cases had already passed in #191. Independent integration checked the lock order, exact SQL predicates, existing capability scope, and 28 focused cases. Follow-up review is pending.

All four hosted browser lanes passed on `62841744`, alongside Browser build, the isolated offline-browser job, and the Android retry. The later full local run at `dd290764` passed 6,332 tests with 10 environment-dependent skips, five compiled departure fixture errors repaired in #192, and one existing Chimer viewport timeout. The standalone Chimer retry on the same source passed. [Hosted browsers](https://github.com/dsbowersock/atmoshaper/actions/runs/47261552790)

Published `43c767f494d6a8f46d9ca8c8aec2de6a9a6abfd7` added #192, #205, #209, and the ordinary approval correction. Codex completed the exact review with zero findings, the verified approval thread was resolved, and the trusted check still reports incomplete CodeRabbit coverage. The full exact local run passed 6,340 tests with 10 environment-dependent skips and a single older fee-consent fixture failure. The #221 fixture now provides the adapter for the shared resource-window check and the precise regression passed. [Codex follow-up](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7395449965) · [Trusted review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47265929227) · [Published CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47265239052)

Hosted Code quality on `43c767f4` reproduced the same fee-consent failure and totals. Browser lane 2 passed 224 cases and failed one inherited narrow launcher check on mobile on both attempts. The launcher fixture now measures the region exposed to visitors while the fallback and streamed dashboard overlap briefly. The original six-link and overflow assertions passed on desktop and mobile after the fixture change. Hosted lanes 3 and 4, Browser build, the offline browser job, and the Android retry passed. [Hosted Code quality](https://github.com/dsbowersock/atmoshaper/actions/runs/47265239052/job/144814135134) · [Browser lane 2](https://github.com/dsbowersock/atmoshaper/actions/runs/47265239052/job/144816033863) · [Android retry](https://github.com/dsbowersock/atmoshaper/actions/runs/47265239070)

### Independent integration review

Standards and Spec reviewers compared verified main `36b3deac4f12c48c746e93267f87cfef13dff094` with `f8fea5b6a4984e3354bcb75931d64c68bc53552d`, a 479-path change. The Standards review confirmed that unresolved retired Outlook work could starve later exports and that class overrides ignored active paid seat holds. The Spec review confirmed a missing staff-led release setting, imprecise timed advancement, two omitted cancellation dispatch paths, and first-come links restricted to making a new reservation. The approved provider test gates remained nonlocal.

The Outlook correction at `665e720d` preserved exact uncertain identities while permitting later healthy appointments to export. The independently reviewed candidate passed 70 Outlook and Google checks after all 117 disposable migrations. Repository-wide lint flagged an unused test mock binding, which was removed without changing the rendering behavior at `cfd39b75`.

On the published `1e23bfe4` checkpoint, hosted Code quality and the local Node suite each recorded 6,355 passes, 10 environment-dependent skips, and 34 failures. All 33 Calendar failures were missing a new module in an existing compiled fixture. A Home test mock forwarded the Next Link `prefetch` property into its native anchor. The test-only correction `4926e00b` passed Calendar read recovery and the ten Home and independent Calendar tests on the combined Outlook source. The Outlook projection includes only the provider label and busy interval fields. [Hosted quality evidence](https://github.com/dsbowersock/atmoshaper/actions/runs/47286746931/job/144885346552)

Codex's GitHub review for exact published source `1e23bfe4b3fb8a6a99182b93319773e59e70a7de` completed with zero findings. The trusted coverage workflow still reports incomplete CodeRabbit coverage. [Published review check](https://github.com/dsbowersock/atmoshaper/actions/runs/47287320863)

The six waitlist and class scope corrections plus the final delivery race are integrated at `e3709295`. The integrated Outlook, waitlist, and owned Book/Request/Call paths at `2c6e42cd` passed 236 joined cases with zero skips, TypeScript, targeted lint, and a clean disposable replay of 119 migrations. The Outlook fixture is registered for both device projects, for a total of 57 specs and 114 assignments. It requires an explicitly authorized synthetic fixture to attempt OAuth. The production Browser QA artifact is the next verification seam for the incomplete local browser cases.

### Scoped CodeRabbit waitlist review

CodeRabbit completed the 55-path waitlist scope at `1fcea729` and posted 16 findings. The integrated source `97a48de6` addresses 15 supported findings. The remaining proposed offer deadline change was refuted by the exact-released-capacity matcher and a regression. The correction also preserves accepted generic venue snapshots after the owner removes the current public label. Combined verification passed 191 focused checks with zero skips, TypeScript, scoped lint, and Prisma generation and validation. Browser evidence includes both devices for staff venue permissions, repeated time and synthetic notification channels, plus desktop timed advancement. Mobile timed advancement passed on the verified CI-built app after the existing assertion was scoped to the visible main landmark. The 93-path next review awaits included quota. [CodeRabbit receipt](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6192013824)

### Second scoped CodeRabbit review

CodeRabbit completed a 98-path review and its continuation on `0e198946`. Grouped application source `ab6e3273` addresses 33 of 36 findings. Disposable PostgreSQL confirmed the existing Serializable booking transaction forces a retry for the two reported stale policy and venue edits. The booking solver already rejects concurrent packages with a timed opening or release, and the regression verifies both paths. The combined correction passed 422 focused Node 24 tests, scoped lint, TypeScript and Prisma validation. A further nine Calendar independent-practice checks passed, including the signed-in workspace browser case. The verified CI-built app passed tracked timed advancement and staff venue tests on both devices. The staff fixture scopes positive labels to the visible page and preserves both whole-page privacy assertions. Both devices passed course conversion at capacity, successive-provider booking after a stale quote, and guest-link navigation while lookups were pending using disposable fixture variants. The correction awaits its exact CodeRabbit review. [Review](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6192996842) · [Review continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6193017946)

### Third scoped CodeRabbit review

The review covered all 81 selected paths at `85c0cb11`, including the complete preceding correction delta. CodeRabbit published all 42 inline comments across two recorded review batches. The repository's trusted check reported 241 uncovered paths at that head. The application and test corrections at `8fbb1bd6` address 40 reports, plus five fixture issues from the first review continuation. The current walk-in route passes an empty client list. The real public availability engine returned no eligible account-required waitlist opening for an unlinked guest in eight synthetic cases. [Review](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6193988879) · [Continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6194006693) · [Trusted check](https://github.com/dsbowersock/atmoshaper/actions/runs/47392390772)

#180–#188, #192, and #213 cover the first-come cutoff, repeated practice-local staff opening, exact booking replay, and bounded recovery for competing offers and delivery. #193–#196 and #198–#199 cover fixed-venue scheduling, mobile visit details, appointment-series consistency, and couples links. #200–#201, #203, #205–#206, #210–#211, and #218–#220 cover client selection and recovery, class and course cutoffs and capacity, accessible staff appointment controls, and credit presentation. #214 and #226–#228 cover recoverable opt-in import notices, correct local-day coverage, and clean import and solo-practice fixture behavior.

The prior CI artifact passed the full solo-practice switch on desktop and mobile after the fixture scoped visible booking and payment controls and waited for the existing clock. Each run covered the synthetic $72 reception payment, both receipts, original-service rebooking, and the competing waitlist claims. Both staff waitlist cases passed on both devices after requiring both form POSTs to finish before asserting the single committed outcome. The local SMS fixture accepted only the valid message, with a recoverable error for an incomplete request. A separate optional SMS browser run stopped before delivering because its dev build loaded stale local database ports.

The combined branch passed fresh and populated disposable PostgreSQL through all 121 migrations, including existing records for booking groups, waitlist withdrawals, and import notices. The existing protected appointment-notice action shares a bounded import batch between fresh and retry work and retains the existing mail admission checks. Hosted migration and provider acceptance remain separately gated. Once the current CI and Codex run starts, the next bounded CodeRabbit request can cover the corrected paths on the published branch.

### Fourth scoped CodeRabbit review

CodeRabbit completed 98 selected paths on `93ffdb9d70009355b0ab536a286b32f968134b6a`, covering all 70 paths in the preceding correction. The trusted workflow recorded 196 uncovered paths on that head. Exact-head Codex reported zero findings. Hosted Code quality, Browser build, offline and all four browser lanes, aggregate CI, and both Android jobs passed. [Review](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6194977221) · [Continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6194996641) · [Coverage](https://github.com/dsbowersock/atmoshaper/actions/runs/47403274356) · [CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47400286495) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47400286254)

Combined correction `a37a3c8839cb636fae79623aa3b7c7ba2c839444` covers timed waitlist recovery and withdrawals (#179–#188, #213), booking choices and resources (#191, #193–#194, #200–#201), staff schedule and appointment changes (#196, #210–#211, #222, #227), class waitlist payments and capacity (#203, #205–#208, #218, #220, #223), solo-practice fixtures (#228), and Outlook export recovery (#231). The correction addresses 43 of 45 reports. Import notices now remain retryable after pre-SMTP failures before the final delivery claim. An interruption after that claim still requires provider delivery reconciliation. The existing concurrent package reassignment finding requires a separate departure policy decision for #202 and tracked follow-up. [Import notice review](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4804502103) · [Package reassignment review](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4804502118)

The joined correction passed 266 credential-free cases and five supplemental cases on disposable PostgreSQL, zero failures. The disposable database applied all 121 migrations. TypeScript, targeted lint, Prisma validation, the phone and desktop staff Calendar fixture, and nine independent-practice checks passed. The full #228 solo-practice switch passed on both devices using the preceding application artifact with the stricter test fixture, through synthetic payment, receipts, rebooking, and exact waitlist competition. The next scope can review the new correction paths and additional uncovered source. Provider evidence and authorization remain independent of CodeRabbit and CI.

### Codex correction for Outlook export recovery

Exact `3c55f23e` Codex review found that a paginated recovery scan could block all exports on a selected Outlook calendar. Code `a57945dd78d78e50d1db45bbfad51828fbc70d24` processes independent writes before the recovery scan. A failed lookup leaves uncertain mappings fenced, and a completed no-match lookup authorizes a new attempt only for that exact mapping revision. Three pre-fix negative controls and 33 passing focused cases established this behavior, including seven with disposable PostgreSQL and synthetic Graph traffic. All 121 migrations applied, and scoped ESLint and full TypeScript passed. Exact review and CI are requested on the new published head. [Codex finding](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4804818935)

The CI Browser QA artifact for `3c55f23e` had the same source tree as the integration commit. It passed the full desktop and mobile #228 loops, including synthetic checkout, receipt, rebooking, and competing waitlist claims. Both devices also passed timed waitlist decline and expiry, and 12 earlier-opening replacement cases passed across account and verified guest flows. Both Android jobs passed. [Browser build](https://github.com/dsbowersock/atmoshaper/actions/runs/47407546196/job/145302017612) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47407547049)

The four desktop and mobile staff waitlist cases for #185 and #222 passed with fixture correction `98c7f179`. The original run timed out after both POSTs returned while the browser waited for a streamed response body. The correction verifies both action responses, one durable winner, the losing page, the successful withdrawal notice when applicable, and the availability of the exact opening. It changes only the tracked test fixture.

### Fifth scoped CodeRabbit review

CodeRabbit completed 98 selected paths on `3313707c6699e7df9c71e81b7b578711b18547fc`. Both recorded review batches matched the actual comparison and included all 60 preceding correction paths. The trusted check reported 148 paths still awaiting coverage. Codex found zero issues at that head. The prior Codex Outlook correction and 43 fully corrected CodeRabbit conversations were resolved. The earlier import-mail interruption after the delivery fence and the concurrent-package departure policy remain open follow-ups. [Review](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6195927215) · [Continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6195945192) · [Coverage](https://github.com/dsbowersock/atmoshaper/actions/runs/47414320731) · [Codex](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7422316134)

Combined source `48baca67e98f3cd7745df5a3617292a19f2165db` addresses the new 32 findings. Booking and waitlist changes cover pending receipts, repeated local starts, fresh category and hold checks, and exact card consent replay (#180, #183–#185, #188, #193–#194, #211, #213). Calendar changes cover availability and venue permissions, appointment-series and class cutoffs, walk-in input and countdown, and appointment-specific SMS arrival (#190, #195–#196, #203–#206, #209–#210, #215, #222–#223). Outlook and Google availability, import notice lock evidence, discovery diagnostics, and the solo practice fixtures are also covered (#214, #228, #231, #235). Outlook accepts concurrent scheduling changes while using a versioned export claim. A complete negative scan after a possibly dispatched cancelled create moves that receipt to explicit reconciliation. Old receipts stay fenced, and new work continues. A proven missing event can be recreated with a new identity.

The combined suite passed 233 credential-free cases and the 15 gated cases on disposable PostgreSQL, covering schema readiness, locked notice delivery, and synthetic Outlook export behavior. All 121 migrations were present. Full TypeScript, scoped lint, Prisma validation, and source diff checks passed. The 156 browser harness checks included fault injection for simultaneous assertion, browser-close, and database cleanup failures. Twenty staff, class, credit, mobile-visit, and solo cases were discovered. Separate focused checks passed all 26 desktop and mobile intercepted booking cases, all four staff waitlist cases on the verified application, and exact-source walk-in controls on phone and desktop. A disposable database proved the current category check and the authorized venue-hold query.

The published `3313707c` source passed hosted Code quality with 6,474 passes and 18 environment skips, Browser build, offline checks, three browser lanes, and both Android jobs. One mobile Breathing test sent its first click while parts of the page were still loading and its first shortcut before the shell handled it. The fixture correction waits for observed activation on cold routes and retains the original focus and layout checks. The exact application artifact then passed twice on each device with the corrected test. The hosted retry on the same published `3313707c` source passed the mobile lane and the aggregate CI check. [CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47410595460) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47410595215)

### Sixth scoped CodeRabbit publication retry

CodeRabbit selected 98 paths from `36b3deac4` through `fddfda15`. It published one of the three numbered submissions and reported that GitHub timed out while it published the second. The automated coverage status counted the path list from the first submission and reported 92 uncovered paths. Independent replay of the completed receipts found 190 uncovered paths on `fddfda15` after excluding the failed publication. Retry with smaller exact scopes and verify all numbered submissions. Codex completed the exact review with no new unresolved findings. [CodeRabbit failure](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7423802395) · [Automated coverage](https://github.com/dsbowersock/atmoshaper/actions/runs/47424164024) · [Codex](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7423422805)

Combined application and test commit `30ba7a0999c77df5432aa2d19f0de4141a189c90` follows the verified findings. Appointment and waitlist changes cover recovery from a stale slot, the same held category footprint and venue precedence, mobile visit scopes, itinerary replay and start cutoffs, grouped booking previews, and the newest reminder preference (#183–#185, #188, #194, #201, #211–#214). The Calendar and payment changes protect the pending walk-in draft, keep class capacity tied to a recoverable exact Stripe receipt, and reject sub-minimum gift balances before debit (#203, #206–#209, #219, #222). Outlook reports busy refresh and export independently. It keeps a writable target pinned, retires a confirmed missing source, and reconciles existing exports on their approved calendars. A complete exact lookup is still required before treating an uncertain create as absent. Discovery scans successive name-ordered pages until the result limit or exhaustion (#231, #235).

The combined focused run passed 319 cases, with 17 database-gated checks covered in separate local runs. The independent PostgreSQL runs applied 121 migrations and verified changed Calendar permissions, import notice locks, class checkout recovery, and synthetic Outlook export settlement. Twelve desktop and mobile staff, timed waitlist, walk-in, and mobile visit cases passed on the verified `fddfda15` application artifact with the revised fixtures. The corrected booking and walk-in components each passed targeted desktop and mobile checks using synthetic responses. The itinerary cutoff test failed on the preceding source and passed with the check immediately before the first write. Current-head hosted CI and reviews verify the combined correction.

The prior import-mail transport ambiguity and concurrent-package departure policy remain follow-ups. A class checkout submitted to Stripe without a known session remains reserved pending authoritative provider evidence. Outlook matches already located within the lookup budget can settle safely. Unmatched receipts remain fenced after a partial provider scan. The draft preview already excludes concurrent and successive service options. Existing guest links keep their signed expiry, and new booking receipts and configured appointment notices issue links for the current schedule. All five provider acceptance tickets remain open. [Provider requirements](#provider-verification-dependencies)

### Seventh scoped CodeRabbit review

The smaller review completed both numbered submissions and verified all 54 selected paths on `e58aef46`, including all 40 application and test corrections. Strict replay found 141 outstanding paths on that commit. The automated workflow reported 90 because it also counted the first submission from the earlier failed publication. Nine earlier corrected conversations were resolved after source and review verification. [Primary review](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6197475291) · [Continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6197486824) · [Workflow](https://github.com/dsbowersock/atmoshaper/actions/runs/47434275449)

On exact `e58aef46`, hosted Code Quality and the independent local Node suite both passed 6,509 tests with 27 environment skips. Browser build, offline checks, the four Browser QA lanes, and both Android jobs passed. The local disposable database runs on the exact CI-built artifact passed all 14 waitlist and staff cases, both full #228 solo-practice switches, and all four synthetic Outlook cases. The first-party partner-independent run passed discovery on both devices and all six Book, Request, and Call cases. Both social-link cases reproduced a missing tagged sign-in fallback when the selected service was withdrawn. The scoped correction passed all 10 device cases on its locally built browser artifact. [CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47427262743) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47427262686) · [Codex](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7424591925)

Combined application and test source `28164a485628d33a36a85083c530ac7403037472` includes the social fallback and 19 review dispositions across waitlist releases, replacement eligibility, discovery, Calendar, payment, and Outlook. Duplicate working-hours notices are fenced by practice and suppressed only when the same recipient has a usable notice for the exact opening. A fixed venue uses its own start grid. Calendar accepts equivalent whole-minute countdown values and requires the saved-views column. Discovery checks at most 200 candidate rows per public request, continues with the same search, and matches the displayed service and variant name within a single offer. Outlook reports outstanding work on unwritable prior calendars and shares its recovery deadline across selected calendars. The small gift remainder minimum applies when an online processor will collect the balance. An indeterminate class checkout stays reserved pending authoritative Stripe evidence because a paid receipt can settle after local expiry.

The combined focused suite passed 145 cases and gated 18 to disposable database verification. Separate 121-migration PostgreSQL runs passed Calendar and Outlook regressions. The new working-hours overlap browser case passed desktop end to end. Mobile verified the exact single opening and one captured notice before a development bundle load error prevented the last rendering assertion. The production-style hosted artifact is the next device check for the combined correction. The five real provider acceptance tickets remain open.

### Eighth scoped CodeRabbit review

Verified both numbered publications for all 80 selected paths at `9c3678b0`, including every one of the 29 previous application and test corrections and the solo-practice test. Replay starting at the actual merge base left 89 paths outstanding. The automated workflow reported 77 because it credited part of the earlier failed publication. Verified source evidence supported resolving 19 previous conversations. Exact Codex found no major issues. Hosted `qa`, Android, and all four browser lanes passed. Code Quality had 6,514 passes and 29 environment skips. The exact hosted artifact passed 28 waitlist and staff Calendar cases, 10 booking-link cases, both solo-practice journeys, and both synthetic Outlook cases. Four initial guest fixtures passed with the same assertions on localhost after the numeric HTTP cookie lookup omitted the Secure cookie. [Primary review](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6198064703) · [Continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6198078520) · [CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47437116934) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47437116625) · [Codex](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7425892329)

Combined application and test source `eed489b6993e4891af771f77d98f39f2a8519792` addresses 19 findings. Contended releases remain retryable before their claim deadline. Staff-led offers apply entry constraints before picking one sequence. Timed, first-come, and solo-practice browser cases observe both claims waiting in PostgreSQL and verify a single booking (#180, #182–#185, #188, #213, #228). Payment and saved-card settlement recheck the held deadline after locking the original booking, keeping the original in place if the proposed visit expires (#212, #213, #216, #217). Provider-specific mobile delegation and booking workload tests exercise the intended guards (#190, #194, #197). Calendar readiness checks both couples-booking columns (#198, #199). Outlook preserves newer consent when an older callback's state mismatches, rejects malformed callback delimiters, and rechecks the first-export window without discarding prior receipt recovery (#231). First-party booking and discovery tests verify the affected practice and clean up on setup failures (#234–#236).

The joined run passed 234 focused cases. The 19 gated cases passed in separate disposable PostgreSQL tests with all 121 migrations. Full TypeScript, scoped lint, Prisma validation, and source diff checks passed. The corrected tests passed 18 first-party booking cases, eight waitlist cases, and both full solo-practice journeys on the verified `9c3678b0` runtime. The exact combined hosted artifact, Codex, and CodeRabbit verification are pending. The five real provider acceptance tickets remain open. [Provider requirements](#provider-verification-dependencies)

### Ninth scoped CodeRabbit review

Verified all 80 selected paths and three immutable publications on `46656d90`, including the 23 previous correction paths. Complete-publication replay left 32 uncovered paths. The automatic check reported 25 because it credited part of an earlier failed review. Exact Codex reported no major issues. Required `qa`, all four hosted browser lanes, and both Android jobs passed. Code Quality passed 6,516 tests with 30 environment skips. The verified hosted runtime passed 38 additional desktop and mobile cases, including the full solo-practice journey and synthetic Outlook. Nineteen prior conversations were resolved after exact review verification. [CodeRabbit](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6198657062) · [Continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6198671091) · [Final submission](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6198684525) · [CI](https://github.com/dsbowersock/atmoshaper/actions/runs/47446115360) · [Android](https://github.com/dsbowersock/atmoshaper/actions/runs/47446115498) · [Codex](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7427054857)

Combined source `67b8f24c92409bddcd49cbcf786a7eca73efb3e5` addresses 48 scoped findings. Linked request review verifies current permission for every therapist reservation and checks the occupied start before confirming. A replacement preserves an original visit that has already started. Notice choices serialize on their shared practice client so the newest explicit consent wins across a move (#197–#200, #212–#215, #222). Waitlist sweeps finish healthy queues when another lookup fails (#180–#188). Outlook preserves consent on access failure and sends undispatched events only to the selected calendar while prior receipts retain their original calendars (#231). The room-phase migration builds and retires indexes in standalone concurrent operations. Deposit constraints validate in a later migration after installation locks commit (#192, #216, #217).

The combined suite passed 225 focused checks. Separate PostgreSQL runs passed all 20 gated Outlook and Calendar checks. Fresh Prisma migration deploy applied all 124 migrations on disposable PostgreSQL, and a populated fixture preserved legacy rows and enforced the new constraints before validation. TypeScript, ESLint, Prisma validation and the diff passed. The revised 40 desktop and mobile booking, Calendar, resource, Outlook and synthetic payment cases passed on the preceding verified production artifact. Review and hosted validation for the combined head follow publication. The owner completed Azure account setup. Real Outlook acceptance awaits the approved test app registration and isolated calendar journey. [Provider requirements](#provider-verification-dependencies)

### Approved Outlook acceptance

The approved dedicated Microsoft test registration supported the owner’s personal Outlook account. The owner completed browser consent. Microsoft Graph verified that the newly created isolated calendar was writable and separate from the default calendar. The exact CI application runtime was built from `da801b76e4e3b3a91606c79c8a1a65b49c0c9181`. It matched the application source in `410673511d473c32594682abde24421c883715fc`, which changed only the SMS browser locator. All 124 migrations ran on disposable PostgreSQL. [Browser artifact run](https://github.com/dsbowersock/atmoshaper/actions/runs/47455830964)

The staff Calendar showed the private interval as Outlook busy. Public booking excluded its exact interval and kept the adjacent slot available. The test then selected the same approved calendar as the dedicated export target after deselecting it as a busy source. A synthetic booking produced a generic private event with no customer details, attendees, or reminder. Moving the booking through staff Calendar updated the same external event. Cancellation removed that event. Disconnect cleared local Outlook credentials, selections, and imported time. A later booking stayed local with no Outlook mapping. The synthetic busy fixture was removed and all loopback services stopped. The approved test calendar is empty. [Outlook issue](https://github.com/dsbowersock/atmoshaper/issues/231)

The earlier import-mail acknowledgment, concurrent-package departure reassignment, expired guest link recovery, and indeterminate Stripe checkout conversations remain recorded for follow-up. Import mail needs an authoritative transport result or idempotent provider retry. Concurrent packages preserve current reservations and need a separate group reassignment policy. Existing guest links keep their signed expiry, and a verified recovery or move-notice policy needs approval. Indeterminate Stripe attempts preserve capacity until the provider proves the exact outcome. [Mail acknowledgment](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4804502103) · [Package coverage](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4804502118) · [Guest recovery](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4805882664) · [Checkout evidence](https://github.com/dsbowersock/atmoshaper/pull/237#discussion_r4806505972)

### Tenth scoped CodeRabbit review

CodeRabbit covered all 69 remaining paths on `410673511d473c32594682abde24421c883715fc` in two immutable submissions. The independent source-path replay reached zero remaining gaps after excluding the incomplete earlier submission. The trusted review gate and exact Codex receipt passed. Browser build, offline browser, all four browser lanes, required `qa`, and both Android jobs passed. The code quality run recorded 6,520 passes and 31 environment-dependent skips. Exact correction deltas that follow this snapshot require their own completed coverage. [Primary review](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6199208058) · [Continuation](https://github.com/dsbowersock/atmoshaper/pull/237#pullrequestreview-6199217488) · [Codex](https://github.com/dsbowersock/atmoshaper/pull/237#issuecomment-7428746967) · [Trusted review gate](https://github.com/dsbowersock/atmoshaper/actions/runs/47459087441)

### Tenth review corrections

Combined source `f2cb90f2d068f3c84c36c9d1f7d039356008a574` addresses 35 confirmed findings and an independently reproduced locator issue. Staff-reviewed ordinary bookings retain calendar export and cancellation for the still-active reservation after another item is declined. The cancellation locks and releases only the active remainder while preserving all-or-nothing changes for linked and paid bookings. The legacy client request preserves primary service, current terms, and client eligibility under the locked practice policy. A repeated clock start has a distinct selectable control in the unassigned public picker. These corrections cover booking policy and availability (#190, #193), booking eligibility and self-service (#211, #212), linked visits (#199–#202), and the calendar download (#230).

Fixtures verify practice-scoped waitlist contention and SMS transport (#182, #187), ordinary notice and client actions (#197, #214, #215), payment replay and unchanged pending state (#207, #208, #216, #217), safe room contention and phase edits (#191, #192), role and refund scope (#222, #223), saved views (#224), booking sharing (#229), and exact Outlook lookup and rejected-create recovery (#231). The combined suite passed 389 focused cases using the repository-pinned Chromium. Separate PostgreSQL tests passed all 19 gated Outlook cases and three Calendar readiness cases with the full 124 migrations. The revised fixtures passed 34 desktop and mobile cases under controlled providers and real disposable PostgreSQL. TypeScript, scoped lint, Prisma validation, and the local application build passed. Exact post-push CI and correction review follow the next publication.
