# Booking embeds and QR links (#229)

[Issue #229](https://github.com/dsbowersock/atmoshaper/issues/229) extends the
practice-owned public booking entry points in spec #178. Implementation started
at integrated revision `8e0283eb80c2e367006e8327c54df3e15929912f`.

## Calendar sharing and client entry

In Calendar, open **Booking settings → Public page**. Published practices with
active client scheduling can copy the active practice link or open **Website
embed and QR code**. Owners and staff can share publicly listed practitioner
pages. A practitioner can share their own listed page. A branded practice
shares its active alias. The existing legal-name address is still listed.

Paste the generated HTML in a website's HTML embed block. The iframe shows
current public service variants, published venues, a short list of eligible
upcoming times, and booking and cancellation rules. It uses the live booking
allocator with guest rules. Account-required and card or prepayment policies
direct clients to sign in for times. **Continue to booking** opens the matching
practice or practitioner booking page in a new tab with the selected service
and published venue. When the practice requires a provider choice, the embed
shows eligible providers and carries the selection into the booking page.
Hidden staff names use numbered generic labels in the embed. The first-party
route validates shared selections against the current practice catalog and
retains them if sign-in is required. A service whose eligible providers all
require accounts opens the sign-in prompt with the selected service and venue.
Clients choose and confirm their appointment on that page. The snippet includes
a plain booking link for websites that cannot render an iframe.

**Show QR code** creates a downloadable PNG locally with the installed QR code
library. Its destination is the canonical public booking URL from that browser
origin, including a branded alias when configured.

## Request boundaries

The standalone iframe document resolves publication, workspace scheduling access,
practitioner roster and staff visibility on each load. Its anonymous availability
requests use the existing public operational rate limit. The document bypasses
the account shell and accepts only catalog and venue selections for the same
practice. A document-specific Content Security Policy permits embedding and
GET form navigation. It keeps scripts, external assets and access to first-party
frame state disabled. The full booking site owns identity, contact collection,
appointments and payments. The appointment pilot, private drafts and booking
management routes have no embed implementation.

## Verification

Covered seams are Calendar share output, the website iframe and canonical
public booking route, and the current publication and roster transitions.
The browser fixture uses a disposable local PostgreSQL database and a separate
loopback site. It runs with one Chromium worker across the desktop and mobile
projects. Local QR acceptance uses pinned jsQR 1.4.0 supplied only to the browser
test process, which scans the PNG pixels and opens the decoded URL. Ordinary CI
checks the rendered QR and direct-link destination with no decoder dependency.

Desktop Chromium passed on `51e57fb0`. Mobile Chromium passed on `71a23a70`
after its account-required assertion was scoped to the visible booking
landmark. The application source is identical across those revisions. Both
reconcile integrated `bbff6d34`. Each device scanned the practice and
practitioner PNGs, reviewed current booking rules and reached a 5 p.m. slot
after carrying a nondefault venue through the embed. Unpublished and
cross-practice venues fell back to the default. When the practitioner required
a client account, the embed showed the sign-in requirement and the booking
page preserved both selections in its sign-in link. Fresh requests picked up
service, policy, roster, availability, and publication changes.

The final check passed 76 focused Node tests, both browser lane checks covering
48 specs and 96 device assignments, TypeScript, and scoped ESLint. Worktree
Prisma generation and the local fixture replay with the appointment-series
and class-waitlist upgrades passed against disposable PostgreSQL.

## Independent provider parity correction

The independent integration review found that a practice requiring provider
selection could show an empty embed for the first provider while a second had
an opening. Revision `79c96f62` passed the desktop and mobile Chromium tests
with both QR images decoded. Each device exercised a blocked first provider,
selected the second provider, and reached that provider’s 5 p.m. slot from the
embed with the service and venue intact. Both devices also verified rejected
foreign provider selection, hidden staff labels, and canonical sign-in for a
service whose only eligible provider required an account. The focused checks
passed 110 tests, both browser lane assertions, TypeScript, and scoped ESLint.

## Combined successive-booking verification

Reconciled the #200 integration receipt at `9d60d84a`. Desktop Chromium passed
booking sharing and successive booking at `7fd8e821`. Mobile Chromium passed
successive booking at that revision and booking sharing at `4c722dd5`. The
mobile sharing test now scopes its unpublished-page assertion to the booking
landmark because the page briefly contains a hidden duplicate notice. The
application source is identical across both revisions. Both devices decoded
the two booking QR images and checked the provider and venue handoffs.

The combined source passed 116 focused Node tests, both browser lane checks
for 49 specs and 98 device assignments, TypeScript, scoped ESLint, Prisma
generation and validation, and the successive-visit upgrade of the disposable
booking-sharing database.
