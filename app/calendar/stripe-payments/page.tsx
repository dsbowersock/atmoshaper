import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { prisma } from "@/lib/prisma"
import { canStartAppointmentPilotPayment, canStartPublicStripeAppointmentPayment } from "@/lib/practice-payments/pilot-access"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { confirmPracticeStripeSeller, enrollPracticeStripeMerchant } from "@/app/calendar/actions/stripe-appointment"
import { manageReceptionPaymentSettings } from "@/app/calendar/actions/reception-payments"
import { isCurrentStripeSellerConfirmation } from "@/lib/practice-payments/appointment-stripe-service"
import { appointmentStripeEnrollmentConfig, stripeSellerIdentityKey, verifyStripeMerchant } from "@/lib/practice-payments/stripe-appointment-provider"

export default async function PracticeStripePayments({ searchParams }: {
  searchParams: Promise<{ practice?: string; status?: string }>
}) {
  const config = appointmentStripeEnrollmentConfig()
  if (!config) notFound()
  const { practice, status } = await searchParams
  if (!practice || typeof practice !== "string" || practice.length > 120) notFound()
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) redirect("/login")
  const pilotSetup = canStartAppointmentPilotPayment("owner", userId, practice)
  if (!pilotSetup && !canStartPublicStripeAppointmentPayment(userId, practice)) notFound()
  const owned = await prisma.practice.findFirst({
    where: { id: practice, memberships: { some: { userId, role: "OWNER" } } },
    select: { name: true, stripeMerchant: true },
  }).catch(() => null)
  if (!owned) notFound()
  const connection = owned.stripeMerchant
  const verification = connection?.accountId
    ? await verifyStripeMerchant(config.stripe, connection, config.livemode).catch(() => ({ state: "UNAVAILABLE" as const }))
    : { state: "SETUP_REQUIRED" as const }
  const { state } = verification
  const seller = verification.state === "READY" ? verification.seller : null
  const sellerKey = connection?.accountId && seller ? stripeSellerIdentityKey(connection.accountId, seller) : null
  const sellerConfirmed = Boolean(connection && sellerKey && await isCurrentStripeSellerConfirmation(prisma, connection, sellerKey))
  const exchangeClaimed = Boolean(connection?.oauthClaimedAt && !connection.accountId)
  const canContinue = pilotSetup && (!connection || connection.livemode === config.livemode) && state === "SETUP_REQUIRED"
  const hosted = canContinue && config.hostedEnrollmentEnabled && (!connection || connection.kind === "HOSTED_V2")
  const existing = canContinue && !exchangeClaimed && !connection?.accountId && config.oauthClientId
    && (!connection || connection.kind === "EXISTING_STANDARD")

  return (
    <AppSurface title={config.setupOnly ? "Stripe setup" : "Stripe appointment payments"} description={owned.name}>
      <div className="space-y-4">
        <Link className="underline" href={"/calendar?practice=" + encodeURIComponent(practice)}>Back to practice Calendar</Link>
        {status === "unavailable" && <p role="status">Stripe setup could not be completed. Review your connection and try again.</p>}
        {status === "settings-unavailable" && <p role="status">Stripe collection could not be changed.</p>}
        {status === "declined" && <p role="status">Stripe authorization was declined. You can choose a setup method.</p>}
        {exchangeClaimed && <p role="status">The Stripe connection requires reconciliation before setup can continue.</p>}
        {config.setupOnly && <p role="status">{sellerConfirmed ? "Stripe account setup is complete. " : ""}Online appointment payments are off.</p>}
        {!config.setupOnly && sellerConfirmed && connection?.collectionEnabled && <p role="status">This practice can accept online appointment payments.</p>}
        {!config.setupOnly && connection?.accountId && <form action={manageReceptionPaymentSettings} className="space-y-3">
          {!connection.collectionEnabled && <p role="status">Stripe collection is disabled for this business.</p>}
          {connection.collectionEnabled && <p>Disabling collection stops new Checkout requests. Stripe can still confirm payments from sessions already opened.</p>}
          <input type="hidden" name="practiceId" value={practice} />
          <Button type="submit" variant="outline" name="operation" value={connection.collectionEnabled ? "disable" : "enable"}>
            {connection.collectionEnabled ? "Disable Stripe collection" : "Enable Stripe collection"}
          </Button>
        </form>}
        {seller && sellerKey && <div className="space-y-3">
          <p>{config.setupOnly ? "Stripe business: " : "Customers will pay "}{seller.sellerName}. Stripe’s statement descriptor is {seller.statementDescriptor}.</p>
          {!sellerConfirmed && (!config.setupOnly || connection?.kind === "HOSTED_V2") && <form action={confirmPracticeStripeSeller} className="space-y-3">
            <p>{config.setupOnly ? `Confirm these Stripe business details for ${owned.name}.` : `Confirm this Stripe business collects appointment payments for ${owned.name}.`}</p>
            <input type="hidden" name="practiceId" value={practice} />
            <input type="hidden" name="sellerIdentityKey" value={sellerKey} />
            <Button type="submit">Confirm Stripe seller</Button>
          </form>}
        </div>}
        {state === "INCOMPATIBLE" && <p role="status">This Stripe connection cannot accept appointment payments.</p>}
        {state === "UNAVAILABLE" && <p role="status">Stripe could not verify the connection. Reload to check again.</p>}
        {state === "SETUP_REQUIRED" && connection?.accountId && <p role="status">Finish setup in Stripe and return here to check payment readiness.</p>}
        {!exchangeClaimed && !connection?.accountId && (hosted || existing) && <p>Choose how to connect your practice&apos;s Stripe account.</p>}
        {!connection?.accountId && canContinue && !config.hostedEnrollmentEnabled && !config.oauthClientId
          && <p role="status">Enable Stripe setup for this practice before connecting an account.</p>}
        {hosted && <form action={enrollPracticeStripeMerchant}>
          <input type="hidden" name="practiceId" value={practice} />
          <input type="hidden" name="choice" value="hosted" />
          <Button type="submit">{connection ? "Continue Stripe setup" : "Set up with Stripe"}</Button>
        </form>}
        {existing && <form action={enrollPracticeStripeMerchant}>
          <input type="hidden" name="practiceId" value={practice} />
          <input type="hidden" name="choice" value="existing" />
          <Button variant="outline" type="submit">Connect an existing Stripe account</Button>
        </form>}
      </div>
    </AppSurface>
  )
}
