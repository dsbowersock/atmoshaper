import { randomUUID, createHash } from "node:crypto"
import type { Prisma, PrismaClient } from "@prisma/client"
import { COMMERCE_PRODUCT_BACKGROUND_COLLECTION } from "./constants.js"
import { runCommerceTransaction } from "./transactions.ts"

type ProcessorRefundRequest = {
  paymentIntentId: string
  amountCents: number
  currency: string
  idempotencyKey: string
  metadata: { orderId: string; refundId: string }
}

type ProcessorRefundResult = {
  id: string
  status?: string | null
  amount?: number
  currency?: string
  payment_intent?: unknown
  metadata?: Record<string, string> | null
  failure_reason?: string | null
}

type InitiateRefundInput = {
  prismaClient: PrismaClient
  orderId: string
  orderItemIds: string[]
  actorId: string
  reasonCode: string
  createProcessorRefund: (request: ProcessorRefundRequest) => Promise<ProcessorRefundResult>
}

type RefundableItem = {
  id: string
  productType?: string
  collectionAccessStatus?: string | null
  orderId: string
  lineTotalCents: number
  currency: string
  refundItems: Array<{
    refund?: {
      id?: string
      orderId?: string
      paymentId?: string
      stripeRefundId?: string
      status?: string
      amountCents?: number
      currency?: string
      reasonCode?: string | null
      items?: Array<{ orderItemId: string; amountCents: number }>
    }
    amountCents?: number
  }>
  ownership: { id: string; source: string; status: string } | null
}

function isCollectionItem(item: { productType?: string } | null | undefined) {
  return item?.productType === COMMERCE_PRODUCT_BACKGROUND_COLLECTION
}

/** A collection is refundable as one purchased line covering its frozen manifest. */
export function hasActivePurchasedAccess(item: {
  productType?: string
  collectionAccessStatus?: string | null
  ownership: { source: string; status: string } | null
}) {
  return isCollectionItem(item) ? item.collectionAccessStatus === "ACTIVE"
    : item.ownership?.source === "PURCHASE" && item.ownership.status === "ACTIVE"
}

type RefundOrder = {
  id: string
  userId: string
  status: string
  currency: string
  items: RefundableItem[]
  payments: Array<{
    id: string
    status: string
    stripePaymentIntentId: string
    amountCents: number
    currency: string
  }>
}

function eventPayloadHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function assertRefundSelection(order: RefundOrder | null, orderItemIds: string[]) {
  if (!order || order.status !== "PAID" && order.status !== "PARTIALLY_REFUNDED") {
    throw new Error("A paid commerce order is required.")
  }
  if (orderItemIds.length === 0 || new Set(orderItemIds).size !== orderItemIds.length) {
    throw new Error("Select distinct refundable order items.")
  }

  const selected = orderItemIds.map((id) => order.items.find((item) => item.id === id))
  if (selected.some((item) => !item)) {
    throw new Error("Select distinct refundable order items from this order.")
  }
  for (const item of selected as RefundableItem[]) {
    const blocked = item.refundItems.some((entry) => ["PENDING", "SUCCEEDED"].includes(entry.refund?.status ?? ""))
    if (
      item.orderId !== order.id
      || item.currency !== order.currency
      || item.lineTotalCents <= 0
      || blocked
      || !hasActivePurchasedAccess(item)
    ) {
      throw new Error("Select distinct refundable order items from this order.")
    }
  }

  const items = selected as RefundableItem[]
  const amountCents = items.reduce((total, item) => total + item.lineTotalCents, 0)
  const payment = order.payments.find((candidate) => (
    candidate.status === "SUCCEEDED"
    || candidate.status === "PARTIALLY_REFUNDED"
  ))
  if (!payment || payment.currency !== order.currency || amountCents > payment.amountCents) {
    throw new Error("Refund amount exceeds the selected refundable order-item total.")
  }
  return { items, amountCents, payment }
}

function pendingRefundReplay(order: RefundOrder | null, orderItemIds: string[], reasonCode: string) {
  if (!order || orderItemIds.length === 0 || new Set(orderItemIds).size !== orderItemIds.length) return null
  const selected = orderItemIds.map((id) => order.items.find((item) => item.id === id))
  if (selected.some((item) => !item)) return null
  const expectedIds = [...orderItemIds].sort()
  for (const entry of selected[0]!.refundItems) {
    const refund = entry.refund
    if (
      !refund?.id
      || refund.status !== "PENDING"
      || refund.orderId !== order.id
      || refund.reasonCode !== reasonCode
      || refund.stripeRefundId !== `pending:${refund.id}`
    ) continue
    const refundItemIds = (refund.items ?? []).map((item) => item.orderItemId).sort()
    if (refundItemIds.length !== expectedIds.length || refundItemIds.some((id, index) => id !== expectedIds[index])) continue
    const payment = order.payments.find((candidate) => candidate.id === refund.paymentId)
    if (!payment || payment.stripePaymentIntentId.length === 0) continue
    return {
      refundId: refund.id,
      orderId: order.id,
      userId: order.userId,
      paymentIntentId: payment.stripePaymentIntentId,
      amountCents: refund.amountCents!,
      currency: refund.currency!,
      replayed: true,
    }
  }
  return null
}

/**
 * Stages an exact-item refund before making the processor call. The stable local
 * refund ID is the Stripe idempotency boundary; ambiguous network outcomes stay
 * pending so reconciliation can bind the processor object without a second refund.
 */
