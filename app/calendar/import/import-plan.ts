import "server-only"

import { Prisma } from "@prisma/client"
import {
  importNameKey,
  importPhoneKey,
  type AppointmentImportRecord,
  type ClientImportRecord,
  type PracticeImportInputRow,
  type PracticeImportKind,
  type ServiceImportRecord,
  type ScheduleImportRecord,
} from "@/lib/practice-import-input"
import { MAX_SERVICE_VARIANTS } from "@/lib/service-variant-editor"
import { planAppointmentImport, writeAppointmentImport } from "./appointment-import"
import { planScheduleImport, writeScheduleImport } from "./schedule-import"
import type { ImportReviewRow } from "./schedule-scope"

type ImportInput = PracticeImportInputRow[]
type AppointmentRow = PracticeImportInputRow<AppointmentImportRecord>
type ClientRow = PracticeImportInputRow<ClientImportRecord>
type ServiceRow = PracticeImportInputRow<ServiceImportRecord>
type ScheduleRow = PracticeImportInputRow<ScheduleImportRecord>

function clientKeys({ name, email, phone }: { name: string; email: string; phone: string }) {
  const digits = importPhoneKey(phone)
  return [
    ...(email ? [`email:${email.trim().toLowerCase()}`] : []),
    ...(name && digits ? [JSON.stringify([importNameKey(name), digits])] : []),
  ]
}

/** Finds matches only inside this practice. The same name and phone can identify a contact with no email. */
async function planClientImport(db: Prisma.TransactionClient, practiceId: string, input: ClientRow[]) {
  const emails = [...new Set(input.map(({ record }) => record.email).filter(Boolean))]
  const phones = [...new Set(input.map(({ record }) => importPhoneKey(record.phone)).filter(Boolean))]
  const predicates = [
    ...(emails.length ? [Prisma.sql`lower(btrim(email)) IN (${Prisma.join(emails)})`] : []),
    ...(phones.length ? [Prisma.sql`regexp_replace(phone, '[^0-9]', '', 'g') IN (${Prisma.join(phones)})`] : []),
  ]
  const existing = await db.$queryRaw<{ name: string | null; email: string | null; phone: string | null }[]>`
    SELECT "displayName" AS name, email, phone
    FROM "PracticeClient"
    WHERE "practiceId" = ${practiceId} AND (${Prisma.join(predicates, " OR ")})
  `
  const occupied = new Set(existing.flatMap(({ name, email, phone }) => clientKeys({
    name: name ?? "", email: email ?? "", phone: phone ?? "",
  })))
  const included = new Set<string>()
  const rows: ImportReviewRow[] = []
  const ready: ClientRow[] = []
  for (const entry of input) {
    const keys = clientKeys(entry.record)
    if (keys.some((key) => occupied.has(key))) {
      rows.push({ line: entry.line, status: "duplicate", message: "Already in this practice." })
    } else if (keys.some((key) => included.has(key))) {
      rows.push({ line: entry.line, status: "duplicate", message: "Duplicate in this file." })
    } else {
      ready.push(entry)
      keys.forEach((key) => included.add(key))
      rows.push({ line: entry.line, status: "ready", message: "Ready to import." })
    }
  }
  return { kind: "clients" as const, rows, ready, targets: ready.map(() => null) }
}

/** Adds contacts for scheduling without creating or linking sign-in accounts. */
async function applyClientImport(db: Prisma.TransactionClient, practiceId: string, ready: ClientRow[]) {
  await db.practiceClient.createMany({
    data: ready.map(({ record }) => ({
      practiceId,
      displayName: record.name,
      email: record.email || null,
      phone: record.phone || null,
    })),
  })
}

type ServiceGroup = {
  serviceId: string | null
  serviceName: string
  nextSortOrder: number
  variants: ServiceRow[]
}

