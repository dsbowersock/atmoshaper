# Outlook Calendar connection for #231

[Spec #178](https://github.com/dsbowersock/atmoshaper/issues/178) requires providers to block availability with private busy time and export generic appointments. [Ticket #231](https://github.com/dsbowersock/atmoshaper/issues/231) requires those operations through an approved Outlook test connection.

## Implementation

- Use the existing provider entitlement and owner-scoped Calendar connection. Add Outlook to the provider enum and preserve existing Google connections. Start delegated authorization only when a dedicated Outlook client, callback URL, encryption key, and explicit activation setting are present.
- Bind Microsoft authorization to the initiating signed-in account with short-lived encrypted state and PKCE. Request delegated Graph `User.Read` for mailbox identity and `Calendars.ReadWrite` for the chosen calendar. Use `offline_access` to renew credentials. Store credentials and provider-only calendar names encrypted.
- Let the provider select up to eight busy calendars and separately choose a writable, non-default Outlook calendar prepared for AtmoShaper. Keep that target pinned to the connection. Use an explicit Sync Outlook action to refresh a rolling 30-day past and 180-day future busy snapshot and reconcile up to 15 appointment exports. Repeat sync to continue a larger batch.
- Limit the Graph calendar view to identifiers, UTC intervals, show-as status, and cancellation state. Keep only blocking intervals, use complete snapshots, and retain the previous snapshot when a Graph read fails. Use the same provider locks and conflict rule as local scheduling.
- Export the occupied time of confirmed appointments with the fixed subject AtmoShaper appointment. Keep a durable link with an opaque transaction ID across uncertain responses. Update and retire exports by the chosen calendar and its saved link. Keep imported calendars separate from the export calendar to avoid importing AtmoShaper appointments as external conflicts.
- Continue reconciling existing export links when appointments move beyond the initial export window. Commit a dispatch receipt before a Graph create. A cancelled reservation with no dispatch or a definitively rejected first request can be cleared locally. A cancelled appointment with an uncertain request keeps its mapping until the exact provider event can be identified and removed.
- Disconnect clears local refresh and access tokens and deletes imported busy time. Existing exports stay in Outlook. Keep the export mapping so reconnecting the same mailbox can reconcile a prior incomplete or changed export on its original target.

[Microsoft calendar view](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0) · [Microsoft event creation and transaction ID](https://learn.microsoft.com/en-us/graph/api/user-post-events?view=graph-rest-1.0) · [Microsoft authorization code and PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)

## Local verification

1. Run the focused Outlook adapter and existing Google, Calendar conflict and payment regression tests. Exercise the opt-in gate, encrypted state, private Graph projection, scoped pagination and generic create, update and delete payloads.
2. Replay the additive migration in an empty disposable PostgreSQL database and apply it to a separate disposable database seeded with existing Google connection and busy rows. Compare the seeded Google state before and after the upgrade.
3. Run the existing signed-in Calendar and public booking paths on desktop and mobile Chromium. The Outlook fixture intercepts Microsoft OAuth and Graph requests inside the disposable QA server. It simulates credential renewal and a successful write with a lost response. Verify blocking, a real booking at the next available time, export recovery on the selected calendar, and an unrelated connection surviving a tampered disconnect.
4. Recheck Prisma generation and schema validation, changed-file lint, TypeScript, and the provider-disabled build or its shared exact integration check.
5. Against a disposable PostgreSQL database, exercise cancellation before dispatch, cancellation after a rejected first create, rescheduling beyond the initial export window, and cancellation after an ambiguous create followed by a rejected retry. Verify that the ambiguous mapping is kept for exact-calendar recovery and deletion.

### Export queue correction

Fifteen old, unresolved retirements could fill each export batch indefinitely. The correction moves a retirement to the back of the queue when lookup finds no exact event. It preserves the connection, calendar, and mapping that determine the transaction ID. During the first dispatch window, a concurrent sync leaves the receipt intact even when its lookup finds the event.

The PostgreSQL regression verified that a confirmed sixteenth appointment exports on the next sync, a later recovery deletes the exact retired event, and another connection and its mapping remain intact. All 70 focused Outlook and Google checks passed with synthetic provider behavior after applying 117 migrations to a clean disposable PostgreSQL database. TypeScript and targeted ESLint passed.

### Missing export calendar

After a complete catalog refresh or reconnect, the same account can select a new writable, non-default export calendar if its pinned calendar is missing. Settings verify the missing target and the replacement against the current catalog under the connection lock. Confirmed and ambiguous receipts stay on their original calendar. The replacement can export new appointments and those whose earlier create was never accepted. Calendars with retained export receipts stay outside the busy selection so exported appointments do not block their own schedule.

## External acceptance

An approved Entra application registration, authorized synthetic Outlook mailbox, and isolated writable non-default calendar are required. After separate authorization, set `OUTLOOK_CALENDAR_ENABLED`, `OUTLOOK_CALENDAR_CLIENT_ID`, `OUTLOOK_CALENDAR_CLIENT_SECRET`, `OUTLOOK_CALENDAR_REDIRECT_URI`, and `CALENDAR_SYNC_ENCRYPTION_KEY` in the isolated environment. Verify actual consent, selected-calendar view pagination, creation and subsequent updates or cancellation on the intended target, and disconnect. Leave #231 open until this provider-connected journey has been verified.
