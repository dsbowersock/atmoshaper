# Scheduling and booking

1. For implementation, open [spec #178](https://github.com/dsbowersock/atmoshaper/issues/178) and the blocker links on your ticket. Check the integration branch or PR on GitHub, record the verified base and head, and compare them with `git status --short --branch` and `git rev-parse HEAD origin/main` before using local baseline claims. Keep work in a task worktree and preserve the original checkout's edits.
2. Use the [domain glossary](../../GLOSSARY.md) and [shared availability decision](../decisions/0005-shared-scheduling-availability.md) for Calendar reservations, client-visible times, and resource conflicts.
3. Consult the [parity plan](../superpowers/plans/2026-12-03-scheduling-booking-parity.md) for delivery tracks, the [waitlist plan](../superpowers/plans/2026-12-03-appointment-waitlist.md) for waitlist work, and the [competitor evidence](../audits/2026-12-03-scheduling-booking-parity.md) for scope or acceptance details.

GitHub issue and PR records supply live implementation status. Use [project state](../project-state.md) for release and provider boundaries. For a checkout that predates this guide, the GitHub spec and sub-issues provide the agreed product decisions.
