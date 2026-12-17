# Web Settings implementation plan

[Settings specification #267](https://github.com/dsbowersock/atmoshaper/issues/267)

Start from the verified origin/main revision `02ec13af`. Keep each ticket in an isolated worktree and integrate the reviewed changes on one branch. The issues remain open until the integration pull request is merged with separate owner authorization.

## App layout and Security preview

1. [#268](https://github.com/dsbowersock/atmoshaper/issues/268) gives Settings a dedicated responsive route surface, with one desktop rail and full-width phone navigation. Preserve the existing section URLs, filter available categories by their names and descriptions, and retain the original in-app return destination across category changes. Apply the grouped rows to App layout using the existing preference handlers and storage.
2. [#269](https://github.com/dsbowersock/atmoshaper/issues/269) depends on #268. Apply the layout to Security's sign-in methods and two-factor status and forms. Preserve existing security checks, notice handling, confirmation dialogs, and action requests.
3. Run the existing Playwright browser seam with guest and synthetic signed-in sessions. Cover link entry, search and reset, route fallback, phone Back, return after browsing, preference persistence, and Security form and status presentation. Review both pages on desktop and phone in both themes, including visible keyboard focus and document overflow.
4. Start the preview on DAKS loopback port 3000. Confirm the Windows forwarding path when accessible. Provide both pages and the steps to try. The owner must explicitly approve the preview before Security is accepted or any remaining ticket starts. Apply requested corrections and repeat affected checks.

The owner explicitly approved App layout and Security at `f5012ba3`.
Chromium verified both pages at 1280 px and 393 px in light and dark themes,
including visible keyboard focus and no horizontal overflow. The synthetic
email sign-in reached the real Security page on DAKS port 3000. The Windows
tunnel was unverified from DAKS. Repository lint and typecheck passed.

## Work after visual approval

- [#270](https://github.com/dsbowersock/atmoshaper/issues/270) updates Overview, Profile, Credentials, and Activity. Exercise the Account shortcut, existing deep links, and representative signed-in interactions with their current permissions and feedback.
- [#271](https://github.com/dsbowersock/atmoshaper/issues/271) updates Therapist defaults, Data & sync, Tools, Membership & billing, and Orders & purchases. Preserve sync eligibility, local-first clinical storage, and existing access, commerce, and confirmation behavior.
- [#272](https://github.com/dsbowersock/atmoshaper/issues/272) reviews Booking rules in the selected Calendar practice. Use synthetic owner, staff, and therapist journeys and verify that booking policy, payment, and credit cancellation each keep explicit saves and independent feedback. Record the reviewed design and any follow-up.

All three tickets depend on #269. Bookkeeping and code integration must preserve any shared Settings-shell edits.

## Integration verification

Run repository lint, typecheck, unit tests, build, and affected Playwright journeys. Obtain independent Codex and CodeRabbit coverage with the base, head, covered paths, and any correction delta recorded as described in the review wiki. Use one ready-for-review pull request with closing references to #267 and #268–#272. Merge, deployment, and production or provider operations require separate authorization.

## Hosted review corrections

Review the grouped follow-up to `e9c15159` for phone history focus, category
search, the Google status row assertion, and access to Pause while a station
plays in Settings. Verify both Calendar shortcuts carry a selected available
practice and that Settings can return to the first-practice setup screen.
Exercise the rendered journeys with the disposable browser-QA database.

Track Google proof and billing portal return origins with the external callback
contracts. Track request-bound Booking rules confirmation with the existing
URL notice pattern and its independent saves.
