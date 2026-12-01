import type { PrismaClient } from "@prisma/client"
import { findBackgroundDefinition } from "../../components/backgrounds/backgroundRegistry.ts"
import type { BackgroundCollectionOffer } from "./background-collection.ts"
import type { CommerceCartSnapshot } from "./cart-service.ts"
import { COMMERCE_PRODUCT_BACKGROUND_COLLECTION } from "./constants.js"
import { COMMERCE_ERROR_CODES, CommerceError, asPublicCommerceError } from "./errors.ts"

export type BackgroundCommerceSnapshot = {
  creditBalance: number
  ownedBackgroundIds: string[]
  collectionOffer?: BackgroundCollectionOffer
  ownerships: Array<{
    backgroundId: string
    source: "credit" | "purchase" | "collection"
    status: "active" | "refund_pending" | "dispute_suspended" | "refund_revoked" | "dispute_revoked" | "retired"
    acquiredAt: string
  }>
  cart: CommerceCartSnapshot
  recentOrders: Array<{
    id: string
    status: string
    itemCount: number
    subtotalAmount: number
    taxAmount: number
    totalAmount: number
    currency: "usd"
    createdAt: string
    returnPath: string
  }>
}

export type CommerceRouteIdentityDependencies = {
  getSessionUserId: () => Promise<string | null>
  loadUser: (userId: string) => Promise<{ id: string; emailVerified: Date | null } | null>
}

/** Reads an exact owner-scoped return without loading history or reconciling the cart. */
export async function getBackgroundCheckoutReturn(
  prismaClient: Pick<PrismaClient, "commerceOrder">,
  userId: string,
  orderId: string,
) {
  const order = await prismaClient.commerceOrder.findUnique({
    where: { id: orderId, userId },
    select: {
      status: true,
      returnPath: true,
      items: { select: {
        productType: true, productKey: true, ownership: { select: { status: true } },
        collectionAccessStatus: true, collectionBackgroundKeys: true,
      } },
    },
  })
  if (!order) return null

  // The order-item relation attests this purchase's access even when another
  // acquisition or subscription would let the account use the same background.
  const ownershipStatuses = order.items.map((item) => item.collectionAccessStatus ?? item.ownership?.status)
  return {
    status: order.status,
    returnPath: order.returnPath,
    accessReady: order.status === "PAID" && order.items.length > 0
      && order.items.every((item) => item.productType === COMMERCE_PRODUCT_BACKGROUND_COLLECTION
        ? item.collectionAccessStatus === "ACTIVE" && item.collectionBackgroundKeys.length > 0
          && item.collectionBackgroundKeys.every((id) => findBackgroundDefinition(id)?.enabled)
        : item.productType === "background"
          && item.ownership?.status === "ACTIVE" && findBackgroundDefinition(item.productKey)?.enabled),
    accessIssue: (["REFUND_PENDING", "DISPUTE_SUSPENDED", "RETIRED"] as const)
      .find((status) => ownershipStatuses.includes(status)) ?? null,
  }
}

export async function requireVerifiedCommerceRouteUser(
  dependencies: CommerceRouteIdentityDependencies,
): Promise<{ id: string }> {
  const sessionUserId = await dependencies.getSessionUserId()
  if (!sessionUserId) throw new CommerceError({ code: COMMERCE_ERROR_CODES.AUTHENTICATION_REQUIRED })
  const user = await dependencies.loadUser(sessionUserId)
  if (!user) throw new CommerceError({ code: COMMERCE_ERROR_CODES.AUTHENTICATION_REQUIRED })
  if (!user.emailVerified) throw new CommerceError({ code: COMMERCE_ERROR_CODES.EMAIL_VERIFICATION_REQUIRED })
  return { id: user.id }
}

export function privateCommerceJson(value: unknown, init: ResponseInit = {}): Response {
  return Response.json(value, {
    ...init,
    headers: { ...Object.fromEntries(new Headers(init.headers)), "Cache-Control": "private, no-store" },
  })
}

export function commerceApiErrorResponse(error: unknown): Response {
  const safe = asPublicCommerceError(error)
  return privateCommerceJson({ error: safe.code, message: safe.message }, { status: safe.status })
}

type SnapshotOrderRow = {
  id: string
  status: string
  subtotalCents: number
  taxCents: number
  totalCents: number
  currency: string
  createdAt: Date
  returnPath: string
  _count: { items: number }
}