/** Groups new variants by their normalized service name while protecting existing service fields. */
async function planServiceImport(db: Prisma.TransactionClient, practiceId: string, input: ServiceRow[]) {
  const existing = await db.serviceType.findMany({
    where: { practiceId },
    select: { id: true, name: true, variants: { select: { name: true, sortOrder: true } } },
  })
  const byName = new Map<string, typeof existing>()
  for (const service of existing) {
    const key = importNameKey(service.name)
    const matches = byName.get(key) ?? []
    matches.push(service)
    byName.set(key, matches)
  }

  const groups = new Map<string, ServiceGroup>()
  const rows: ImportReviewRow[] = []
  const ready: ServiceRow[] = []
  const targets: (string | null)[] = []
  for (const row of input) {
    const { serviceName, variantName } = row.record
    const serviceKey = importNameKey(serviceName)
    const variantKey = importNameKey(variantName)
    const matches = byName.get(serviceKey) ?? []
    const current = matches[0]
    const group = groups.get(serviceKey)
    if (matches.length > 1) {
      rows.push({ line: row.line, status: "invalid", message: "Several services in this practice match this name." })
      continue
    }
    if (current?.variants.some((variant) => importNameKey(variant.name) === variantKey)) {
      rows.push({ line: row.line, status: "duplicate", message: "Already in this practice." })
      continue
    }
    if (group?.variants.some((variant) => importNameKey(variant.record.variantName) === variantKey)) {
      rows.push({ line: row.line, status: "duplicate", message: "Duplicate in this file." })
      continue
    }
    if ((current?.variants.length ?? 0) + (group?.variants.length ?? 0) >= MAX_SERVICE_VARIANTS) {
      rows.push({ line: row.line, status: "invalid", message: `This service already has ${MAX_SERVICE_VARIANTS} saved or ready variants.` })
      continue
    }

    if (group) {
      group.variants.push(row)
    } else {
      const nextSortOrder = Math.max(-1, ...(current?.variants.map((variant) => variant.sortOrder) ?? [])) + 1
      groups.set(serviceKey, { serviceId: current?.id ?? null, serviceName, nextSortOrder, variants: [row] })
    }
    ready.push(row)
    targets.push(current?.id ?? null)
    rows.push({
      line: row.line,
      status: "ready",
      message: current ? `Add to ${current.name} as an inactive variant.` : "Create as an inactive variant.",
    })
  }
  return { kind: "services" as const, rows, ready, targets, groups }
}

/** Locks service rows in the same order on every apply before reading their editable variants. */
export async function lockImportCatalog(db: Prisma.TransactionClient, practiceId: string) {
  await db.$queryRaw`SELECT id FROM "ServiceType" WHERE "practiceId" = ${practiceId} ORDER BY id FOR NO KEY UPDATE`
}

export async function planPracticeImport(db: Prisma.TransactionClient, practiceId: string, kind: PracticeImportKind, input: ImportInput) {
  if (kind === "appointments") {
    return planAppointmentImport(db, practiceId, input.filter((row): row is AppointmentRow => row.record.kind === "appointments"))
  }
  if (kind === "schedules") {
    return planScheduleImport(db, practiceId, input.filter((row): row is ScheduleRow => row.record.kind === "schedules"))
  }
  return kind === "clients"
    ? planClientImport(db, practiceId, input.filter((row): row is ClientRow => row.record.kind === "clients"))
    : planServiceImport(db, practiceId, input.filter((row): row is ServiceRow => row.record.kind === "services"))
}

/**
 * Writes reviewed records and returns committed effects for Calendar export or waitlist dispatch.
 * Imported service variants require staff activation and resource setup before scheduling.
 */
export async function writePracticeImport(
  db: Prisma.TransactionClient,
  practiceId: string,
  actorUserId: string,
  plan: Awaited<ReturnType<typeof planPracticeImport>>,
  noticeAuditId: string | null,
): Promise<{ createdAppointmentEventIds?: string[]; waitlistReleaseIds?: string[] }> {
  if (plan.kind === "clients") {
    await applyClientImport(db, practiceId, plan.ready)
    return {}
  }

  if (plan.kind === "appointments") {
    return { createdAppointmentEventIds: await writeAppointmentImport(db, practiceId, actorUserId, plan, noticeAuditId) }
  }
  if (plan.kind === "schedules") {
    return { waitlistReleaseIds: await writeScheduleImport(db, practiceId, actorUserId, plan) }
  }

  const groups = [...plan.groups.values()]
  const newGroups = groups.filter((group) => !group.serviceId)
  const created = newGroups.length ? await db.serviceType.createManyAndReturn({
    data: newGroups.map(({ serviceName, variants: [{ record }] }) => ({
      practiceId,
      name: serviceName,
      durationMinutes: record.durationMinutes,
      bufferMinutes: record.bufferAfterMinutes,
      active: false,
      clientVisible: false,
      countsTowardMassageCapacity: false,
    })),
    select: { id: true, name: true },
  }) : []
  const createdIds = new Map(created.map(({ id, name }) => [name, id]))
  const variants = groups.flatMap((group) => {
    const serviceTypeId = group.serviceId ?? createdIds.get(group.serviceName)
    if (!serviceTypeId) throw new Error("Imported service record is unavailable.")
    return group.variants.map(({ record }, index) => ({
      serviceTypeId,
      name: record.variantName,
      durationMinutes: record.durationMinutes,
      processingMinutes: record.processingMinutes,
      bufferBeforeMinutes: record.bufferBeforeMinutes,
      bufferAfterMinutes: record.bufferAfterMinutes,
      priceCents: record.priceCents,
      currency: record.currency,
      active: false,
      clientVisible: false,
      sortOrder: Math.min(2_147_483_647, group.nextSortOrder + index),
    }))
  })
  await db.serviceVariant.createMany({ data: variants })
  return {}
}
