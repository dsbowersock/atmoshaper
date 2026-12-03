import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getLegalDocumentByKey, legalDocumentAcceptanceId } from "@/lib/legal-documents"
import { BACKGROUND_SUBSCRIPTION_LEVEL, FEATURE_KEYS } from "@/lib/membership"
import { backgroundSubscriptionConfig } from "@/lib/background-subscription/config"
import { isTerminalBackgroundSubscription } from "@/lib/background-subscription/stripe"
import type { AccountMembershipSurfaceData } from "@/lib/account-surface-data"

const billingTerms = getLegalDocumentByKey("membership-billing-refunds")
const notices: Record<string, string> = {
  covered: "Your account already includes premium background access.",
  manage: "A background subscription Checkout or billing record already exists. Check billing or reload after a recent payment.",
  pending: "We are waiting for payment confirmation. Reload this page to check your access.",
  cancelled: "You left Checkout before completing the subscription.",
  returned: "You returned from background billing. Recent changes may take a moment to appear.",
  invalid: "Please start background billing from this page.",
  "verify-account": "Sign in and verify your email before subscribing.",
  "portal-unavailable": "Background billing is temporarily unavailable.",
  "checkout-unavailable": "Background subscription Checkout is temporarily unavailable.",
  "terms-required": "Accept the billing and refund terms to subscribe.",
}

/** Shows overlapping coverage and directs existing subscribers to their own billing account. */
export function BackgroundSubscriptionPanel({ summary, verified, notice }: {
  summary: AccountMembershipSurfaceData["membershipSummary"]
  verified: boolean
  notice?: string
}) {
  const config = backgroundSubscriptionConfig()
  const subscriptions = summary.subscriptions.filter(({ membershipLevel }) => membershipLevel === BACKGROUND_SUBSCRIPTION_LEVEL)
  const current = subscriptions.find(({ status }) => !isTerminalBackgroundSubscription(status))
  const premium = summary.entitlements.featureAccess?.find(({ featureKey }) => featureKey === FEATURE_KEYS.premiumBackgrounds)
  const includedElsewhere = premium?.sources.some(({ source }) => source !== "background_subscription")
  const hasBackgroundCoverage = premium?.sources.some(({ source }) => source === "background_subscription")
  const showManage = Boolean(config.portal && (subscriptions.length || notice === "manage" || notice === "pending"))
  const canStartCheckout = config.checkout && !includedElsewhere && !current
    && notice !== "pending" && notice !== "manage"
  const message = notice && Object.hasOwn(notices, notice) ? notices[notice] : null
  if (!config.checkout && !subscriptions.length && !showManage && !message) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Premium background subscription</CardTitle>
        <CardDescription>Use the premium library, including eligible new releases, while subscribed. Permanent background purchases stay with your account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {message && !(notice === "pending" && hasBackgroundCoverage) ? <p role="status">{message}</p> : null}
        {includedElsewhere && notice !== "covered" ? <p>Your account already includes premium background access.</p> : null}
        {hasBackgroundCoverage ? (
          <p>{current?.cancelAtPeriodEnd ? "Your subscription is scheduled to end" : "Your background subscription is active"}
            {current?.currentPeriodEnd ? <> through <time dateTime={current.currentPeriodEnd.toISOString()}>{current.currentPeriodEnd.toISOString().slice(0, 10)} UTC</time></> : null}.
          </p>
        ) : current ? <p>Your background subscription needs attention. Open billing to check its payment status.</p> : null}
        {showManage ? (
          <form action="/api/billing/background-subscription/portal" method="post">
            <Button type="submit" variant="outline">Manage background billing</Button>
          </form>
        ) : null}
        {canStartCheckout && verified ? (
          <form action="/api/billing/background-subscription/checkout" method="post" className="space-y-3">
            <input type="hidden" name="acceptedLegalDocuments" value={legalDocumentAcceptanceId(billingTerms)} />
            <label className="flex items-start gap-2">
              <input type="checkbox" name="billingTermsAccepted" value="true" className="mt-1" required />
              <span>I accept the <Link className="underline" href={billingTerms.route}>billing and refund terms</Link>.</span>
            </label>
            <Button type="submit">Review subscription price</Button>
          </form>
        ) : null}
        {canStartCheckout && !verified ? <p>Verify your email to subscribe.</p> : null}
      </CardContent>
    </Card>
  )
}
