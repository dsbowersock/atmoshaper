# Agent workflow follow-up

1. Apply native PR, resolved-thread, and existing QA requirements to main. Validate the trusted review receipt check against PR #176's unresolved finding and PR #177's completed receipts. When the workflow runs on main and records both expected outcomes for current evidence, wire its status into the ruleset. Keep manual exact-range verification available for valid CLI review receipts until their GitHub representation is settled.
2. Run offline renderer acceptance in its own QA dependency. Keep local full-suite coverage, compare CI test inventory with the isolated fixture, and capture browser diagnostics for a renderer timeout.
3. Publish the scheduling guide, glossary, and design records together so clean task worktrees can find the live spec and the reasons behind the decisions.
4. Reuse the approved ticket publisher through a plan, publish, and verify flow. Exercise a simulated lost response and a resumed run before using it again.
5. Update the installed grilling skill to ask one decision at a time, with examples for pricing versus parity and blocked time versus unattended processing.

Use a separate branch for these changes. The [scheduling implementation](https://github.com/dsbowersock/atmoshaper/issues/178) can keep working from its own ticket graph while the tooling branch is reviewed.
