import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import * as resourceAllocation from "../lib/calendar-resource-allocation.js"
import { readServiceVariantSubmission, ServiceCatalogSaveError } from "../lib/service-variant-editor.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const compile = createCompiledModuleLoader(import.meta.url)

// Load the service save actions with synthetic session and persistence adapters.
function serviceEditor({ fullScheduling = true } = {}) {
  const services = []
  const categories = []
  const rooms = ["first-room", "second-room"].map((id) => ({ id, practiceId: "practice-a", active: true }))
  let revision = Date.parse("2026-12-04T08:00:00.000Z")
  const nextVersion = () => new Date(++revision)
  const matches = (row, query) => Object.entries(query).every(([key, value]) => row[key] === value)
  const prisma = {
    $transaction: async (save) => save(prisma),
    $queryRaw: async (_query, name, canonical) => canonical === undefined
      ? [{ nameKey: name.toLowerCase() }]
      : [{ sameName: name.toLowerCase() === canonical.toLowerCase() }],
    serviceCategory: {
      findFirst: async ({ where }) => categories.find((row) => matches(row, where)) ?? null,
      createMany: async ({ data }) => {
        const { practiceId, parentId, nameKey } = data
        if (!categories.some((row) => matches(row, { practiceId, parentId, nameKey }))) {
          categories.push({ ...data, id: `category-${categories.length + 1}` })
        }
      },
    },
    practice: { update: async () => ({ updatedAt: nextVersion() }) },
    practiceMembership: { count: async ({ where }) => where.userId.in.filter((id) => id === "owner").length },
    calendarResource: {
      count: async ({ where }) => rooms.filter(({ id, practiceId, active }) =>
        where.id.in.includes(id) && where.practiceId === practiceId && where.active === active).length,
    },
    calendarResourcePool: { count: async () => 0 },
    serviceTypeRoomMove: {
      upsert: async ({ where, create, update }) => {
        const service = services.find(({ id }) => id === where.serviceTypeId)
        const move = service.roomMove ? { ...service.roomMove, ...update } : create
        service.roomMove = { ...move, firstRoom: rooms.find(({ id }) => id === move.firstRoomId),
          secondRoom: rooms.find(({ id }) => id === move.secondRoomId) }
      },
    },
    serviceType: {
      count: async ({ where }) => services.filter((row) => row.practiceId === where.practiceId && row.active && row.id !== where.id?.not).length,
      create: async ({ data }) => {
        const id = `service-${services.length + 1}`
        const variants = data.variants.create.map((variant, index) => ({
          ...variant, id: `${id}-variant-${index}`, resourceRequirements: [], resourcePoolRequirements: [],
        }))
        const service = { ...data, id, variants, updatedAt: nextVersion() }
        services.push(service)
        return service
      },
      findFirst: async ({ where }) => services.find((row) => matches(row, where)) ?? null,
      update: async ({ where, data }) => Object.assign(services.find((row) => matches(row, where)), data, { updatedAt: nextVersion() }),
    },
    serviceVariant: {
      findMany: async ({ where }) => {
        const service = services.find(({ id }) => id === where.serviceTypeId)
        return service.variants.map((variant) => ({ ...variant, serviceType: { roomMove: service.roomMove } }))
      },
      update: async ({ where, data }) => Object.assign(services.flatMap(({ variants }) => variants).find(({ id }) => id === where.id), data),
    },
  }
  const modules = {
    "server-only": {},
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: (path) => { throw new Error(path) } },
    "@/lib/prisma": { prisma },
    "@/lib/service-variant-editor": { readServiceVariantSubmission, ServiceCatalogSaveError },
    "@/lib/calendar-resource-allocation.js": resourceAllocation,
    "@/lib/calendar-resource-name": { resourceNameKey: (value) => value.trim().toLowerCase() },
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => {} },
    "@/lib/membership": {
      FEATURE_KEYS: { calendarFullScheduling: "calendar_full_scheduling" },
      getUserEntitlementState: async () => ({ hasFeature: (key) => key === "calendar_full_scheduling" && fullScheduling }),
    },
    "@/lib/service-catalog": {
      FREE_CALENDAR_LIMITS: { activeServices: 3 },
      sanitizeServiceClinicalTemplatePayload: (value) => value,
      sanitizeServicePolicyPayload: (value) => value,
    },
    "./service-catalog": {
      serviceBookingRole: () => "PRIMARY",
      serviceCountsTowardCapacity: () => true,
    },
    "./access": {
      currentUserId: async () => "owner",
      lockCalendarOperatorAccess: async () => ({ role: "OWNER" }),
      assertPracticeAccess: async (id) => {
        if (!["practice-a", "practice-b"].includes(id)) throw new Error("Access denied")
      },
      fieldString: (data, key) => String(data.get(key) ?? "").trim(),
      fieldBoolean: (data, key) => data.get(key) === "on",
    },
  }
  const load = (name) => {
    const path = `../app/calendar/actions/${name}.ts`
    return compile(readFileSync(new URL(path, import.meta.url), "utf8"), path, modules)
  }
  modules["./service-categories"] = load("service-categories")
  modules["./service-resources"] = load("service-resources")
  modules["./service-room-moves"] = load("service-room-moves")
  const { createService, updateService } = load("services")
  return {
    async save(practiceId, selection, serviceId, extraFields = {}) {
      const form = new FormData()
      for (const [key, value] of Object.entries({
        practiceId, name: "Synthetic massage", variantName0: "Default", variantDurationHours0: "1",
        categorySelection: JSON.stringify(selection),
        ...(serviceId ? { serviceId, variantId0: services.find(({ id }) => id === serviceId).variants[0].id } : {}),
        ...extraFields,
      })) form.set(key, value)
      const save = serviceId ? updateService : createService
      let path
      try {
        await save(form)
      } catch (error) {
        if (!error.message.startsWith("/calendar/services/")) throw error
        path = error.message
      }
      return path?.split("/").at(-1).split("?")[0]
    },
    reopen: (id) => services.find((service) => service.id === id),
  }
}

