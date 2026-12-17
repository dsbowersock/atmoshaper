# Calendar Booking rules design review

[Issue #272](https://github.com/dsbowersock/atmoshaper/issues/272) · [Web Settings plan](../superpowers/plans/2026-12-16-web-settings.md#work-after-visual-approval)

Open Booking settings from the selected practice’s Calendar. The Booking rules
tab names that practice and shows the signed-in person’s role. It applies the
approved Settings typography, section dividers, and responsive controls within
the Calendar tab layout.

| Role | Booking rules shown |
| --- | --- |
| Owner | Practice booking policy, booking payment, and credit cancellation. The owner also has the waitlist opening release mode. |
| Staff | Practice booking policy with the staff-permitted fields. The waitlist opening release mode and owner-only payment and credit edits are hidden. |
| Therapist | Directions to Providers for practitioner settings and Capacity for workload. Providers enables editing only the therapist’s own policy. Existing routed-practitioner payment acceptance applies where eligible. |

Each policy has its own named form and Save button. Practice policy and credit
cancellation return to their form’s confirmation. Booking payment retains its
inline result. The browser journey uses a second copy of Booking rules to check
that drafts have no effect and that each save persists only its own change.

The desktop and phone Chromium review covered all three roles in light and
dark themes at 1280 × 900 and 412 × 839. The role journey checked for horizontal
overflow and confirmed that the practice and credit save messages return within
the viewport. The booking credits journey also exercised the cancellation form
before booking with synthetic credits.

The role samples use a synthetic team without practitioner payment routing.
A follow-up for the routed practitioner acceptance screen would use a
synthetic collecting business.

## December 17 Calendar settings layout

The owner approved the grouped Booking rules preview and extended that visual
direction to the other Calendar Booking settings tabs. Public page, Practice
details, Providers, Capacity, and Service roles now use the same framed sections
and responsive controls. Public roster, publication, discovery, URL, location,
practitioner identity, provider rules, and capacity retain their existing actions
and access checks. Capacity and Service roles have direct review links through
the existing tab query parameter.

The signed-in synthetic owner preview rendered each of the six tabs in light
and dark themes at 1280 × 900 and 393 × 852, with no horizontal overflow. The
sample practice displays example services and a fixed location.

## Review corrections

The practice-policy form shows an inline result from its own action after the
write completes. Opening a URL with a saved status cannot show that result.
Credit cancellation and payment keep their existing confirmation paths.

Exit Settings keeps an explicit Calendar practice even when the sidebar list
is unavailable, and preserves both Calendar practice setup destinations.
Calendar continues to authorize practice access. Settings can open the
breathing guide by shortcut and pause either a station or a committed mix.
