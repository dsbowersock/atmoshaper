import { SUPPORTER_AMOUNT_CHOICES } from "@/lib/membership"
import { sponsorshipTerms } from "@/lib/supporter-sponsorship/terms"

export const sponsorshipAmount = (cents: number, interval: string) =>
  `${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)} per ${interval}`

/** Displays only configured amounts the server can freeze for a business sponsorship. */
export function SponsorshipTermsOptions({ optional = false }: { optional?: boolean }) {
  const choices = SUPPORTER_AMOUNT_CHOICES.flatMap(({ id }) =>
    (["month", "year"] as const).flatMap((interval) => {
      const terms = sponsorshipTerms(id, interval)
      return terms ? [terms] : []
    }),
  )
  if (!choices.length) return null
  return (
    <label className="block space-y-1">
      <span>Supporter sponsorship</span>
      <select name="sponsorshipTerms" defaultValue="" required={!optional} className="block w-full rounded-md border bg-background p-2">
        <option value="" disabled={!optional}>{optional ? "No sponsorship" : "Choose a recurring amount"}</option>
        {choices.map((choice) => (
          <option key={`${choice.amountChoiceId}/${choice.interval}`} value={`${choice.amountChoiceId}/${choice.interval}`}>
            {sponsorshipAmount(choice.amountCents, choice.interval)} plus applicable tax
          </option>
        ))}
      </select>
    </label>
  )
}