test("service editor saves a new category and reopens with the canonical choice regardless of casing", async () => {
  const editor = serviceEditor()
  const first = await editor.save("practice-a", { kind: "create", name: " Massage " })
  const second = await editor.save("practice-a", { kind: "create", name: "mASSAGE" })
  assert.equal(editor.reopen(first).category, "Massage")
  assert.ok(editor.reopen(first).categoryId)
  assert.equal(editor.reopen(second).categoryId, editor.reopen(first).categoryId)
})

test("a subcategory reopens under its own parent and survives an unrelated save", async () => {
  const editor = serviceEditor()
  const rootA = await editor.save("practice-a", { kind: "create", name: "Massage" })
  const rootB = await editor.save("practice-a", { kind: "create", name: "Wellness" })
  const parentA = editor.reopen(rootA).categoryId
  const parentB = editor.reopen(rootB).categoryId
  const childA = await editor.save("practice-a", { kind: "create", name: "Restorative", parentId: parentA })
  const childB = await editor.save("practice-a", { kind: "create", name: " restorative ", parentId: parentB })
  const choice = editor.reopen(childA).categoryId
  assert.notEqual(choice, editor.reopen(childB).categoryId)
  assert.equal(editor.reopen(childA).category, "Massage / Restorative")
  await editor.save("practice-a", { kind: "keep" }, childA)
  assert.equal(editor.reopen(childA).categoryId, choice)
  assert.equal(editor.reopen(childA).category, "Massage / Restorative")
  await editor.save("practice-a", { kind: "clear" }, childA)
  assert.equal(editor.reopen(childA).categoryId, null)
  assert.equal(editor.reopen(childA).category, null)
})

test("a service editor cannot select a category or create a subcategory in another workspace", async () => {
  const editor = serviceEditor()
  const first = await editor.save("practice-a", { kind: "create", name: "Massage" })
  const categoryId = editor.reopen(first).categoryId
  await assert.rejects(editor.save("practice-b", { kind: "select", id: categoryId }), /valid category/)
  await assert.rejects(editor.save("practice-b", { kind: "create", name: "Restorative", parentId: categoryId }), /valid category/)
  await assert.rejects(editor.save("practice-c", { kind: "create", name: "Massage" }), /Access denied/)
  const second = await editor.save("practice-b", { kind: "create", name: "Massage" })
  assert.notEqual(editor.reopen(second).categoryId, categoryId)
})

test("stale name-based resource forms are rejected even when the old resource field is empty", async () => {
  const editor = serviceEditor()
  const serviceId = await editor.save("practice-a", { kind: "keep" })
  await assert.rejects(editor.save("practice-a", { kind: "keep" }, undefined, { resourceNames: "Room 1" }), /editor has changed/)
  await assert.rejects(editor.save("practice-a", { kind: "keep" }, serviceId, {
    resourceNames: "", name: "Name from a stale edit",
  }), /editor has changed/)
  assert.equal(editor.reopen(serviceId).name, "Synthetic massage")
})

for (const fullScheduling of [false, true]) {
  test(`scheduling access ${fullScheduling ? "full" : "free"} saves and reopens 30 variants and rejects a 31st`, async () => {
    const editor = serviceEditor({ fullScheduling })
    const rows = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [
      [`variantName${index}`, `Choice ${index + 1}`], [`variantDurationHours${index}`, "1"],
    ]).flat())
    const serviceId = await editor.save("practice-a", { kind: "keep" }, undefined, rows)
    assert.equal(editor.reopen(serviceId).variants.length, 30)
    assert.equal(editor.reopen(serviceId).variants.at(-1).name, "Choice 30")
    await assert.rejects(editor.save("practice-a", { kind: "keep" }, undefined, {
      ...rows, variantName30: "Choice 31", variantDurationHours30: "1",
    }), /up to 30 variants/)
    assert.equal(editor.reopen(serviceId).variants.length, 30)
    assert.equal(editor.reopen("service-2"), undefined)
  })
}

test("an older service editor cannot overwrite the current room move", async () => {
  const editor = serviceEditor()
  const choice = { kind: "create", name: "Massage" }
  const configured = {
    roomMoveMode: "release", roomMoveMinutes: "15", firstRoom: "room:first-room", secondRoom: "room:second-room",
  }
  const id = await editor.save("practice-a", choice, undefined, configured)
  const roomMoveEditorVersion = editor.reopen(id).updatedAt.toISOString()
  await editor.save("practice-a", choice, id, { ...configured, roomMoveMode: "retain", roomMoveEditorVersion })
  await assert.rejects(editor.save("practice-a", choice, id, { ...configured, roomMoveEditorVersion }), /service changed/)
  await assert.rejects(editor.save("practice-a", choice, id), /service changed/)
  assert.equal(editor.reopen(id).roomMove.retainFirstRoom, true)
})
