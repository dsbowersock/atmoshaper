import type { Prisma } from "@prisma/client"
import { createServiceAction, updateServiceAction } from "@/app/calendar/actions"
import { ColorPickerFormInput } from "@/components/chimer-controls"
import { appInsetClassName, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ServiceCategoryPicker, type ServiceCategoryChoice } from "./service-category-picker"
import { ServiceResourcePools } from "./service-resource-pools"
import { ServiceRoomMoveFields } from "./service-room-move-fields"
import { ServiceResourcePicker } from "./service-resource-picker"
import { ServiceEditorForm, ServiceVariantFields } from "./service-variant-fields"

type ServiceFormService = Prisma.ServiceTypeGetPayload<{
  include: {
    roomMove: true
    variants: {
      include: {
        resourceRequirements: { select: { resourceId: true } }
        resourcePoolRequirements: { select: { poolId: true } }
      }
    }
  }
}>

type ServiceFormProvider = {
  userId: string
  user: {
    name: string | null
    email: string | null
  }
}

function refLabels(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) return ""
  return value
    .map((item) => {
      if (item && typeof item === "object" && !Array.isArray(item) && "label" in item && typeof item.label === "string") {
        return item.label
      }
      return ""
    })
    .filter(Boolean)
    .join(", ")
}

function promptText(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) return ""
  return value.filter((item): item is string => typeof item === "string").join("\n")
}

