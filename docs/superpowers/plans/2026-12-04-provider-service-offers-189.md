# Provider-specific service offers

[#189](https://github.com/dsbowersock/atmoshaper/issues/189) lets a practice
publish variants with their own eligible providers, client duration, price,
and visibility. Staff can use several variants under one service and assign
that service to a reusable practice category.

## Implementation

1. Keep the existing service and variant IDs. Add an optional provider list
   to each variant. It inherits the service roster when empty and intersects
   the service roster when populated. Validate new provider selections against
   the practice membership. Preserve an existing restriction on an unavailable
   provider until staff deliberately clear it.
2. Apply the two lists when discovering public and staff offers, including
   practitioner pages, supported booking embeds, successive visits and
   concurrent packages. With team sequencing disabled, show add-ons that
   share an eligible provider with the lead and other selected items. With
   team sequencing enabled, each item may have its own eligible provider.
3. Show each price on the selected provider-specific visit. Its existing
   selection key carries the quoted names, prices and currencies for every
   item alongside the already reviewed assignments and client times. Final
   booking re-solves that selection and rejects stale terms before writing
   appointments. The service save invalidates public availability fallback
   within the editor transaction.
4. Keep each accepted item in the existing appointment snapshot. Manage
   booking shows the accepted price and client time after a catalog edit.
   Staff Calendar continues to read the saved reservation.

## Verification

- Public availability checks provider restrictions at the service and variant
  level, both team sequencing modes, stale add-on pricing, and existing
  successive and concurrent provider rules.
- Public booking mutation rejects a stale ordinary offer price and accepts
  the fresh quote through the same entry point.
- Desktop and mobile booking use the staff Services editor and publication
  action, public practice and practitioner pages, the buyer's management
  link, and staff Calendar in a disposable loopback fixture.
- Fresh and populated PostgreSQL migration checks cover the original variant
  identity and appointment, booking group, and prepayment rows.

## Local evidence

The initial baseline is `3888c74544b1fabdbb2486f229693824f3012dad`. The
provider-specific planner test reproduced an incompatible assignment before the
change. The fresh and populated migration checks passed. Existing variant
provider lists initialize empty and all pre-existing synthetic booking,
payment, and service terms matched the baseline.
