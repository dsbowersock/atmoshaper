import type { Prisma, PrismaClient } from "@prisma/client"
import type { BackgroundCollectionOffer } from "./background-collection.ts"
import {
  BACKGROUND_COLLECTION_ADAPTER_VERSION,
  BACKGROUND_COLLECTION_PRODUCT_KEY,
  CHECKOUT_RESERVATION_MINUTES,
  COMMERCE_CURRENCY,
  COMMERCE_PRODUCT_BACKGROUND,
  COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
  COMMERCE_PURCHASE_COUNTRIES,
} from "./constants.js"
import { normalizeCommerceReturnPath } from "./catalog.ts"
import {
  expirePreparingOrdersInTransaction,
  reconcileCommerceCartInTransaction,
} from "./cart-service.ts"
import type { PrismaClientOrTransaction } from "./credit-service.ts"
import { COMMERCE_ERROR_CODES, CommerceError, asPublicCommerceError } from "./errors.ts"
import { runCommerceTransaction } from "./transactions.ts"
import { reviewedBackgroundCartScope } from "./reviewed-cart-scope.ts"

const ACTIVE_ORDER_STATUSES = ["PREPARING", "AWAITING_PAYMENT"] as const
const BACKGROUND_FULFILLMENT_ADAPTER_VERSION = "background-v1"

export type CommerceLegalAcceptanceSnapshot = {
  documentIds: string[]
  documentVersions: Record<string, string>
  acceptedAt: string
  combinedConsentAccepted: true
}

export type PrepareBackgroundOrderInput = {
  prismaClient: PrismaClientOrTransaction
  userId: string
  purchaseCountry: string
  legalAcceptance: unknown
  returnPath?: unknown
  now?: Date
  collectionOffer?: BackgroundCollectionOffer
  reviewedCartScope?: string
  resumeCollectionOrderId?: string
}

export type PreparedBackgroundOrder = {
  orderId: string
  publicId: string
  status: "PREPARING" | "AWAITING_PAYMENT"
  expiresAt: string
  subtotalAmount: number
  currency: typeof COMMERCE_CURRENCY
  reservedCollection?: { purchaseCountry: string; legalAcceptance: CommerceLegalAcceptanceSnapshot }
  items: Array<{
    productType: typeof COMMERCE_PRODUCT_BACKGROUND | typeof COMMERCE_PRODUCT_BACKGROUND_COLLECTION
    productKey: string
    displayName: string
    unitAmount: number
    quantity: 1
    currency: typeof COMMERCE_CURRENCY
    collectionOfferRevision?: string
  }>
}

export type PreparedOrderTransition = {
  orderId: string
  status: "CANCELED" | "EXPIRED"
}

type StoredOrder = {
  id: string
  publicId: string
  userId: string
  status: string
  subtotalCents: number
  currency: string
  stripeCheckoutSessionId: string | null
  reservationExpiresAt: Date | null
  purchaseCountry: string
  legalAcceptance: unknown
  items: Array<{
    productType: string
    productKey: string
    displayName: string
    unitPriceCents: number
    quantity: number
    currency: string
    collectionOfferRevision?: string | null
    collectionBackgroundKeys?: string[]
  }>
}

/** Internal stale conflict that authorizes only a guarded release of a due sessionless reservation. */
export class ExpiredSessionlessReviewedReservation extends CommerceError {
  readonly orderId: string

