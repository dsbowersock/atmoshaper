type ReviewedCartSnapshot = {
  currency: string
  subtotalAmount: number
  items: readonly { productKey: string; unitAmount: number; currency: string }[]
}

/** Uses the same order-independent SKU and price snapshot before checkout and in the cart transaction. */
export function reviewedBackgroundCartScope(cart: ReviewedCartSnapshot, reservationId?: string): string {
  const prices = cart.items.map(({ productKey, unitAmount, currency }) => (
    [productKey, unitAmount, currency] as const
  ))
  prices.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
  const scope = ["cart", cart.currency, cart.subtotalAmount, prices]
  // A reservation review uses its immutable line items and its exact identity.
  return JSON.stringify(reservationId === undefined ? scope : [...scope, reservationId])
}
