# Web practice and background purchases, batch 1

GitHub's live sub-issue graph on November 30, 2026 had 18 open tickets and 21 blocker relationships. Independent practice setup and individual background purchase were the two tickets without blockers. The integration branch `codex/web-practice-138` starts at `366e90eceaac1c67476f8dbccccc26485c7af576` on `origin/main`. [Spec #138](https://github.com/dsbowersock/atmoshaper/issues/138) · [Practice setup #139](https://github.com/dsbowersock/atmoshaper/issues/139) · [Individual backgrounds #151](https://github.com/dsbowersock/atmoshaper/issues/151)

## Independent practice setup

1. Trace Calendar setup, authenticated practice creation and membership checks, and the existing private booking state. Exercise repeat setup, setup after joining another practice, and the existing ownership cap with synthetic accounts.
2. Reuse the current practice and professional profile stores. Make setup discoverable from Calendar and preserve the current authorization checks for every read and mutation. Keep setup private and support pay at the appointment with no merchant connection.
3. Verify the signed-in setup path, anonymous visibility, and relevant Calendar and access regression tests. Use synthetic data in local verification.

## Individual background purchase

1. Exercise Clock's background selection for included, locked and owned backgrounds. Follow the individual purchase entry point through existing checkout and verified fulfillment using synthetic outcomes.
2. Use the canonical selected-background access decision across Clock and shared background surfaces. Verify that the individually owned option stays available after membership ends, including the transition from membership coverage to permanent ownership.
3. Preserve pricing, purchase history, existing entitlements and signed reconciliation. Run the Clock, access, checkout and fulfillment regressions.

## Integration checkpoint

Integrate the two ticket branches, run the combined tests, typecheck, lint and diff checks, and review the full diff against both tickets and repository standards. Report any acceptance evidence that still needs a hosted or provider-backed run. GitHub publication can trigger a Vercel Preview deployment, so obtain authorization before publishing if that deployment would run.

The live tracker counts blockers as resolved when their issues close. On the integration branch, #140 and #153 can build on this batch. #152 also needs #150. Keep #138 open while its remaining work is pending and obtain authorization before starting another ticket.

## Local verification

- `2cf2189e` and `13372f03` delivered the two tickets. `216e9f0b` applied the grouped Standards and Spec review corrections, and `57f147e3` updated shared test fixtures. Both reviewers cleared the corrected application source.
- The integrated regression run passed 717 tests across Calendar setup, workspace access, signed fulfillment, reversals, membership expiry and background access. The Calendar Chromium fixture uses the real page and action with synthetic authentication, persistence and action dispatch. The signed webhook fixture verifies the signature and fulfillment replay against synthetic persistence.
- Four desktop and mobile Chromium cases passed against the Browser QA build. They covered the Clock checkout POST and policy consent, the pending and settled Account callback, retained ownership after membership expiry in Clock and Music, and reopening the original cart on cancellation. All browser checkout and payment responses were synthetic.
- Prisma client generation and schema validation, TypeScript, changed-file ESLint and `git diff --check` passed. The provider-inert Browser QA build produced 118 static pages. The nullable Calendar field requires its migration before rollout. The migration and hosted checks remain release gates.
