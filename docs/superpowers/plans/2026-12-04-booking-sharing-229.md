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
and published venue. The first-party route checks both selections against the
current practice catalog and retains them if sign-in is required.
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
