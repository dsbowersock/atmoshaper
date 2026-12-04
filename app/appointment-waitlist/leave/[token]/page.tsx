import { Button } from "@/components/ui/button"
import { leaveWaitlistFromMessageAction } from "../../actions"

export const metadata = {
  title: "Leave appointment waitlist",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
}

export default async function LeaveWaitlistPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return (
    <section className="mx-auto grid max-w-lg gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold">Leave appointment waitlist</h1>
      {token === "complete" ? (
        <p>If the entry was active, it is now closed and will stop receiving notices.</p>
      ) : (
        <form action={leaveWaitlistFromMessageAction} className="grid justify-items-start gap-4">
          <input type="hidden" name="token" value={token} />
          <p>Leaving stops email and text notices for the waitlist entry linked to this message.</p>
          <Button type="submit" variant="outline">Leave waitlist</Button>
        </form>
      )}
    </section>
  )
}