export async function initiateBackgroundRefund(input: InitiateRefundInput) {
  const localRefundId = randomUUID()
  const placeholder = `pending:${localRefundId}`
  const prepared = await runCommerceTransaction(input.prismaClient, async (tx) => {
    const order = await tx.commerceOrder.findUnique({
      where: { id: input.orderId },
      include: {
        payments: true,
        items: {
          include: {
            ownership: true,
            refundItems: { include: { refund: { include: { items: true } } } },
          },
        },
      },
    }) as RefundOrder | null
    const replay = pendingRefundReplay(order, input.orderItemIds, input.reasonCode)
    if (replay) return replay
    const selection = assertRefundSelection(order, input.orderItemIds)
    const refund = await tx.commerceRefund.create({
      data: {
        id: localRefundId,
        orderId: order!.id,
        paymentId: selection.payment.id,
        stripeRefundId: placeholder,
        status: "PENDING",
        amountCents: selection.amountCents,
        currency: order!.currency,
        reasonCode: input.reasonCode,
        items: {
          create: selection.items.map((item) => ({
            orderItemId: item.id,
            quantity: 1,
            amountCents: item.lineTotalCents,
          })),
        },
      },
      include: { items: true },
    })

    for (const item of selection.items) {
      const changed = isCollectionItem(item)
        ? await tx.commerceOrderItem.updateMany({
            where: { id: item.id, collectionAccessStatus: "ACTIVE" },
            data: { collectionAccessStatus: "REFUND_PENDING" },
          })
        : await tx.backgroundOwnership.updateMany({
            where: { id: item.ownership!.id, source: "PURCHASE", status: "ACTIVE" },
            data: { status: "REFUND_PENDING", statusChangedAt: new Date() },
          })
      if (changed.count !== 1) throw new Error("Refund ownership transition conflicted.")
    }
    await tx.commerceEvent.create({
      data: {
        userId: order!.userId,
        orderId: order!.id,
        eventType: "BACKGROUND_REFUND_INITIATED",
        source: "admin",
        actorType: "USER",
        actorId: input.actorId,
        reasonCode: input.reasonCode,
        aggregateType: "CommerceRefund",
        aggregateId: refund.id,
        fromState: null,
        toState: "PENDING",
        payload: { orderItemIds: selection.items.map((item) => item.id), amountCents: selection.amountCents },
      },
    })
    return {
      refundId: refund.id,
      orderId: order!.id,
      userId: order!.userId,
      paymentIntentId: selection.payment.stripePaymentIntentId,
      amountCents: selection.amountCents,
      currency: order!.currency,
      replayed: false,
    }
  })

  const resumed = await resumePendingBackgroundRefund({
    prismaClient: input.prismaClient,
    refundId: prepared.refundId,
    createProcessorRefund: input.createProcessorRefund,
  })
  return { ...resumed, changed: resumed.changed || !prepared.replayed }
}

type StoredRefundForResume = {
  id: string
  orderId: string
  paymentId: string
  stripeRefundId: string
  status: string
  amountCents: number
  currency: string
  reasonCode: string | null
  order: { id: string; userId: string }
  payment: {
    id: string
    amountCents: number
    currency: string
    stripePaymentIntentId: string
    refunds?: Array<{ id: string; status: string; amountCents: number }>
    disputes?: Array<{ status: string }>
  }
  items: Array<{
    orderItemId: string
    amountCents: number
    orderItem: { productType?: string; ownership: { id: string; source: string; status: string } | null }
  }>
}

function resumableRefundEvidence(refund: StoredRefundForResume | null) {
  if (!refund || refund.status !== "PENDING") {
    throw new Error("A pending commerce refund is required.")
  }
  const itemTotal = refund.items.reduce((total, item) => total + item.amountCents, 0)
  if (
    itemTotal !== refund.amountCents
    || refund.amountCents <= 0
    || refund.currency !== refund.payment.currency
    || refund.amountCents > refund.payment.amountCents
  ) {
    throw new Error("Pending refund evidence requires reconciliation.")
  }
  return refund
}

function processorRefundStatus(status: string | null | undefined) {
  if (status === "succeeded") return "SUCCEEDED"
  if (status === "failed" || status === "canceled") return "FAILED"
  return "PENDING"
}

export type PaymentDisputeProjection = {
  status: "OPEN" | "WON" | "LOST"
  disputeId: string | null
}

/**
 * Collapses every dispute on one payment into the ownership projection that
 * must currently win. The selected internal ID is stable and contains no
 * processor data.
 */
export function derivePaymentDisputeProjection(
  disputes: ReadonlyArray<{ id?: string; status: string }>,
): PaymentDisputeProjection | null {
  const status = disputes.some((dispute) => dispute.status === "LOST")
    ? "LOST"
    : disputes.some((dispute) => dispute.status === "OPEN")
      ? "OPEN"
      : disputes.length > 0 && disputes.every((dispute) => dispute.status === "WON")
        ? "WON"
        : null
  if (!status) return null
  const disputeId = disputes
    .filter((dispute) => dispute.status === status && typeof dispute.id === "string")
    .map((dispute) => dispute.id as string)
    .sort((left, right) => left.localeCompare(right))[0] ?? null
  return { status, disputeId }
}

/**
 * Resumes one locally pending refund with its original Stripe idempotency key.
 * The processor call is deliberately between two short database transactions.
 */