type SnapshotPrismaClient = {
  backgroundCreditWallet: { findUnique(input: unknown): Promise<{ balance: number } | null> }
  backgroundOwnership: { findMany(input: unknown): Promise<Array<{ backgroundKey: string; source: string; status: string; acquiredAt: Date }>> }
  commerceOrderItem: { findMany(input: unknown): Promise<Array<{
    collectionBackgroundKeys: string[]
    collectionAccessStatus: string | null
    fulfilledAt: Date | null
  }>> }
  commerceOrder: { findMany(input: unknown): Promise<SnapshotOrderRow[]> }
}

const OWNERSHIP_STATUSES = new Set([
  "active", "refund_pending", "dispute_suspended", "refund_revoked", "dispute_revoked", "retired",
])

/** Projects fresh commerce rows into the only user-safe state contract. */
export async function getBackgroundCommerceSnapshot(input: {
  prismaClient: object
  userId: string
  getCartSnapshot?: () => Promise<CommerceCartSnapshot>
  includeRecentOrders?: boolean
}): Promise<BackgroundCommerceSnapshot> {
  const prismaClient = input.prismaClient as SnapshotPrismaClient
  const cartPromise = input.getCartSnapshot
    ? input.getCartSnapshot()
    : import("./cart-service.ts").then(({ getCommerceCartSnapshot }) => getCommerceCartSnapshot({
        prismaClient: input.prismaClient as never,
        userId: input.userId,
      }))
  // Account purchase history loads richer itemized rows and can skip this summary query.
  const orderRowsPromise = input.includeRecentOrders === false
    ? Promise.resolve([] as SnapshotOrderRow[])
    : prismaClient.commerceOrder.findMany({
        where: { userId: input.userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
        select: {
          id: true, status: true, subtotalCents: true, taxCents: true,
          totalCents: true, currency: true, createdAt: true, returnPath: true, _count: { select: { items: true } },
        },
      })
  const [wallet, ownershipRows, orderRows, cart, collectionRows] = await Promise.all([
    prismaClient.backgroundCreditWallet.findUnique({ where: { userId: input.userId }, select: { balance: true } }),
    prismaClient.backgroundOwnership.findMany({
      where: { userId: input.userId },
      orderBy: [{ acquiredAt: "asc" }, { id: "asc" }],
      select: { backgroundKey: true, source: true, status: true, acquiredAt: true },
    }),
    orderRowsPromise,
    cartPromise,
    prismaClient.commerceOrderItem.findMany({
      where: {
        userId: input.userId,
        productType: COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
        collectionAccessStatus: { not: null },
      },
      orderBy: [{ fulfilledAt: "desc" }, { id: "desc" }],
      select: { collectionBackgroundKeys: true, collectionAccessStatus: true, fulfilledAt: true },
    }),
  ])

  type Ownership = BackgroundCommerceSnapshot["ownerships"][number]
  const ownerships = new Map<string, Ownership>(ownershipRows.map((row) => {
    const status = row.status.toLowerCase()
    if (!OWNERSHIP_STATUSES.has(status)) throw new Error("Unsupported ownership status.")
    return [row.backgroundKey, {
      backgroundId: row.backgroundKey,
      source: row.source === "CREDIT_REDEMPTION" || row.source === "CREDIT"
        ? "credit" as const
        : "purchase" as const,
      status: status as BackgroundCommerceSnapshot["ownerships"][number]["status"],
      acquiredAt: row.acquiredAt.toISOString(),
    }]
  }))

  // Each source remains independent in storage. For the picker and account
  // list, an active source takes precedence over any inactive acquisition.
  for (const row of collectionRows) {
    const status = row.collectionAccessStatus?.toLowerCase()
    if (!status || !OWNERSHIP_STATUSES.has(status) || !row.fulfilledAt) continue
    for (const backgroundId of row.collectionBackgroundKeys) {
      const existing = ownerships.get(backgroundId)
      if (existing && (existing.status === "active" || status !== "active")) continue
      ownerships.set(backgroundId, {
        backgroundId,
        source: "collection",
        status: status as Ownership["status"],
        acquiredAt: row.fulfilledAt.toISOString(),
      })
    }
  }
  const projectedOwnerships = [...ownerships.values()]

  return {
    creditBalance: wallet?.balance ?? 0,
    ownedBackgroundIds: projectedOwnerships.filter((ownership) => ownership.status === "active").map((ownership) => ownership.backgroundId),
    ownerships: projectedOwnerships,
    cart,
    recentOrders: orderRows.map((order) => ({
      id: order.id,
      status: order.status,
      itemCount: order._count.items,
      subtotalAmount: order.subtotalCents,
      taxAmount: order.taxCents,
      totalAmount: order.totalCents,
      currency: "usd",
      createdAt: order.createdAt.toISOString(),
      returnPath: order.returnPath,
    })),
  }
}
