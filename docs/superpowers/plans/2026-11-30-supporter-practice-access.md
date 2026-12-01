# Supporter practice access

[Issue #150](https://github.com/dsbowersock/atmoshaper/issues/150) adds online client scheduling and Owner invitation access to the existing Supporter membership. The entitlement resolver derives both from active membership evidence, including existing recognized Supporter subscriptions. Basic Clock, premium background access, permanent background ownership, solo workspace setup, manual Calendar tools and billing reconciliation keep their current contracts. Account and pricing copy describe the optional setup.

## Provisional role and entitlement rules

- Existing Therapist and Practice subscriptions qualify for online client scheduling. Historical Practice includes invitation access, and verified Admin retains non-clinical feature access subject to the same practice role checks. Supporter excludes the distinct historical full Calendar, team scheduling and external sync grants.
- The acting Owner needs the invitation feature to send or resend. Current Owners retain revocation, and a valid invitation still grants the selected practice role to the matching verified invitee regardless of that invitee’s membership. Invitation delivery has its own existing release controls.
- For new online bookings, the workspace’s qualifying owner is the creator while they still hold the Owner role, or the sole current Owner of a legacy or reassigned workspace. Ambiguous ownership pauses new online bookings. Staff authority continues to come from the role in the selected workspace. Exact booking retries and existing appointment operations remain available under their existing permissions.

## Combined booking handoff

Use `hasPracticeClientScheduling` at #141’s publish mutation, booking page reads and sequence endpoint. Keep draft preview and unpublish available to the qualified workspace role. Check the entitlement before serving cached public options. Recheck it on new booking, authenticated request and waitlist writes after existing replay checks and before the new write. Verify an active owner, lapsed owner, basic invitee, and paid member of a different workspace. Confirm that the preserved legacy booking addresses pass through the same rules.