export async function resumePendingBackgroundRefund(input: {
  prismaClient: PrismaClient
  refundId: string
  createProcessorRefund: (request: ProcessorRefundRequest) => Promise<ProcessorRefundResult>
}) {
  const prepared = await runCommerceTransaction(input.prismaClient, async (tx) => {
    const refund = await tx.commerceRefund.findUnique({
      where: { id: input.refundId },
      include: {
        order: true,
        payment: { include: { refunds: true, disputes: true } },
        items: { include: { orderItem: { include: { ownership: true } } } },
      },
    }) as StoredRefundForResume | null
    return resumableRefundEvidence(refund)
  })

  let processorRefund: ProcessorRefundResult
  try {
    processorRefund = await input.createProcessorRefund({
      paymentIntentId: prepared.payment.stripePaymentIntentId,
      amountCents: prepared.amountCents,
      currency: prepared.currency,
      idempotencyKey: `background-refund:${prepared.id}`,
      metadata: { orderId: prepared.orderId, refundId: prepared.id },
    })
  } catch {
    return {
      refundId: prepared.id,
      processorRefundId: null,
      amountCents: prepared.amountCents,
      status: "PENDING",
      changed: false,
      reconciliationRequired: true,
    }
  }

  return runCommerceTransaction(input.prismaClient, async (tx) => {
    const current = resumableRefundEvidence(await tx.commerceRefund.findUnique({
      where: { id: prepared.id },
      include: {
        order: true,
        payment: { include: { refunds: true, disputes: true } },
        items: { include: { orderItem: { include: { ownership: true } } } },
      },
    }) as StoredRefundForResume | null)
    const expectedMetadata = processorRefund.metadata
    const evidenceMatches = (
      processorRefund.id
      && processorRefund.amount === current.amountCents
      && processorRefund.currency?.toLowerCase() === current.currency
      && stripeObjectId(processorRefund.payment_intent) === current.payment.stripePaymentIntentId
      && expectedMetadata?.orderId === current.orderId
      && expectedMetadata?.refundId === current.id
    )
    const isPlaceholder = current.stripeRefundId === `pending:${current.id}`
    if (!evidenceMatches || (!isPlaceholder && current.stripeRefundId !== processorRefund.id)) {
      return {
        refundId: current.id,
        processorRefundId: null,
        amountCents: current.amountCents,
        status: "PENDING",
        changed: false,
        reconciliationRequired: true,
      }
    }

    const now = new Date()
    if (isPlaceholder) {
      await tx.commerceRefund.update({
        where: { id: current.id },
        data: { stripeRefundId: processorRefund.id },
      })
      await tx.commerceEvent.create({
        data: {
          userId: current.order.userId,
          orderId: current.orderId,
          eventType: "BACKGROUND_REFUND_PROCESSOR_BOUND",
          source: "stripe-api",
          aggregateType: "CommerceRefund",
          aggregateId: current.id,
          fromState: "PENDING",
          toState: "PENDING",
          payload: { payloadHash: eventPayloadHash({ processorRefundId: processorRefund.id }) },
        },
      })
    }

    const targetStatus = processorRefundStatus(processorRefund.status)
    if (targetStatus === "PENDING") {
      return {
        refundId: current.id,
        processorRefundId: processorRefund.id,
        amountCents: current.amountCents,
        status: "PENDING",
        changed: isPlaceholder,
        reconciliationRequired: false,
      }
    }

    const statusChanged = await tx.commerceRefund.updateMany({
      where: { id: current.id, status: "PENDING" },
      data: {
        status: targetStatus,
        processedAt: now,
        failureCode: targetStatus === "FAILED" ? safeFailureCode(processorRefund.failure_reason) : null,
      },
    })
    if (statusChanged.count !== 1) {
      return { changed: false, status: "PENDING", refundId: current.id }
    }

    const ownershipIds = current.items
      .map((item) => item.orderItem.ownership?.id)
      .filter((id): id is string => typeof id === "string")
    const disputeProjection = derivePaymentDisputeProjection(current.payment.disputes ?? [])
    const failedStatus = disputeProjection?.status === "LOST"
      ? "DISPUTE_REVOKED"
      : disputeProjection?.status === "OPEN"
        ? "DISPUTE_SUSPENDED"
        : "ACTIVE"
    await tx.backgroundOwnership.updateMany({
      where: {
        id: { in: ownershipIds },
        source: "PURCHASE",
        status: targetStatus === "SUCCEEDED"
          ? { in: ["REFUND_PENDING", "DISPUTE_SUSPENDED"] }
          : "REFUND_PENDING",
      },
      data: {
        status: targetStatus === "SUCCEEDED" ? "REFUND_REVOKED" : failedStatus,
        statusChangedAt: now,
      },
    })
    const collectionOrderItemIds = current.items.filter((item) => isCollectionItem(item.orderItem)).map((item) => item.orderItemId)
    if (collectionOrderItemIds.length > 0) {
      await tx.commerceOrderItem.updateMany({
        where: {
          id: { in: collectionOrderItemIds },
          collectionAccessStatus: targetStatus === "SUCCEEDED"
            ? { in: ["REFUND_PENDING", "DISPUTE_SUSPENDED"] }
            : "REFUND_PENDING",
        },
        data: { collectionAccessStatus: targetStatus === "SUCCEEDED" ? "REFUND_REVOKED" : failedStatus },
      })
    }

    if (targetStatus === "SUCCEEDED") {
      const otherSucceeded = (current.payment.refunds ?? [])
        .filter((refund) => refund.id !== current.id && refund.status === "SUCCEEDED")
        .reduce((total, refund) => total + refund.amountCents, 0)
      const aggregateStatus = otherSucceeded + current.amountCents >= current.payment.amountCents
        ? "REFUNDED"
        : "PARTIALLY_REFUNDED"
      await tx.commercePayment.update({ where: { id: current.paymentId }, data: { status: aggregateStatus } })
      await tx.commerceOrder.update({ where: { id: current.orderId }, data: { status: aggregateStatus } })
    }
    await tx.commerceEvent.create({
      data: {
        userId: current.order.userId,
        orderId: current.orderId,
        eventType: targetStatus === "SUCCEEDED" ? "BACKGROUND_REFUND_SUCCEEDED" : "BACKGROUND_REFUND_FAILED",
        source: "stripe-api",
        reasonCode: targetStatus === "FAILED" ? safeFailureCode(processorRefund.failure_reason) : current.reasonCode,
        aggregateType: "CommerceRefund",
        aggregateId: current.id,
        fromState: "PENDING",
        toState: targetStatus,
        payload: {},
      },
    })
    return {
      refundId: current.id,
      processorRefundId: processorRefund.id,
      amountCents: current.amountCents,
      status: targetStatus,
      changed: true,
      reconciliationRequired: false,
    }
  })
}

type StripeRefundLike = {
  id?: string
  status?: string | null
  amount?: number
  currency?: string
  payment_intent?: unknown
  failure_reason?: string | null
  metadata?: Record<string, string> | null
}

type RefundWebhookInput = {
  prismaClient: PrismaClient
  eventId: string
  eventType: string
  processorCreatedAt?: Date | number
  refund: StripeRefundLike
}

