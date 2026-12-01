import { fileURLToPath } from "node:url"
import { resolve } from "node:path"
import {
  resumePendingBackgroundRefund,
} from "../lib/commerce/reversal-service.ts"
import { collectCommerceReconciliationIssues as inspectCommerceReconciliation } from "../lib/commerce/admin-service.ts"
import { getStripeClient } from "../lib/stripe-billing.js"

const DEFAULT_RECONCILIATION_BATCH_SIZE = 100

/** Derives identifier-only drift findings from a commerce snapshot. */
export function collectCommerceReconciliationIssues(orders) {
  return inspectCommerceReconciliation(orders, { reportUnresolvedRefunds: true })
}

/** Reads by default; repair may only resume an idempotent unresolved refund. */
export async function runCommerceReconciliation({
  prismaClient,
  repair = false,
  batchSize = DEFAULT_RECONCILIATION_BATCH_SIZE,
  resumeRefund = (refundId) => resumePendingBackgroundRefund({
    prismaClient,
    refundId,
    createProcessorRefund: async (request) => getStripeClient().refunds.create({
      payment_intent: request.paymentIntentId,
      amount: request.amountCents,
      metadata: request.metadata,
    }, { idempotencyKey: request.idempotencyKey }),
  }),
}) {
  if (!Number.isInteger(batchSize) || batchSize <= 0) {
    throw new Error("batchSize must be a positive integer.")
  }

  const issues = []
  let repaired = 0
  let cursor
  while (true) {
    const orders = await prismaClient.commerceOrder.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: batchSize,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        items: { include: { ownership: true } },
        payments: { include: { disputes: true } },
        refunds: {
          include: { items: { include: { orderItem: { include: { ownership: true } } } } },
        },
      },
    })
    if (orders.length === 0) break

    const pageIssues = collectCommerceReconciliationIssues(orders)
    issues.push(...pageIssues)
    if (repair) {
      for (const finding of pageIssues) {
        if (finding.code !== "PENDING_REFUND_PROCESSOR_UNRESOLVED") continue
        const result = await resumeRefund(finding.refundId)
        if (result?.changed) repaired += 1
      }
    }
    if (orders.length < batchSize) break
    cursor = orders.at(-1).id
  }
  return { mode: repair ? "repair" : "read-only", issues, repaired }
}

async function main() {
  const { prisma } = await import("../lib/prisma.ts")
  const repair = process.argv.includes("--repair")
  const report = await runCommerceReconciliation({ prismaClient: prisma, repair })
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main()
}
