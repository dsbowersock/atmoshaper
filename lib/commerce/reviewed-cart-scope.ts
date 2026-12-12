type ReviewedCartSnapshot = {
  currency: string
  subtotalAmount: number
  items: readonly { productKey: string; unitAmount: number; currency: string }[]
}

/** Uses the same order-independent SKU and price snapshot before checkout and in the cart transaction. */
export function reviewedBackgroundCartScope(cart: ReviewedCartSnapshot): string {
  const prices = cart.items.map(({ productKey, unitAmount, currency }) => (
    [productKey, unitAmount, currency] as const
  ))
  prices.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
  return JSON.stringify(["cart", cart.currency, cart.subtotalAmount, prices])
}
