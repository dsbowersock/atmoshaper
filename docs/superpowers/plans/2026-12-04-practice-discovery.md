# First-party practice discovery

Issue #235 extends the existing practice publication and booking workflows.

1. Add an owner-controlled, default-off discovery setting under Calendar → Booking → Public page. Use the existing owner and practice locks. Publish only an eligible public catalog and clear the opt-in when returning to draft.
2. Offer anonymous search by practice, approved public location label, and primary service or offer name. Apply current publication, roster, variant eligibility, and scheduling access before projecting public fields. Use canonical practice and selected-service URLs. The booking page continues to decide current availability, client eligibility, payment terms, and approval.
3. Allowlist the first-party query labels `discovery`, `social`, and `owned-action`. Preserve the selected offer and recognized source through sign-in. Bind the label to the practice, persist it on the original booking group, and keep it fixed when the booking is replayed. Direct and older records keep a null channel. Group tagged entries in Booking reports while retaining operational source precedence. Partner certification or provider publication requires separate eligibility and approval.
4. Check the new migration on disposable PostgreSQL. Verify opt-in, unauthorized access, hidden services, branded links, sign-in return, the client receipt and practice Calendar, and withdrawal on desktop and mobile Chromium. Use focused action tests for replay and forged or foreign-practice metadata.
