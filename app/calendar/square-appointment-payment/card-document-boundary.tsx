"use client"

import { usePathname, useSearchParams } from "next/navigation"
import { useLayoutEffect } from "react"

/** A document CSP persists across soft navigation, so leave it through a document load. */
export function SquareCardDocumentBoundary() {
  const pathname = usePathname()
  const params = useSearchParams()
  useLayoutEffect(() => {
    if (!document.documentElement.hasAttribute("data-square-card-document")) return
    if (pathname !== "/calendar/square-appointment-payment" || params.get("card") !== "1" || params.has("practice")) {
      window.location.reload()
    }
  }, [pathname, params])
  return null
}