export function ServiceForm({
  practiceId,
  providers = [],
  resources = [],
  pools = [],
  service = null,
  categories = [],
}: {
  practiceId: string
  providers?: ServiceFormProvider[]
  categories?: ServiceCategoryChoice[]
  resources?: { id: string; name: string; active: boolean }[]
  pools?: { id: string; name: string }[]
  service?: ServiceFormService | null
}) {
  const variants = service?.variants.map(({
    id, name, durationMinutes, processingMinutes, bufferBeforeMinutes, bufferAfterMinutes,
    priceCents, currency, active, clientVisible, sortOrder, eligibleProviderIds,
  }) => ({
    id, name, durationMinutes, processingMinutes, bufferBeforeMinutes, bufferAfterMinutes,
    priceCents, currency, active, clientVisible, sortOrder, eligibleProviderIds,
  })) ?? []
  const action = service ? updateServiceAction : createServiceAction
  const requiredCounts = new Map<string, number>()
  const poolCounts = new Map<string, number>()
  for (const variant of service?.variants ?? []) {
    for (const { poolId } of variant.resourcePoolRequirements) {
      poolCounts.set(poolId, (poolCounts.get(poolId) ?? 0) + 1)
    }
    for (const { resourceId } of variant.resourceRequirements) {
      requiredCounts.set(resourceId, (requiredCounts.get(resourceId) ?? 0) + 1)
    }
  }
  const selectedResourceIds = resources.filter(({ id }) => requiredCounts.get(id) === variants.length).map(({ id }) => id)
  const partiallySelectedResourceIds = resources.filter(({ id }) => requiredCounts.has(id)
    && requiredCounts.get(id) !== variants.length).map(({ id }) => id)

  return (
    <ServiceEditorForm action={action}>
      <input type="hidden" name="practiceId" value={practiceId} />
      {service ? <input type="hidden" name="serviceId" value={service.id} /> : null}

      <Card className={appSurfaceClassName}>
        <CardHeader>
          <CardTitle>Service details</CardTitle>
          <CardDescription>These settings control booking visibility, class eligibility, and calendar color.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">Service name</Label>
            <Input id="name" name="name" defaultValue={service?.name ?? ""} placeholder="Therapeutic massage" required />
          </div>
          <ServiceCategoryPicker choices={categories} currentId={service?.categoryId} currentLabel={service?.category} />
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="color">Calendar color</Label>
            <ColorPickerFormInput
              id="color"
              name="color"
              label="Calendar color"
              showValue
              defaultValue={service?.color ?? "#f97316"}
            />
          </div>
          <ServiceResourcePicker
            resources={resources}
            selectedIds={selectedResourceIds}
            partialIds={partiallySelectedResourceIds}
          />
          <ServiceResourcePools practiceId={practiceId} pools={pools} assignedCounts={Object.fromEntries(poolCounts)} variantCount={variants.length} />
          <div className="space-y-2">
            <Label htmlFor="modality">Modality</Label>
            <Input id="modality" name="modality" defaultValue={service?.modality ?? ""} placeholder="Therapeutic massage" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bodyRegions">Body-region focus (optional)</Label>
            <Input id="bodyRegions" name="bodyRegions" defaultValue={service?.bodyRegions.join(", ") ?? ""} placeholder="Neck, shoulder, low back" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" name="description" defaultValue={service?.description ?? ""} placeholder="Client-facing service summary." />
          </div>
          {providers.length > 0 ? (
            <div className="grid gap-2 md:col-span-2">
              <Label>Eligible providers</Label>
              <div className="grid gap-2 md:grid-cols-2">
                {providers.map((provider) => (
                  <label key={provider.userId} className={`${appInsetClassName} flex items-center gap-2 p-3 text-sm`}>
                    <Checkbox
                      name="eligibleProviderIds"
                      value={provider.userId}
                      defaultChecked={service?.eligibleProviderIds.includes(provider.userId) ?? false}
                    />
                    <span>{provider.user.name ?? provider.user.email}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Leave every provider unchecked to allow all providers in this workspace.</p>
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name="clientVisible" defaultChecked={service?.clientVisible ?? true} />
            <span>Bookable by clients</span>
          </label>
          <div className="space-y-2">
            <Label htmlFor="bookingRole">Booking role</Label>
            <select
              id="bookingRole"
              name="bookingRole"
              defaultValue={service?.bookingRole ?? "PRIMARY"}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="PRIMARY">Primary service</option>
              <option value="ADD_ON">Add-on</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name="countsTowardMassageCapacity" defaultChecked={service?.countsTowardMassageCapacity ?? true} />
            <span>Counts toward massage-hour capacity</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name="classEligible" defaultChecked={service?.classEligible ?? false} />
            <span>Can be used for classes</span>
          </label>
          <label className="grid grid-cols-[auto_1fr] items-start gap-x-2 text-sm">
            <Checkbox name="couplesBooking" defaultChecked={service?.couplesBooking ?? false} />
            <span>Offer a couples visit <span className="block text-xs text-muted-foreground">Choose one required room or room pool. Couples visits use two eligible therapists and the same service variant for both attendees.</span></span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name="inactive" defaultChecked={service ? !service.active : false} />
            <span>Inactive</span>
          </label>
        </CardContent>
      </Card>

      <ServiceVariantFields variants={variants} providers={providers.map(({ userId, user }) => ({
        id: userId, label: user.name ?? user.email ?? "Provider",
      }))} />
      <ServiceRoomMoveFields move={service?.roomMove} version={service?.updatedAt.toISOString()} resources={resources} pools={pools} />

      <Card className={appSurfaceClassName}>
        <CardHeader>
          <CardTitle>Clinical templates</CardTitle>
          <CardDescription>Reusable local-first template references only. Do not enter client-specific clinical content here.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="documentationTemplateRefs">Documentation templates</Label>
            <Input id="documentationTemplateRefs" name="documentationTemplateRefs" defaultValue={refLabels(service?.documentationTemplateRefs)} placeholder="Follow-up SOAP shell, Wellness plan" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="intakeTemplateRefs">Intake templates</Label>
            <Input id="intakeTemplateRefs" name="intakeTemplateRefs" defaultValue={refLabels(service?.intakeTemplateRefs)} placeholder="Massage intake, Return visit intake" />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="contraindicationPrompts">Contraindication prompts</Label>
            <Textarea id="contraindicationPrompts" name="contraindicationPrompts" defaultValue={promptText(service?.contraindicationPrompts)} placeholder="Ask about acute injury before booking." />
          </div>
        </CardContent>
      </Card>

      <Card className={appSurfaceClassName}>
        <CardHeader>
          <CardTitle>Operations</CardTitle>
          <CardDescription>These fields are stored for provider operations. They do not charge clients or collect payment yet.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Textarea name="supplies" defaultValue={service?.supplies ?? ""} placeholder="Supplies or setup needs" />
          <Textarea name="prepNotes" defaultValue={service?.prepNotes ?? ""} placeholder="Provider prep notes" />
          <Textarea name="intakeRequirements" defaultValue={service?.intakeRequirements ?? ""} placeholder="Intake requirements" />
          <Textarea name="contraindicationNotice" defaultValue={service?.contraindicationNotice ?? ""} placeholder="Contraindication notice" />
          <Textarea name="cancellationPolicy" defaultValue={service?.cancellationPolicy ?? ""} placeholder="Cancellation policy" />
          <Textarea name="noShowPolicy" defaultValue={service?.noShowPolicy ?? ""} placeholder="No-show policy" />
          <Textarea name="depositPolicy" defaultValue={service?.depositPolicy ?? ""} placeholder="Deposit policy" />
          <Textarea name="taxPolicy" defaultValue={service?.taxPolicy ?? ""} placeholder="Tax policy" />
          <Textarea name="packagePolicy" defaultValue={service?.packagePolicy ?? ""} placeholder="Packages or memberships policy" />
        </CardContent>
      </Card>

      <Button type="submit" className="bg-primary hover:bg-brand-orange-glow">
        {service ? "Update service" : "Create service"}
      </Button>
    </ServiceEditorForm>
  )
}
