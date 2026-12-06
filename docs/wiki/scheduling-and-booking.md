# Scheduling and booking

1. For implementation, open [spec #178](https://github.com/dsbowersock/atmoshaper/issues/178) and the blocker links on your ticket. Check the integration branch or PR on GitHub, record the verified base and head, and compare them with `git status --short --branch` and `git rev-parse HEAD origin/main` before using local baseline claims. Keep work in a task worktree and preserve the original checkout's edits.
2. Use the [domain glossary](../../GLOSSARY.md) and [shared availability decision](../decisions/0005-shared-scheduling-availability.md) for Calendar reservations, client-visible times, and resource conflicts.
3. Consult the [parity plan](../superpowers/plans/2026-12-03-scheduling-booking-parity.md) for delivery tracks, the [waitlist plan](../superpowers/plans/2026-12-03-appointment-waitlist.md) for waitlist work, and the [competitor evidence](../audits/2026-12-03-scheduling-booking-parity.md) for scope or acceptance details.

GitHub issue and PR records supply live implementation status. Use [project state](../project-state.md) for release and provider boundaries. For a checkout that predates this guide, the GitHub spec and sub-issues provide the agreed product decisions.

Owners manage the business name, main booking address, and locations in **Calendar → Practice details**. Use **Booking settings → Providers** to set each person's public name and URL name, and **Public page → Public roster** to choose who appears. The optional state-prefixed branded address is managed under **Public page**.

Former main addresses redirect for at least 90 days while the booking page remains public. After 90 days another practice can claim the address. Update shared links before that happens. Former practitioner URL names remain tied to the same person within their practice.

Practitioner links use `/book/practice/provider` or, when a practice publishes several fixed locations, `/book/practice/location/provider`. Calendar shows a share link for each published location. A location link uses that location’s hours, and the address stays the same when the location’s display name changes. Existing links with `/therapists/` redirect and retain their query. For a practice whose URL name is a US state, the short practitioner link uses `/providers/` to keep it distinct from state-prefixed branded addresses.
