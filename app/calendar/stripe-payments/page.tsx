import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { enrollPracticeStripeMerchant } from "@/app/calendar/actions/stripe-appointment"
import { appointmentStripeCreationConfig, verifyStripeMerchant } from "@/lib/practice-payments/stripe-appointment-provider"

export default async function PracticeStripePayments({ searchParams }: {
  searchParams: Promise<{ practice?: string; status?: string }>
}) {
  const config = appointmentStripeCreationConfig()
  if (!config) notFound()
  const { practice, status } = await searchParams
  if (!practice || typeof practice !== "string" || practice.length > 120) notFound()
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) redirect("/login")
  const owned = await prisma.practice.findFirst({
    where: { id: practice, memberships: { some: { userId, role: "OWNER" } } },
    select: { name: true, stripeMerchant: true },
  }).catch(() => null)
  if (!owned) notFound()
  const connection = owned.stripeMerchant
  const state = connection?.accountId
    ? await verifyStripeMerchant(config.stripe, connection, config.livemode).catch(() => "UNAVAILABLE" as const)
    : "SETUP_REQUIRED"
  const canContinue = (!connection || connection.livemode === config.livemode) && state === "SETUP_REQUIRED"
  const hosted = canContinue && (!connection || connection.kind === "HOSTED_V2")
  const existing = canContinue && !connection?.accountId && config.oauthClientId
    && (!connection || connection.kind === "EXISTING_STANDARD")

  return (
    <AppSurface title="Stripe appointment payments" description={owned.name}>
      <div className="space-y-4">
        <Link className="underline" href={"/calendar?practice=" + encodeURIComponent(practice)}>Back to practice Calendar</Link>
        {status === "unavailable" && <p role="status">Stripe setup could not be completed. Review your connection and try again.</p>}
        {state === "READY" && <p role="status">Stripe verified this practice can accept online appointment payments.</p>}
        {state === "INCOMPATIBLE" && <p role="status">This Stripe connection cannot accept appointment payments.</p>}
        {state === "UNAVAILABLE" && <p role="status">Stripe could not verify the connection. Reload to check again.</p>}
        {state === "SETUP_REQUIRED" && connection?.accountId && <p role="status">Finish setup in Stripe and return here to check payment readiness.</p>}
        {state === "SETUP_REQUIRED" && !connection?.accountId && <p>Choose how to connect your practice&apos;s Stripe account.</p>}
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