  constructor(orderId: string) {
    super({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
    this.orderId = orderId
  }
}

function publicPreparationError(error: unknown): CommerceError {
  return error instanceof ExpiredSessionlessReviewedReservation ? error : asPublicCommerceError(error)
}

/**
 * Snapshots literal consent only when every document ID equals its matching
 * `documentVersions` composite in `key:version` form, with no unmatched entry.
 */
function legalAcceptanceSnapshot(value: unknown, now: Date): CommerceLegalAcceptanceSnapshot {
  if (!value || typeof value !== "object") {
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.LEGAL_CONSENT_REQUIRED })
  }
  const candidate = value as {
    documentIds?: unknown
    documentVersions?: unknown
    combinedConsentAccepted?: unknown
  }
  if (
    candidate.combinedConsentAccepted !== true
    || !Array.isArray(candidate.documentIds)
    || candidate.documentIds.length === 0
    || !candidate.documentVersions
    || typeof candidate.documentVersions !== "object"
    || Array.isArray(candidate.documentVersions)
  ) {
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.LEGAL_CONSENT_REQUIRED })
  }

  const documentIds = candidate.documentIds
    .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
    .map((entry) => entry.trim())
  const rawVersionEntries = Object.entries(candidate.documentVersions)
  const documentVersions = Object.fromEntries(
    rawVersionEntries
      .filter(([key, version]) => key.trim() && typeof version === "string" && version.trim())
      .map(([key, version]) => [key.trim(), (version as string).trim()]),
  )
  const normalizedDocumentIds = new Set(documentIds)
  const versionedDocumentIds = new Set(
    Object.entries(documentVersions).map(([key, version]) => key + ":" + version),
  )
  if (
    documentIds.length !== candidate.documentIds.length
    || Object.keys(documentVersions).length !== rawVersionEntries.length
    || Object.keys(documentVersions).length === 0
    || normalizedDocumentIds.size !== versionedDocumentIds.size
    || ![...normalizedDocumentIds].every((documentId) => versionedDocumentIds.has(documentId))
  ) {
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.LEGAL_CONSENT_REQUIRED })
  }

  return {
    documentIds: [...normalizedDocumentIds],
    documentVersions,
    acceptedAt: now.toISOString(),
    combinedConsentAccepted: true,
  }
}

function normalizedPurchaseCountry(country: unknown): string {
  const normalized = typeof country === "string" ? country.trim().toUpperCase() : ""
  if (!COMMERCE_PURCHASE_COUNTRIES.includes(normalized)) {
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.COUNTRY_UNAVAILABLE })
  }
  return normalized
}