function processorTimestamp(value: Date | number | undefined): string | null {
  const date = value instanceof Date
    ? value
    : typeof value === "number"
      ? new Date(value > 10_000_000_000 ? value : value * 1000)
      : null
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function safeFailureCode(value: unknown): string | null {
  return typeof value === "string" && /^[a-z0-9_]{1,80}$/i.test(value) ? value : null
}

function stripeObjectId(value: unknown): string {
  if (typeof value === "string") return value
  if (value && typeof value === "object" && "id" in value) {
    return typeof (value as { id?: unknown }).id === "string" ? (value as { id: string }).id : ""
  }
  return ""
}

async function createReceipt(
  tx: Prisma.TransactionClient,
  input: { eventId: string; eventType: string; userId?: string; orderId?: string; payloadHash: string },
) {
  return tx.commerceWebhookReceipt.create({
    data: {
      userId: input.userId ?? null,
      orderId: input.orderId ?? null,
      provider: "stripe",
      providerEventId: input.eventId,
      eventType: input.eventType,
      payloadHash: input.payloadHash,
    },
  })
}

/** Records an unbound processor reversal using identifiers and a digest only. */
export async function recordUnknownStripeReversal(input: {
  prismaClient: PrismaClient
  eventId: string
  eventType: string
  processorObjectId: string
}) {
  return runCommerceTransaction(input.prismaClient, async (tx) => {
    const existing = await tx.commerceWebhookReceipt.findUnique({
      where: { provider_providerEventId: { provider: "stripe", providerEventId: input.eventId } },
    })
    if (existing) return { changed: false, status: "UNKNOWN_PAYMENT" }
    const receipt = await createReceipt(tx, {
      eventId: input.eventId,
      eventType: input.eventType,
      payloadHash: eventPayloadHash({ processorObjectId: input.processorObjectId }),
    })
    await tx.commerceWebhookReceipt.update({
      where: { id: receipt.id },
      data: { processedAt: new Date(), failureCode: "COMMERCE_PAYMENT_NOT_FOUND" },
    })
    return { changed: true, status: "UNKNOWN_PAYMENT" }
  })
}

/** Applies a Stripe refund event using both event and refund IDs as replay boundaries. */
export async function applyStripeRefundEvent(input: RefundWebhookInput) {
  return runCommerceTransaction(input.prismaClient, async (tx) => {
    const existingReceipt = await tx.commerceWebhookReceipt.findUnique({
      where: { provider_providerEventId: { provider: "stripe", providerEventId: input.eventId } },
    })
    if (existingReceipt) return { changed: false, status: "REPLAYED" }

    const processorRefundId = typeof input.refund.id === "string" ? input.refund.id : ""
    let stored = processorRefundId
      ? await tx.commerceRefund.findUnique({
          where: { stripeRefundId: processorRefundId },
          include: {
            order: true,
            payment: { include: { refunds: true, disputes: true } },
            items: { include: { orderItem: { include: { ownership: true } } } },
          },
        })
      : null
    let boundFromPending = false
    const metadataRefundId = input.refund.metadata?.refundId ?? ""
    if (!stored && processorRefundId && metadataRefundId) {
      const pending = await tx.commerceRefund.findUnique({
        where: { id: metadataRefundId },
        include: {
          order: true,
          payment: { include: { refunds: true, disputes: true } },
          items: { include: { orderItem: { include: { ownership: true } } } },
        },
      })
      if (
        pending
        && pending.stripeRefundId.startsWith("pending:")
        && input.refund.metadata?.orderId === pending.orderId
      ) {
        stored = { ...pending, stripeRefundId: processorRefundId }
        boundFromPending = true
      }
    }
    if (!stored) {
      const receipt = await createReceipt(tx, {
        eventId: input.eventId,
        eventType: input.eventType,
        payloadHash: eventPayloadHash({ processorRefundId }),
      })
      await tx.commerceWebhookReceipt.update({
        where: { id: receipt.id },
        data: { processedAt: new Date(), failureCode: "COMMERCE_REFUND_NOT_FOUND" },
      })
      return { changed: false, status: "UNKNOWN_REFUND" }
    }

    const receipt = await createReceipt(tx, {
      eventId: input.eventId,
      eventType: input.eventType,
      userId: stored.order.userId,
      orderId: stored.orderId,
      payloadHash: eventPayloadHash({
        processorRefundId,
        status: input.refund.status,
        amount: input.refund.amount,
        currency: input.refund.currency,
      }),
    })
    const amountMatches = input.refund.amount === stored.amountCents
      && input.refund.currency?.toLowerCase() === stored.currency
    const paymentMatches = stripeObjectId(input.refund.payment_intent)
      === stored.payment.stripePaymentIntentId
    const targetStatus = input.refund.status === "succeeded"
      ? "SUCCEEDED"
      : input.refund.status === "failed" || input.refund.status === "canceled"
        ? "FAILED"
        : "PENDING"

    if (!paymentMatches) {
      await tx.commerceWebhookReceipt.update({
        where: { id: receipt.id },
        data: { processedAt: new Date(), failureCode: "REFUND_PAYMENT_MISMATCH" },
      })
      return { changed: false, status: stored.status, userId: stored.order.userId }
    }
    if (!amountMatches) {
      await tx.commerceWebhookReceipt.update({
        where: { id: receipt.id },
        data: { processedAt: new Date(), failureCode: "REFUND_EVIDENCE_MISMATCH" },
      })
      return { changed: false, status: stored.status, userId: stored.order.userId }
    }
    if (boundFromPending) {
      await tx.commerceRefund.update({
        where: { id: stored.id },
        data: { stripeRefundId: processorRefundId },
      })
    }
    if (targetStatus === "PENDING" || stored.status !== "PENDING") {
      await tx.commerceWebhookReceipt.update({ where: { id: receipt.id }, data: { processedAt: new Date() } })
      return { changed: false, status: stored.status, userId: stored.order.userId }
    }

    const now = new Date()
    const changed = await tx.commerceRefund.updateMany({
      where: { id: stored.id, status: "PENDING" },
      data: {
        status: targetStatus,
        processedAt: now,
        failureCode: targetStatus === "FAILED" ? safeFailureCode(input.refund.failure_reason) : null,
      },
    })
    if (changed.count !== 1) {
      await tx.commerceWebhookReceipt.update({ where: { id: receipt.id }, data: { processedAt: now } })
      return { changed: false, status: stored.status, userId: stored.order.userId }
    }

    const ownershipIds = stored.items
      .map((item: { orderItem?: { ownership?: { id?: string } | null } }) => item.orderItem?.ownership?.id)
      .filter((id: unknown): id is string => typeof id === "string")
    const disputeProjection = derivePaymentDisputeProjection(stored.payment.disputes ?? [])
    const failedRestoreStatus = disputeProjection?.status === "LOST"
      ? "DISPUTE_REVOKED"
      : disputeProjection?.status === "OPEN"
        ? "DISPUTE_SUSPENDED"
        : "ACTIVE"
    await tx.backgroundOwnership.updateMany({
      where: {
        id: { in: ownershipIds },
        source: "PURCHASE",
        status: "REFUND_PENDING",
      },
      data: {
        status: targetStatus === "SUCCEEDED" ? "REFUND_REVOKED" : failedRestoreStatus,
        statusChangedAt: now,
      },
    })
    const collectionOrderItemIds = stored.items.filter((item) => isCollectionItem(item.orderItem)).map((item) => item.orderItemId)
    if (collectionOrderItemIds.length > 0) {
      await tx.commerceOrderItem.updateMany({
        where: {
          id: { in: collectionOrderItemIds },
          collectionAccessStatus: targetStatus === "SUCCEEDED"
            ? { in: ["REFUND_PENDING", "DISPUTE_SUSPENDED"] }
            : "REFUND_PENDING",
        },
        data: { collectionAccessStatus: targetStatus === "SUCCEEDED" ? "REFUND_REVOKED" : failedRestoreStatus },
      })
    }

    if (targetStatus === "SUCCEEDED") {
      const otherSucceeded = (stored.payment.refunds ?? [])
        .filter((refund: { id: string; status: string }) => refund.id !== stored.id && refund.status === "SUCCEEDED")
        .reduce((total: number, refund: { amountCents: number }) => total + refund.amountCents, 0)
      const totalRefunded = otherSucceeded + stored.amountCents
      const aggregateStatus = totalRefunded >= stored.payment.amountCents ? "REFUNDED" : "PARTIALLY_REFUNDED"
      await tx.commercePayment.update({ where: { id: stored.paymentId }, data: { status: aggregateStatus } })
      await tx.commerceOrder.update({ where: { id: stored.orderId }, data: { status: aggregateStatus } })
    }

    await tx.commerceEvent.create({
      data: {
        userId: stored.order.userId,
        orderId: stored.orderId,
        eventType: targetStatus === "SUCCEEDED" ? "BACKGROUND_REFUND_SUCCEEDED" : "BACKGROUND_REFUND_FAILED",
        source: "stripe-webhook",
        reasonCode: targetStatus === "FAILED" ? safeFailureCode(input.refund.failure_reason) : stored.reasonCode,
        aggregateType: "CommerceRefund",
        aggregateId: stored.id,
        fromState: stored.status,
        toState: targetStatus,
        payload: {
          ...(processorTimestamp(input.processorCreatedAt)
            ? { processorEventCreatedAt: processorTimestamp(input.processorCreatedAt) }
            : {}),
        },
      },
    })
    await tx.commerceWebhookReceipt.update({ where: { id: receipt.id }, data: { processedAt: now } })
    return {
      changed: true,
      status: targetStatus,
      refundId: stored.id,
      userId: stored.order.userId,
      processorBound: boundFromPending,
    }
  })
}

type StripeDisputeLike = {
  id?: string
  status?: string | null
  amount?: number
  currency?: string
  reason?: string | null
}

/**
 * Applies Stripe's dispute state to only purchase ownerships fulfilled by the
 * resolved local payment. Processor time prevents older events from reopening
 * or overwriting a newer closed dispute.
 */
export async function applyStripeDisputeEvent(input: {
  prismaClient: PrismaClient
  eventId: string
  eventType: string
  processorCreatedAt?: Date | number
  paymentIntentId: string
  dispute: StripeDisputeLike
}) {
  return runCommerceTransaction(input.prismaClient, async (tx) => {
    const replay = await tx.commerceWebhookReceipt.findUnique({
      where: { provider_providerEventId: { provider: "stripe", providerEventId: input.eventId } },
    })
    if (replay) return { changed: false, status: "REPLAYED" }

    const payment = input.paymentIntentId
      ? await tx.commercePayment.findUnique({
          where: { stripePaymentIntentId: input.paymentIntentId },
          include: { order: { include: { items: { include: { ownership: true } } } } },
        })
      : null
    const processorDisputeId = typeof input.dispute.id === "string" ? input.dispute.id : ""
    if (!payment) {
      const receipt = await createReceipt(tx, {
        eventId: input.eventId,
        eventType: input.eventType,
        payloadHash: eventPayloadHash({ processorDisputeId }),
      })
      await tx.commerceWebhookReceipt.update({
        where: { id: receipt.id },
        data: { processedAt: new Date(), failureCode: "COMMERCE_PAYMENT_NOT_FOUND" },
      })
      return { changed: false, status: "UNKNOWN_PAYMENT" }
    }

    const receipt = await createReceipt(tx, {
      eventId: input.eventId,
      eventType: input.eventType,
      userId: payment.order.userId,
      orderId: payment.orderId,
      payloadHash: eventPayloadHash({
        processorDisputeId,
        status: input.dispute.status,
        amount: input.dispute.amount,
        currency: input.dispute.currency,
      }),
    })
    const now = new Date()
    const disputeAmount = input.dispute.amount
    if (
      !processorDisputeId
      || !Number.isInteger(disputeAmount)
      || disputeAmount! <= 0
      || disputeAmount! > payment.amountCents
      || input.dispute.currency?.toLowerCase() !== payment.currency
    ) {
      await tx.commerceWebhookReceipt.update({
        where: { id: receipt.id },
        data: { processedAt: now, failureCode: "DISPUTE_EVIDENCE_MISMATCH" },
      })
      return { changed: false, status: "EVIDENCE_MISMATCH" }
    }

    const targetStatus = ["won", "warning_closed", "prevented"].includes(input.dispute.status ?? "")
      ? "WON"
      : input.dispute.status === "lost"
        ? "LOST"
        : "OPEN"
    const processorDate = (() => {
      const timestamp = processorTimestamp(input.processorCreatedAt)
      return timestamp ? new Date(timestamp) : now
    })()
    const existing = await tx.commerceDispute.findUnique({
      where: { stripeDisputeId: processorDisputeId },
    })
    if (existing && existing.amountCents !== disputeAmount) {
      await tx.commerceWebhookReceipt.update({
        where: { id: receipt.id },
        data: { processedAt: now, failureCode: "DISPUTE_EVIDENCE_MISMATCH" },
      })
      return { changed: false, status: existing.status }
    }
    const existingFinal = existing && existing.status !== "OPEN"
    const existingTime = existing?.closedAt ?? existing?.openedAt ?? existing?.createdAt
    const existingTimeMs = existingTime instanceof Date ? existingTime.getTime() : Number.NaN
    const processorTimeMs = processorDate.getTime()
    const older = Number.isFinite(existingTimeMs) && existingTimeMs > processorTimeMs
    const equal = Number.isFinite(existingTimeMs) && existingTimeMs === processorTimeMs
    const equalTerminalUpgrade = existing?.status === "OPEN" && targetStatus !== "OPEN"
    if (
      existing
      // Terminal processor decisions are immutable; timestamps order only OPEN transitions.
      && (existingFinal || older || (equal && !equalTerminalUpgrade))
    ) {
      await tx.commerceWebhookReceipt.update({ where: { id: receipt.id }, data: { processedAt: now } })
      return { changed: false, status: existing.status }
    }

    const reasonCode = safeFailureCode(input.dispute.reason)
    const dispute = existing
      ? await (async () => {
          const updated = await tx.commerceDispute.updateMany({
            where: { id: existing.id },
            data: {
              status: targetStatus,
              reasonCode,
              ...(targetStatus === "OPEN"
                ? { openedAt: processorDate, closedAt: null }
                : { closedAt: processorDate }),
            },
          })
          return updated.count === 1 ? { ...existing, status: targetStatus } : existing
        })()
      : await tx.commerceDispute.create({
          data: {
            paymentId: payment.id,
            stripeDisputeId: processorDisputeId,
            status: targetStatus,
            amountCents: disputeAmount!,
            currency: input.dispute.currency!.toLowerCase(),
            reasonCode,
            openedAt: processorDate,
            closedAt: targetStatus === "OPEN" ? null : processorDate,
          },
        })

    const paymentDisputeProjection = derivePaymentDisputeProjection(
      await tx.commerceDispute.findMany({
        where: { paymentId: payment.id },
        select: { id: true, status: true },
      }),
    )
    if (!paymentDisputeProjection) throw new Error("A payment dispute projection is required.")

    const orderItemIds = payment.order.items.map((item: { id: string }) => item.id)
    const collectionOrderItemIds = payment.order.items.filter(isCollectionItem).map((item) => item.id)
    if (collectionOrderItemIds.length > 0) {
      const fromStatus = paymentDisputeProjection.status === "OPEN"
        ? ["ACTIVE"] as const
        : paymentDisputeProjection.status === "WON"
          ? ["DISPUTE_SUSPENDED"] as const
          : ["ACTIVE", "DISPUTE_SUSPENDED", "REFUND_PENDING"] as const
      const status = {
        OPEN: "DISPUTE_SUSPENDED",
        WON: "ACTIVE",
        LOST: "DISPUTE_REVOKED",
      } as const
      await tx.commerceOrderItem.updateMany({
        where: { id: { in: collectionOrderItemIds }, collectionAccessStatus: { in: [...fromStatus] } },
        data: { collectionAccessStatus: status[paymentDisputeProjection.status] },
      })
    }
    if (paymentDisputeProjection.status === "OPEN") {
      await tx.backgroundOwnership.updateMany({
        where: {
          sourceOrderItemId: { in: orderItemIds },
          source: "PURCHASE",
          status: "ACTIVE",
        },
        data: { status: "DISPUTE_SUSPENDED", statusChangedAt: now },
      })
    } else if (paymentDisputeProjection.status === "WON") {
      await tx.backgroundOwnership.updateMany({
        where: {
          sourceOrderItemId: { in: orderItemIds },
          source: "PURCHASE",
          status: "DISPUTE_SUSPENDED",
        },
        data: { status: "ACTIVE", statusChangedAt: now },
      })
    } else {
      await tx.backgroundOwnership.updateMany({
        where: {
          sourceOrderItemId: { in: orderItemIds },
          source: "PURCHASE",
          status: { in: ["ACTIVE", "DISPUTE_SUSPENDED", "REFUND_PENDING"] },
        },
        data: { status: "DISPUTE_REVOKED", statusChangedAt: now },
      })
    }

    await tx.commerceEvent.create({
      data: {
        userId: payment.order.userId,
        orderId: payment.orderId,
        eventType: `BACKGROUND_DISPUTE_${targetStatus}`,
        source: "stripe-webhook",
        reasonCode,
        aggregateType: "CommerceDispute",
        aggregateId: dispute.id,
        fromState: existing?.status ?? null,
        toState: targetStatus,
        payload: {
          processorEventCreatedAt: processorDate.toISOString(),
          paymentDisputeStatus: paymentDisputeProjection.status,
        },
      },
    })
    await tx.commerceWebhookReceipt.update({ where: { id: receipt.id }, data: { processedAt: now } })
    return {
      changed: true,
      status: targetStatus,
      paymentDisputeStatus: paymentDisputeProjection.status,
      disputeId: dispute.id,
      userId: payment.order.userId,
    }
  })
}

type RetirementTransition = "RETIRED" | "LEGAL_REFUND_OVERRIDE" | "BECAME_FREE"

/**
 * Applies one ownership-specific catalog retirement. Free conversion preserves
 * history, while a legal cash-refund decision deliberately defers to the exact-
 * item refund lifecycle and issues no replacement credit.
 */
export async function transitionRetiredBackgroundOwnership(input: {
  prismaClient: PrismaClient
  userId: string
  backgroundKey: string
  transition: RetirementTransition
  reasonCode: string
}) {
  if (input.transition !== "RETIRED") {
    return {
      changed: false,
      status: input.transition,
      requiresRefund: input.transition === "LEGAL_REFUND_OVERRIDE",
    }
  }

  return runCommerceTransaction(input.prismaClient, async (tx) => {
    const { userId, backgroundKey } = input
    // All collection orders covering a background share one replacement boundary.
    // Keep the original individual-ownership namespace for existing receipts.
    const collectionKey = `background-credit:collection-retirement:${eventPayloadHash([userId, backgroundKey])}`
    if (await tx.backgroundCreditEntry.findUnique({ where: { idempotencyKey: collectionKey } })) {
      return { changed: false, status: "RETIRED", requiresRefund: false }
    }
    const ownership = await tx.backgroundOwnership.findUnique({
      where: { userId_backgroundKey: { userId, backgroundKey } },
    })
    const individualKey = ownership && `background-credit:retirement-replacement:${ownership.id}`
    if (individualKey) {
      const existingEntry = await tx.backgroundCreditEntry.findUnique({ where: { idempotencyKey: individualKey } })
      if (ownership.status === "RETIRED" && existingEntry) {
        return { changed: false, status: "RETIRED", requiresRefund: false }
      }
      if (ownership.status === "RETIRED" || existingEntry) throw new Error("Retirement ownership requires reconciliation.")
    }
    const collection = ownership?.status === "ACTIVE" ? null : await tx.commerceOrderItem.findFirst({
      where: {
        userId, productType: COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
        collectionAccessStatus: "ACTIVE", collectionBackgroundKeys: { has: backgroundKey },
      },
      orderBy: [{ fulfilledAt: "asc" }, { id: "asc" }],
      select: { id: true, orderId: true },
    })
    const sourceId = collection?.id ?? ownership?.id
    const idempotencyKey = collection ? collectionKey : individualKey
    if (!sourceId || !idempotencyKey) return { changed: false, status: "UNOWNED", requiresRefund: false }
    if (!collection && ownership?.status !== "ACTIVE") {
      throw new Error("Retirement ownership requires reconciliation.")
    }

    const wallet = await tx.backgroundCreditWallet.findUnique({ where: { userId } }) ?? (collection
      ? await tx.backgroundCreditWallet.upsert({ where: { userId }, create: { userId }, update: {} })
      : null)
    if (!wallet) throw new Error("Retirement credit wallet requires reconciliation.")
    if (!collection && ownership) {
      const ownershipChanged = await tx.backgroundOwnership.updateMany({
        where: { id: ownership.id, status: "ACTIVE" },
        data: { status: "RETIRED", statusChangedAt: new Date() },
      })
      if (ownershipChanged.count !== 1) throw new Error("Retirement ownership transition conflicted.")
    }

    const walletChanged = await tx.backgroundCreditWallet.updateMany({
      where: { id: wallet.id, version: wallet.version },
      data: { balance: { increment: 1 }, version: { increment: 1 } },
    })
    if (walletChanged.count !== 1) throw new Error("Retirement credit transition conflicted.")

    await tx.backgroundCreditEntry.create({
      data: {
        walletId: wallet.id,
        userId,
        type: "RETIREMENT_REPLACEMENT",
        delta: 1,
        balanceAfter: wallet.balance + 1,
        idempotencyKey,
        sourceOrderItemId: collection?.id ?? ownership?.sourceOrderItemId,
        reasonCode: input.reasonCode,
      },
    })
    await tx.commerceEvent.create({
      data: {
        userId,
        orderId: collection?.orderId,
        eventType: collection ? "BACKGROUND_COLLECTION_ITEM_RETIRED" : "BACKGROUND_OWNERSHIP_RETIRED",
        source: "catalog-retirement",
        reasonCode: input.reasonCode,
        aggregateType: collection ? "CommerceOrderItem" : "BackgroundOwnership",
        aggregateId: sourceId,
        fromState: "ACTIVE",
        toState: "RETIRED",
        payload: collection ? { backgroundKey, replacementCredits: 1 } : { replacementCredits: 1 },
      },
    })
    return { changed: true, status: "RETIRED", requiresRefund: false, creditBalance: wallet.balance + 1 }
  })
}

type ReconciliationIssue = {
  code: string
  orderId: string
  paymentId?: string
  refundId?: string
  disputeId?: string
  ownershipId?: string
  collectionOrderItemId?: string
}

const REPAIR_TRANSITIONS: Record<string, { from: string[]; to: string }> = {
  REFUND_OWNERSHIP_NOT_REVOKED: {
    from: ["ACTIVE", "REFUND_PENDING", "DISPUTE_SUSPENDED"],
    to: "REFUND_REVOKED",
  },
  FAILED_REFUND_OWNERSHIP_NOT_RESTORED: { from: ["REFUND_PENDING"], to: "ACTIVE" },
  PENDING_REFUND_OWNERSHIP_NOT_SUSPENDED: { from: ["ACTIVE"], to: "REFUND_PENDING" },
  OPEN_DISPUTE_OWNERSHIP_NOT_SUSPENDED: { from: ["ACTIVE"], to: "DISPUTE_SUSPENDED" },
  WON_DISPUTE_OWNERSHIP_NOT_RESTORED: { from: ["DISPUTE_SUSPENDED"], to: "ACTIVE" },
  LOST_DISPUTE_OWNERSHIP_NOT_REVOKED: {
    from: ["ACTIVE", "DISPUTE_SUSPENDED", "REFUND_PENDING"],
    to: "DISPUTE_REVOKED",
  },
}

/** Repairs one previously reported deterministic ownership projection drift. */
export async function repairCommerceReversalIssue(input: {
  prismaClient: PrismaClient
  issue: ReconciliationIssue
}) {
  const configuredTransition = REPAIR_TRANSITIONS[input.issue.code]
  if (!configuredTransition) return { changed: false, status: "UNSUPPORTED" }
  const transition = { ...configuredTransition, from: [...configuredTransition.from] }

  return runCommerceTransaction(input.prismaClient, async (tx) => {
    const { collectionOrderItemId, ownershipId, orderId, refundId, disputeId } = input.issue
    const isRefund = input.issue.code.includes("REFUND_")
    if (Boolean(collectionOrderItemId) === Boolean(ownershipId)
      || (isRefund ? !refundId || disputeId : !disputeId || refundId)) {
      return { changed: false, status: "STALE" }
    }
    const collection = collectionOrderItemId ? await tx.commerceOrderItem.findUnique({
      where: { id: collectionOrderItemId, orderId, productType: COMMERCE_PRODUCT_BACKGROUND_COLLECTION },
      include: { order: { select: { userId: true } }, refundItems: { include: { refund: true } } },
    }) : null
    const ownership = ownershipId ? await tx.backgroundOwnership.findUnique({
      where: { id: ownershipId },
      include: { sourceOrderItem: true },
    }) : null
    const source = collection?.collectionAccessStatus ? {
      id: collection.id, userId: collection.order.userId, status: collection.collectionAccessStatus,
      orderItemId: collection.id, aggregateType: "CommerceOrderItem",
    } : ownership?.source === "PURCHASE" && ownership.sourceOrderItem?.orderId === orderId ? {
      id: ownership.id, userId: ownership.userId, status: ownership.status,
      orderItemId: ownership.sourceOrderItemId, aggregateType: "BackgroundOwnership",
    } : null
    if (!source) return { changed: false, status: "STALE" }

    // A newer exact refund can own this same collection's suspended state.
    const hasOtherActiveRefund = collection?.refundItems.some(({ refund }) =>
      refund.id !== refundId && (refund.status === "PENDING" || refund.status === "SUCCEEDED"))

    if (input.issue.refundId) {
      const refund = await tx.commerceRefund.findUnique({
        where: { id: input.issue.refundId },
        include: { items: true, payment: { include: { disputes: true } } },
      })
      const expectedStatus = input.issue.code.startsWith("REFUND_OWNERSHIP")
        ? "SUCCEEDED"
        : input.issue.code.startsWith("FAILED_REFUND")
          ? "FAILED"
          : "PENDING"
      if (
        !refund
        || refund.orderId !== input.issue.orderId
        || refund.paymentId !== input.issue.paymentId
        || refund.status !== expectedStatus
        || !refund.items.some((item) => item.orderItemId === source.orderItemId)
      ) {
        return { changed: false, status: "STALE" }
      }
      const disputeProjection = derivePaymentDisputeProjection(refund.payment.disputes)
      if (collection && expectedStatus === "SUCCEEDED" && disputeProjection?.status === "LOST") {
        return { changed: false, status: "STALE" }
      }
      if (input.issue.code === "FAILED_REFUND_OWNERSHIP_NOT_RESTORED") {
        if (hasOtherActiveRefund) return { changed: false, status: "STALE" }
        if (disputeProjection?.status === "LOST") {
          transition.to = "DISPUTE_REVOKED"
        } else if (disputeProjection?.status === "OPEN") {
          transition.to = "DISPUTE_SUSPENDED"
        }
      }
    }
    if (input.issue.disputeId) {
      const payment = input.issue.paymentId
        ? await tx.commercePayment.findUnique({
            where: { id: input.issue.paymentId },
            include: { disputes: true },
          })
        : null
      const dispute = payment?.disputes.find((candidate) => candidate.id === input.issue.disputeId)
      const expectedStatus = input.issue.code.startsWith("OPEN_")
        ? "OPEN"
        : input.issue.code.startsWith("WON_")
          ? "WON"
          : "LOST"
      if (
        !payment
        || payment.orderId !== input.issue.orderId
        || !dispute
        || dispute.status !== expectedStatus
      ) {
        return { changed: false, status: "STALE" }
      }
      const disputeProjection = derivePaymentDisputeProjection(payment.disputes)
      if (!disputeProjection) return { changed: false, status: "STALE" }
      if (disputeProjection.status === "LOST") {
        transition.from = ["ACTIVE", "DISPUTE_SUSPENDED", "REFUND_PENDING"]
        transition.to = "DISPUTE_REVOKED"
      } else if (disputeProjection.status === "OPEN") {
        transition.from = ["ACTIVE"]
        transition.to = "DISPUTE_SUSPENDED"
      } else {
        if (hasOtherActiveRefund) return { changed: false, status: "STALE" }
        transition.from = ["DISPUTE_SUSPENDED"]
        transition.to = "ACTIVE"
      }
    }

    const changed = collection ? await tx.commerceOrderItem.updateMany({
      where: { id: source.id, orderId, productType: COMMERCE_PRODUCT_BACKGROUND_COLLECTION,
        collectionAccessStatus: { in: transition.from as never[] } },
      data: { collectionAccessStatus: transition.to as never },
    }) : await tx.backgroundOwnership.updateMany({
      where: { id: source.id, source: "PURCHASE", status: { in: transition.from as never[] } },
      data: { status: transition.to as never, statusChangedAt: new Date() },
    })
    if (changed.count !== 1) return { changed: false, status: "STALE" }
    await tx.commerceEvent.create({
      data: {
        userId: source.userId,
        orderId: input.issue.orderId,
        eventType: "COMMERCE_REVERSAL_RECONCILED",
        source: "commerce-reconcile",
        reasonCode: input.issue.code,
        aggregateType: source.aggregateType,
        aggregateId: source.id,
        fromState: source.status,
        toState: transition.to,
        payload: {
          ...(input.issue.refundId ? { refundId: input.issue.refundId } : {}),
          ...(input.issue.disputeId ? { disputeId: input.issue.disputeId } : {}),
        },
      },
    })
    return { changed: true, status: transition.to }
  })
}
