/** Internal handler factories/default wiring; route.ts exposes only Next-supported entry exports. */
import type { PrismaClient } from "@prisma/client"
import { getBackgroundCollectionOffer } from "../../../../lib/commerce/background-collection.ts"
import {
  commerceApiErrorResponse,
  getBackgroundCheckoutReturn,
  getBackgroundCommerceSnapshot,
  privateCommerceJson,
  requireVerifiedCommerceRouteUser,
  type BackgroundCommerceSnapshot,
  type CommerceRouteIdentityDependencies,
} from "../../../../lib/commerce/snapshot-service.ts"

export const runtime = "nodejs"

type StateDependencies = CommerceRouteIdentityDependencies & {
  getSnapshot: (userId: string) => Promise<BackgroundCommerceSnapshot>
  getReturn: (userId: string, orderId: string) => ReturnType<typeof getBackgroundCheckoutReturn>
}

async function appPrisma(): Promise<PrismaClient> {
  return (await import("../../../../lib/prisma.ts")).prisma
}

function defaultDependencies(): StateDependencies {
  return {
    getSessionUserId: async () => (await (await import("../../../../auth.ts")).getCurrentSession())?.user?.id ?? null,
    loadUser: async (userId) => (await appPrisma()).user.findUnique({ where: { id: userId }, select: { id: true, emailVerified: true } }),
    getSnapshot: async (userId) => {
      const snapshot = await getBackgroundCommerceSnapshot({ prismaClient: await appPrisma(), userId })
      const collectionOffer = getBackgroundCollectionOffer()
      return collectionOffer ? { ...snapshot, collectionOffer } : snapshot
    },
    getReturn: async (userId, orderId) => getBackgroundCheckoutReturn(await appPrisma(), userId, orderId),
  }
}

/** Builds a testable GET endpoint without weakening its fresh database identity check. */
export function createBackgroundCommerceStateGetHandler(
  overrides: Partial<StateDependencies> = {},
): (request?: Request) => Promise<Response> {
  const dependencies = { ...defaultDependencies(), ...overrides }
  return async (request) => {
    try {
      const user = await requireVerifiedCommerceRouteUser(dependencies)
      const orderId = request ? new URL(request.url).searchParams.get("returnOrderId") : null
      if (orderId !== null) {
        const order = orderId && orderId.length <= 160 ? await dependencies.getReturn(user.id, orderId) : null
        if (!order) return privateCommerceJson({ error: "ORDER_NOT_FOUND" }, { status: 404 })
        return privateCommerceJson(order)
      }
      return privateCommerceJson(await dependencies.getSnapshot(user.id))
    } catch (error) {
      return commerceApiErrorResponse(error)
    }
  }
}

export const GET = createBackgroundCommerceStateGetHandler()