function preparedOrderResult(order: StoredOrder): PreparedBackgroundOrder {
  if (
    !ACTIVE_ORDER_STATUSES.includes(order.status as (typeof ACTIVE_ORDER_STATUSES)[number])
    || !order.reservationExpiresAt
    || order.currency !== COMMERCE_CURRENCY
  ) {
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
  }

  return {
    orderId: order.id,
    publicId: order.publicId,
    status: order.status as PreparedBackgroundOrder["status"],
    expiresAt: order.reservationExpiresAt.toISOString(),
    subtotalAmount: order.subtotalCents,
    currency: COMMERCE_CURRENCY,
    items: order.items.map((item) => {
      const isCollection = item.productType === COMMERCE_PRODUCT_BACKGROUND_COLLECTION
      const validProduct = isCollection
        ? item.productKey === BACKGROUND_COLLECTION_PRODUCT_KEY && Boolean(item.collectionOfferRevision)
        : item.productType === COMMERCE_PRODUCT_BACKGROUND && item.unitPriceCents === 100
      if (
        !validProduct
        || item.quantity !== 1
        || item.currency !== COMMERCE_CURRENCY
      ) {
        throw new CommerceError({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
      }
      return {
        productType: isCollection ? COMMERCE_PRODUCT_BACKGROUND_COLLECTION : COMMERCE_PRODUCT_BACKGROUND,
        productKey: item.productKey,
        displayName: item.displayName,
        unitAmount: item.unitPriceCents,
        quantity: 1,
        currency: COMMERCE_CURRENCY,
        ...(item.collectionOfferRevision ? { collectionOfferRevision: item.collectionOfferRevision } : {}),
      }
    }),
  }
}

async function loadStoredOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<StoredOrder | null> {
  return tx.commerceOrder.findUnique({
    where: { id: orderId },
    include: {
      items: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  }) as Promise<StoredOrder | null>
}

async function recordOrderEvent(
  tx: Prisma.TransactionClient,
  input: {
    userId: string
    orderId: string
    eventType: string
    fromState: string | null
    toState: string
    reasonCode?: string
  },
): Promise<void> {
  await tx.commerceEvent.create({
    data: {
      userId: input.userId,
      orderId: input.orderId,
      eventType: input.eventType,
      source: "commerce-order-service",
      reasonCode: input.reasonCode ?? null,
      aggregateType: "CommerceOrder",
      aggregateId: input.orderId,
      fromState: input.fromState,
      toState: input.toState,
      payload: {},
    },
  })
}

/**
 * Creates only the local immutable order snapshot and reservation.
 *
 * Stripe and all other network work intentionally happen after this short
 * serializable transaction in later checkout orchestration.
 */
async function prepareBackgroundOrderInTransaction(
  tx: Prisma.TransactionClient,
  input: Omit<PrepareBackgroundOrderInput, "prismaClient"> & { now: Date },
): Promise<PreparedBackgroundOrder> {
  // An explicit resume may use the exact owner's immutable collection snapshot
  // only. It never falls through to new-order preparation.
  if (input.resumeCollectionOrderId) {
    const stored = await loadStoredOrder(tx, input.resumeCollectionOrderId)
    if (
      !stored || stored.userId !== input.userId
      || !stored.reservationExpiresAt || stored.reservationExpiresAt <= input.now
      || stored.items.length !== 1
      || stored.items[0].productType !== COMMERCE_PRODUCT_BACKGROUND_COLLECTION
      || !stored.items[0].collectionBackgroundKeys?.length
    ) {
      throw new CommerceError({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
    }
    const prepared = preparedOrderResult(stored)
    const acceptedAt = (stored.legalAcceptance as { acceptedAt?: unknown } | null)?.acceptedAt
    if (typeof acceptedAt !== "string" || !Number.isFinite(Date.parse(acceptedAt)) || Date.parse(acceptedAt) > input.now.getTime()) {
      throw new CommerceError({ code: COMMERCE_ERROR_CODES.LEGAL_CONSENT_REQUIRED })
    }
    return {
      ...prepared,
      reservedCollection: {
        purchaseCountry: normalizedPurchaseCountry(stored.purchaseCountry),
        legalAcceptance: legalAcceptanceSnapshot(stored.legalAcceptance, new Date(acceptedAt)),
      },
    }
  }

  const reconciled = await reconcileCommerceCartInTransaction(tx, {
    userId: input.userId,
    now: input.now,
  })
  const active = reconciled.activeOrder ? await loadStoredOrder(tx, reconciled.activeOrder.id) : null
  const existing = active ? preparedOrderResult(active) : null
  const offer = input.collectionOffer
  // Match the cart used for the order before creating or resuming a payment reservation.
  if (input.reviewedCartScope !== undefined && (
    offer || (
      input.reviewedCartScope !== reviewedBackgroundCartScope(existing ?? reconciled.snapshot)
      && (!existing || input.reviewedCartScope !== reviewedBackgroundCartScope(existing, existing.orderId))
    )
  )) {
    if (!offer && active?.status === "AWAITING_PAYMENT" && active.stripeCheckoutSessionId === null
      && active.reservationExpiresAt && active.reservationExpiresAt <= input.now) {
      throw new ExpiredSessionlessReviewedReservation(active.id)
    }
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
  }
  if (existing) {
    // A retry can resume only the exact purchase that the buyer reviewed.
    if (existing.items[0]?.collectionOfferRevision !== offer?.revision) {
      throw new CommerceError({ code: COMMERCE_ERROR_CODES.RESERVED_CART })
    }
    return existing
  }
  if (!offer && reconciled.snapshot.items.length === 0) {
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.EMPTY_CART })
  }

  const purchaseCountry = normalizedPurchaseCountry(input.purchaseCountry)
  const legalAcceptance = legalAcceptanceSnapshot(input.legalAcceptance, input.now)
  const reservationExpiresAt = new Date(
    input.now.getTime() + CHECKOUT_RESERVATION_MINUTES * 60 * 1000,
  )
  const collectionBackgroundKeys = offer?.backgrounds.map(({ id }) => id)
  if (collectionBackgroundKeys && await tx.commerceOrderItem.findFirst({
    where: {
      userId: input.userId,
      productType: COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
      collectionBackgroundKeys: { equals: collectionBackgroundKeys },
      collectionAccessStatus: { in: ["ACTIVE", "REFUND_PENDING", "DISPUTE_SUSPENDED"] },
    },
    select: { id: true },
  })) {
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.ALREADY_OWNED })
  }
  const subtotalCents = offer?.unitAmount ?? reconciled.snapshot.subtotalAmount
  const order = await tx.commerceOrder.create({
    data: {
      userId: input.userId,
      status: "PREPARING",
      fulfillmentStatus: "PENDING",
      currency: COMMERCE_CURRENCY,
      subtotalCents,
      taxCents: 0,
      totalCents: subtotalCents,
      reservationExpiresAt,
      legalAcceptance: legalAcceptance as Prisma.InputJsonValue,
      purchaseCountry,
      returnPath: normalizeCommerceReturnPath(input.returnPath),
      items: {
        create: offer ? [{
          productType: COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
          productKey: BACKGROUND_COLLECTION_PRODUCT_KEY,
          displayName: "Permanent background collection",
          unitPriceCents: offer.unitAmount,
          quantity: 1,
          allocatedTaxCents: 0,
          lineTotalCents: offer.unitAmount,
          currency: offer.currency,
          fulfillmentAdapterVersion: BACKGROUND_COLLECTION_ADAPTER_VERSION,
          collectionOfferRevision: offer.revision,
          collectionBackgroundKeys,
        }] : reconciled.snapshot.items.map((product) => ({
          productType: product.productType,
          productKey: product.productKey,
          displayName: product.displayName,
          unitPriceCents: product.unitAmount,
          quantity: 1,
          allocatedTaxCents: 0,
          lineTotalCents: product.unitAmount,
          currency: product.currency,
          fulfillmentAdapterVersion: BACKGROUND_FULFILLMENT_ADAPTER_VERSION,
        })),
      },
    },
    include: {
      items: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  }) as StoredOrder

  await recordOrderEvent(tx, {
    userId: input.userId,
    orderId: order.id,
    eventType: "ORDER_PREPARED",
    fromState: null,
    toState: "PREPARING",
  })
  return preparedOrderResult(order)
}

function collectConstraintTokens(value: unknown, depth = 0): string[] {
  if (depth > 4) return []
  if (typeof value === "string") return [value]
  if (Array.isArray(value)) return value.flatMap((entry) => collectConstraintTokens(entry, depth + 1))
  if (!value || typeof value !== "object") return []
  return Object.values(value).flatMap((entry) => collectConstraintTokens(entry, depth + 1))
}

/** Recognizes only the final one-active-order guard, never unrelated unique failures. */
function isActiveOrderUniqueConflict(error: unknown): boolean {
  if (!error || typeof error !== "object" || (error as { code?: unknown }).code !== "P2002") {
    return false
  }
  const meta = (error as { meta?: unknown }).meta
  const modelName = meta && typeof meta === "object"
    ? (meta as { modelName?: unknown }).modelName
    : undefined
  const target = meta && typeof meta === "object"
    ? (meta as { target?: unknown }).target
    : undefined
  const tokens = collectConstraintTokens(meta)
  const exactUserTarget = Array.isArray(target)
    && target.length === 1
    && target[0] === "userId"
  return (modelName === undefined || modelName === "CommerceOrder")
    && (
      exactUserTarget
      || tokens.includes("CommerceOrder_one_active_per_user_key")
    )
}

export async function prepareBackgroundOrder(
  input: PrepareBackgroundOrderInput,
): Promise<PreparedBackgroundOrder> {
  const now = input.now ?? new Date()
  const operation = (tx: Prisma.TransactionClient) => prepareBackgroundOrderInTransaction(tx, {
    userId: input.userId,
    purchaseCountry: input.purchaseCountry,
    legalAcceptance: input.legalAcceptance,
    returnPath: input.returnPath,
    collectionOffer: input.collectionOffer,
    reviewedCartScope: input.reviewedCartScope,
    resumeCollectionOrderId: input.resumeCollectionOrderId,
    now,
  })

  if (!("$transaction" in input.prismaClient)) {
    try {
      return await operation(input.prismaClient)
    } catch (error) {
      throw publicPreparationError(error)
    }
  }

  try {
    return await runCommerceTransaction(input.prismaClient as PrismaClient, operation)
  } catch (error) {
    if (!isActiveOrderUniqueConflict(error)) {
      throw publicPreparationError(error)
    }
    try {
      // The winning transaction is now visible. Reconciliation returns that
      // active snapshot, or creates a fresh order if the conflicting row expired.
      return await runCommerceTransaction(input.prismaClient as PrismaClient, operation)
    } catch (recoveryError) {
      throw publicPreparationError(recoveryError)
    }
  }
}

export async function cancelPreparedOrder(input: {
  prismaClient: PrismaClientOrTransaction
  userId: string
  orderId: string
  now?: Date
}): Promise<PreparedOrderTransition> {
  const operation = async (tx: Prisma.TransactionClient): Promise<PreparedOrderTransition> => {
    const now = input.now ?? new Date()
    await reconcileCommerceCartInTransaction(tx, { userId: input.userId, now })
    const order = await loadStoredOrder(tx, input.orderId)
    if (!order || order.userId !== input.userId) {
      throw new CommerceError({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
    }
    if (order.status === "CANCELED" || order.status === "EXPIRED") {
      return { orderId: order.id, status: order.status }
    }
    if (order.status !== "PREPARING") {
      throw new CommerceError({ code: COMMERCE_ERROR_CODES.PAYMENT_PENDING })
    }

    const transition = await tx.commerceOrder.updateMany({
      where: {
        id: order.id,
        userId: input.userId,
        status: "PREPARING",
      },
      data: {
        status: "CANCELED",
        reservationExpiresAt: null,
        failureCode: "CUSTOMER_CANCELED",
      },
    })
    if (transition.count !== 1) {
      throw new CommerceError({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
    }
    await recordOrderEvent(tx, {
      userId: input.userId,
      orderId: order.id,
      eventType: "ORDER_CANCELED",
      fromState: "PREPARING",
      toState: "CANCELED",
      reasonCode: "CUSTOMER_CANCELED",
    })
    return { orderId: order.id, status: "CANCELED" }
  }

  try {
    if ("$transaction" in input.prismaClient) {
      return await runCommerceTransaction(input.prismaClient as PrismaClient, operation)
    }
    return await operation(input.prismaClient)
  } catch (error) {
    throw asPublicCommerceError(error)
  }
}

/**
 * Lazily expires due reservations with predicate updates so a concurrent
 * payment-state transition cannot be overwritten or revived.
 */
export async function expirePreparedOrders(input: {
  prismaClient: PrismaClientOrTransaction
  now?: Date
}): Promise<{ expiredOrderIds: string[] }> {
  const operation = async (tx: Prisma.TransactionClient) => {
    const now = input.now ?? new Date()
    return expirePreparingOrdersInTransaction(tx, { now })
  }

  try {
    if ("$transaction" in input.prismaClient) {
      return await runCommerceTransaction(input.prismaClient as PrismaClient, operation)
    }
    return await operation(input.prismaClient)
  } catch (error) {
    throw asPublicCommerceError(error)
  }
}
