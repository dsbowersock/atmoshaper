# Public web beta plan

## First invitations

Keep normal registration and allow anyone to share the public site. Describe
AtmoShaper as a beta and point users to Support. Selected people use their own
verified account and receive complimentary premium Clock background access
with no scheduled expiry. A shared website link gives the recipient the normal
public experience. Use the existing [tester guide](../../beta-tester-guide.md)
and [invitation draft](../../beta-invitation-draft.md) as the starting point for
the background-focused invitation.

The existing [Admin temporary access](../../wiki/admin-user-operations.md#temporary-feature-access)
has a 365-day ceiling. Plan an account-level complimentary access source for
`premium_backgrounds` through the selected-background access decision. Cover
selection and supported customization, with no checkout, credit spend, paid
membership, or Admin role for the recipient. Preserve independently acquired
backgrounds and billing history. A December 16 decision includes future
premium Clock backgrounds automatically. The first implementation enables a
no-expiry grant for this feature only. Full Admin can explicitly revoke an
individual grant to correct a mistake. This leaves other access sources intact.

Reuse the audited Admin grant and revocation workflow. Store no-expiry grants
with a null expiry and constrain those rows to the approved feature. Keep the
existing dated-grant evidence and billing provenance. A complimentary grant
does not create purchase or ownership records. The offline receipt remains a
finite device lease renewable from the no-expiry account grant. Before
publication, verify the migration against synthetic data, the Admin workflow,
ordinary account access, and the rollback sequence with complimentary access
still accounted for.

Before invitations, verify the current public release and use ordinary test
accounts to check sign-up, complimentary selection and customization, the
normal access experience on a second account, and the Support path. Share a
clear compatibility note where device testing supports one. Only tell testers
their complimentary access is ready after the signed-in journey passes.

## Booking pilot

Show client booking and team tools with an accurate availability description
and a **Request access** action. Let a requester optionally describe how they
work, what they need, and what they would change. Start with a private email
draft to Support under a dedicated topic. Avoid collecting client details.
Approval is manual. Admit one or two people at a time after verifying the
workflows they will use, including booking-page publication and teammate
invitations where applicable. Keep electronic payment enablement a separate
decision. Use synthetic records for acceptance. Keep clinical workflows
local-first under the existing project boundaries.

The [Massage Lab rollout record](https://github.com/dsbowersock/atmoshaper/blob/9739f6b4/docs/superpowers/plans/2026-12-05-massage-lab-public-stripe-rollout.md)
documents one published practice with a confirmed live Stripe connection and
Pay at the appointment selected. It records sandbox acceptance for full
prepayment, deposit, and card to reserve. That scope covers Massage Lab's
deployment and the tested flows. A new practice's team setup, publication,
and payment settings require their own acceptance at the intended scope.

## Release notes

Publish numbered, dated entries on a public **What’s new** page. Show a
dismissible notice once per announced release per signed-in account and keep
the note available in history. History lists changes while all visitors use
the current public site. Keep a maintainer reference from each announced
release to the deployed Git commit so a report can be matched to the code
people used at the time. Routine deployments can keep their build identifiers
without producing a sign-in notice. Select the first public version after
identifying its deployed baseline.

## Feedback

Use the existing Support email workflow first. Provide a report category and
an unchecked option to include basic device information. Show the exact fields
in the draft before sending, such as browser, OS, and viewport size where
available. Use a safe page label and public release version where available.
Keep client data, clinical records, raw logs, and device identifiers out of
the fields collected automatically. Preserve the explicit purchase-support
path and its separate handling of order references.

The owner can use inbox labels to track new reports, replies, booking interest,
and items already reviewed. With separately authorized mailbox access, Codex
can help review reports and draft sanitized engineering issues. Keep raw
reports and attachments private, with no automatic GitHub publication. Revisit
a dedicated ticketing tool if the inbox makes follow-up hard to track. Share
Matrix invitations directly for optional conversation with testers. Keep the
support inbox available for reports and private account questions.
