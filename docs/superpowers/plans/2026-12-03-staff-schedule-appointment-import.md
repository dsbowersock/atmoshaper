# Staff schedule and upcoming appointment import

[Issue #227](https://github.com/dsbowersock/atmoshaper/issues/227) extends Calendar's **Import practice records** flow. Staff use the current workspace and review valid rows before writing them. The two CSV templates cover dated working shifts and upcoming appointments. Import clients and service variants first, then activate the relevant service variants and assign resources in Calendar Services.

## Calendar records

- A dated shift uses the provider's practice account email, calendar date and local hours. The ready shifts for a provider and date become one availability override. Existing overrides are preserved. Overlapping rows and hours that would leave a saved booking outside the shift appear as conflicts. Owners can see the imported shifts in Calendar Availability under **History**.
- Each appointment identifies one saved client by email or by name and phone, an eligible provider by account email and one active service variant by the service and variant names. Each timestamp includes a UTC offset or `Z`. The appointment stores the supplied client-facing times. The Calendar event and required resources use the reservation times. Omitted reservation boundaries use the corresponding appointment times. The import retains the current service and ownership snapshots on creation.
- Preview checks the full reservation for provider and resource conflicts and checks the client appointment for overlapping bookings in the workspace. Apply reacquires Calendar scheduling and authorization locks. It rejects a stale write set atomically. An exact active appointment or dated shift already saved is shown as a duplicate on a new preview. Retrying an apply uses its original committed receipt.

## Notices and verification

The default import creates no notices. The opt-in adds a message to **My bookings** for an already linked account. For an unlinked contact with an email address, it queues a generic email that contains no appointment or practice details. Contacts without either destination remain visible in the receipt counts. The notice stores a recipient digest and verifies that the saved contact still matches before attempting delivery. A delivery claim prevents duplicate dispatch after a lost or ambiguous SMTP response.

Migration `20261203231000_calendar_import_notice` adds the queue table. The provider call requires separate approval for enabling `PRACTICE_IMPORT_EMAIL_ENABLED` and existing SMTP configuration. The on-commit dispatch is bounded and leaves unattempted notices in the queue. A retry of the same apply can check pending notices after a lost response. No hosted migration, SMTP activation, or live notice is part of local verification.

Run the staff import browser spec against a disposable database on desktop and mobile Chromium. The synthetic cases verify preview, conflict handling, Calendar visibility, time preservation, default notice suppression, explicit notice selection, lost-response replay, and concurrent claims against the controlled email adapter.
