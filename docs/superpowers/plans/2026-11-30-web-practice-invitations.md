# Practice invitations and Calendar selection

This branch implements [issue #140](https://github.com/dsbowersock/atmoshaper/issues/140) on the independent-practice setup from [issue #139](https://github.com/dsbowersock/atmoshaper/issues/139). The parent [web practice specification](https://github.com/dsbowersock/atmoshaper/issues/138) owns release decisions.

## Implementation

1. Add a private invitation record scoped to a practice and normalized email address. The database accepts Therapist and Staff invitation roles only. A random link token is stored as a digest. An owner reads, revokes, or resends invitations through Calendar's Practice team screen. Resend keeps the saved address and role, replaces the token, and starts a new expiry. The invitation revision rejects forms rendered before another change.
2. Accept only through a signed-in submission. Read the user's current verified email from the database. Claim the invitation and create the one practice membership in a serializable transaction. Existing memberships retain their role and accepted links remain used after a later departure. Deliver mail after the invitation transaction commits so a rolled-back write cannot send a link.
3. Carry the selected practice through Calendar, its actions menu, Services, Booking settings, Availability, Requests, and Practice team. Scope route reads and mutations to current membership and existing role permissions. Calendar sync remains scoped to the person's account.
4. Exercise the production invitation actions and screens with fictional sessions, a synthetic transaction store and mail recorder, and local Chromium. Check links between Calendar and Requests, role changes across practices, and denial after membership removal. Test expiry, unverified and changed email, malformed recipient and role, and repeat acceptance at the invitation service boundary.

## Release configuration

- The provisional lifetime is seven days. `PRACTICE_INVITATION_LIFETIME_HOURS` may specify a whole number of hours from 1 to 720. Invalid settings use the provisional default.
- Email requires `PRACTICE_INVITATION_EMAIL_ENABLED=1`, an HTTPS auth origin, and configured SMTP. The gate defaults off. The existing transport caps outbound attempts. Pending links can be revoked while delivery is unavailable.
- The approved invite lifetime, final Therapist and Staff permissions, Supporter entitlement integration ([issue #150](https://github.com/dsbowersock/atmoshaper/issues/150)), migration execution, and hosted email activation remain release decisions. Keep the route private and keep invitation tokens out of shared logs and receipts. Validate delivery against a synthetic recipient before any separately authorized release.
