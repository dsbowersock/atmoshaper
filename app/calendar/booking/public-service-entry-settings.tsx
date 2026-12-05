import type { ServicePublicEntryAction } from "@prisma/client"
import { savePublicServiceEntryAction } from "@/app/calendar/actions/booking-publication"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type Service = { id: string; name: string; publicEntryAction: ServicePublicEntryAction | null; publicCallPhone: string | null }

export function PublicServiceEntrySettings({ practiceId, manualApproval, services }: {
  practiceId: string; manualApproval: boolean; services: Service[]
}) {
  return (
    <AppSurface title="Public service actions"
      description="Choose what clients see on your published booking page. Request requires manual approval. Call shares the supplied number.">
      {services.map((service) => (
        <form key={`${service.id}:${service.publicEntryAction}:${service.publicCallPhone}`} action={savePublicServiceEntryAction}
          aria-label={`Public action for ${service.name}`} className="grid gap-3 rounded-md border border-border/70 p-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="serviceId" value={service.id} />
          <h3 className="break-words text-sm font-medium">{service.name}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-2 text-sm">
              Public action
              <select name="publicEntryAction" defaultValue={service.publicEntryAction ?? "DEFAULT"}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="DEFAULT">Use ordinary booking</option>
                <option value="BOOK">Book</option>
                <option value="REQUEST" disabled={!manualApproval}>Request</option>
                <option value="CALL">Call</option>
              </select>
            </label>
            <label className="grid gap-2 text-sm">
              Public phone number for Call
              <Input name="publicCallPhone" type="tel" maxLength={32} placeholder="+1 202 555 0100"
                defaultValue={service.publicCallPhone ?? ""} />
            </label>
          </div>
          <Button type="submit" variant="outline" className="w-fit">Save public action</Button>
        </form>
      ))}
    </AppSurface>
  )
}
