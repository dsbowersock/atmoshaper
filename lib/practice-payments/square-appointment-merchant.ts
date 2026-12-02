import "server-only"
import { randomBytes } from "node:crypto"
import type { Prisma, PracticeSquareMerchant } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { squareAuthorizationUrl } from "./square-appointment-contract"
import { canStartAppointmentPilotPayment } from "@/lib/practice-payments/pilot-access"
import {
  decryptSquareToken, exchangeSquareToken, SQUARE_CALLBACK_PATH, squareReadyLocations, verifySquareToken,
  type SquareConfig,
} from "./square-appointment-provider"

const OWNER = "OWNER"
const emptyOAuth = { oauthState: null, oauthOwnerId: null, oauthExpiresAt: null, oauthClaimedAt: null, oauthCardReserve: false }

/** Match the lock order used by appointment creation, reception grants and departure. */
export async function lockSquarePractices(tx: Prisma.TransactionClient, practiceId: string, merchantPracticeId = practiceId) {
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${practiceId}, ${merchantPracticeId}) ORDER BY id FOR NO KEY UPDATE`
}

export function currentSquareOwner(tx: Prisma.TransactionClient, practiceId: string, userId: string) {
  return tx.practiceMembership.findFirst({
    where: { practiceId, userId, role: OWNER }, select: { id: true },
  })
}

function matchingApp(merchant: PracticeSquareMerchant, config: SquareConfig) {
  return merchant.mode === config.mode && merchant.applicationId === config.applicationId
}

/** Resolve a seller-only token and refresh it under the caller's practice lock. */
export async function authorizedSquareSeller(tx: Prisma.TransactionClient, merchant: PracticeSquareMerchant, config: SquareConfig) {
  if (!merchant.merchantId || !merchant.encryptedAccessToken || !merchant.encryptedRefreshToken || merchant.revokedAt
    || !matchingApp(merchant, config)) throw new Error("Square seller authorization is unavailable.")
  let encrypted = merchant.encryptedAccessToken
  if (!merchant.tokenExpiresAt || merchant.tokenExpiresAt.getTime() <= Date.now() + 60_000) {
    const renewed = await exchangeSquareToken(config, { refreshToken: decryptSquareToken(config, merchant.encryptedRefreshToken) })
    if (renewed.merchantId !== merchant.merchantId) throw new Error("Square did not verify the original seller.")
    await tx.practiceSquareMerchant.update({ where: { practiceId: merchant.practiceId }, data: renewed })
    return decryptSquareToken(config, renewed.encryptedAccessToken)
  }
  encrypted = decryptSquareToken(config, encrypted)
  await verifySquareToken(config, encrypted, merchant.merchantId)
  return encrypted
}

export async function startSquareOAuth(config: SquareConfig, practiceId: string, userId: string, cardReserve = false) {
  if (!canStartAppointmentPilotPayment("owner", userId, practiceId)) throw new Error("Square setup is unavailable.")
  if (cardReserve && !config.cardReserveEnabled) throw new Error("Square card reserve is unavailable.")
  const state = randomBytes(32).toString("base64url")
  const includeCardReserve = await prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, practiceId)
    if (!await currentSquareOwner(tx, practiceId, userId)) throw new Error("Square setup is unavailable.")
    const current = await tx.practiceSquareMerchant.findUnique({ where: { practiceId } })
    if (current && !matchingApp(current, config)) throw new Error("The original Square application is unavailable.")
    // Preserve an already authorized capability when repairing the original connection.
    const keepCardReserve = cardReserve || current?.cardReserveAuthorized === true
    const pending = { oauthState: state, oauthOwnerId: userId, oauthExpiresAt: new Date(Date.now() + 15 * 60_000), oauthClaimedAt: null, oauthCardReserve: keepCardReserve }
    await tx.practiceSquareMerchant.upsert({ where: { practiceId }, update: pending,
      create: { practiceId, mode: config.mode, applicationId: config.applicationId, ...pending } })
    return keepCardReserve
  })
  return squareAuthorizationUrl(config, state, SQUARE_CALLBACK_PATH, includeCardReserve)
}

export function squareOAuthInput(url: string) {
  const params = new URL(url).searchParams
  const states = params.getAll("state")
  const codes = params.getAll("code")
  const errors = params.getAll("error")
  if (states.length !== 1 || !/^[a-zA-Z0-9_-]{43}$/.test(states[0])) return null
  if (errors.length === 1 && errors[0] === "access_denied" && !codes.length) return { state: states[0], code: null }
  if (errors.length || codes.length !== 1 || !/^[\x21-\x7e]{1,512}$/.test(codes[0])) return null
  return { state: states[0], code: codes[0] }
}

/** Commit the state claim before the permission-bound exchange can consume the code. */
export async function finishSquareOAuth(config: SquareConfig, userId: string, input: NonNullable<ReturnType<typeof squareOAuthInput>>) {
  const where = { oauthState: input.state, oauthOwnerId: userId, mode: config.mode, applicationId: config.applicationId }
  const pending = await prisma.practiceSquareMerchant.findFirst({ where, select: { practiceId: true } })
  if (!pending || !canStartAppointmentPilotPayment("owner", userId, pending.practiceId)) return null
  const { practiceId } = pending
  const claimed = await prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, practiceId)
    if (!await currentSquareOwner(tx, practiceId, userId)) return false
    return (await tx.practiceSquareMerchant.updateMany({
      where: { ...where, practiceId, oauthClaimedAt: null, oauthExpiresAt: { gt: new Date() } },
      data: input.code ? { oauthClaimedAt: new Date() } : emptyOAuth,
    })).count === 1
  })
  if (!claimed || !input.code) return claimed ? { practiceId, status: "declined" } : null
  const code = input.code
  const status = await prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, practiceId)
    const current = await tx.practiceSquareMerchant.findFirst({ where: { ...where, practiceId, oauthClaimedAt: { not: null }, oauthExpiresAt: { gt: new Date() } } })
    if (!current || !await currentSquareOwner(tx, practiceId, userId)) return "unavailable"
    const tokens = await exchangeSquareToken(config, { code })
    if (current.merchantId && current.merchantId !== tokens.merchantId) return "different-seller"
    if ((current.oauthCardReserve || current.cardReserveAuthorized) && !tokens.cardReserveAuthorized) return "unavailable"
    await tx.practiceSquareMerchant.update({ where: { practiceId },
      data: { ...emptyOAuth, ...tokens, authorizedAt: new Date(), revokedAt: null } })
    return "connected"
  }, { timeout: 20_000 }).catch(() => "unavailable")
  return { practiceId, status }
}

export async function squareLocationChoices(config: SquareConfig, practiceId: string, userId: string) {
  if (!canStartAppointmentPilotPayment("owner", userId, practiceId)) return []
  return prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, practiceId)
    if (!await currentSquareOwner(tx, practiceId, userId)) return []
    const merchant = await tx.practiceSquareMerchant.findUnique({ where: { practiceId } })
    if (!merchant?.merchantId) return []
    const token = await authorizedSquareSeller(tx, merchant, config)
    return squareReadyLocations(config, token, merchant.merchantId)
  }, { timeout: 25_000 })
}

export async function setSquareLocation(config: SquareConfig, practiceId: string, userId: string,
  input: { id: string; sellerName: string; locationName: string }) {
  if (!canStartAppointmentPilotPayment("owner", userId, practiceId)) return false
  return prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, practiceId)
    if (!await currentSquareOwner(tx, practiceId, userId)) return false
    const merchant = await tx.practiceSquareMerchant.findUnique({ where: { practiceId } })
    if (!merchant?.merchantId || (merchant.locationId && merchant.locationId !== input.id)) return false
    const token = await authorizedSquareSeller(tx, merchant, config)
    const match = (await squareReadyLocations(config, token, merchant.merchantId))
      .find((location) => location.id === input.id && location.locationName === input.locationName
        && location.sellerName === input.sellerName)
    if (!match) return false
    await tx.practiceSquareMerchant.update({ where: { practiceId }, data: {
      locationId: match.id, locationName: match.locationName, sellerName: match.sellerName, confirmedById: userId,
      collectionEnabled: merchant.locationId ? merchant.collectionEnabled : true,
    } })
    return true
  }, { timeout: 25_000 })
}

/** Verify the owner-attested seller terms against the exact location before a new dispatch. */
export async function verifySquareCollection(tx: Prisma.TransactionClient, merchant: PracticeSquareMerchant, config: SquareConfig) {
  const { locationId, sellerName, locationName, merchantId, confirmedById } = merchant
  if (!locationId || !sellerName || !locationName || !merchantId || !merchant.collectionEnabled
    || !confirmedById || !await currentSquareOwner(tx, merchant.practiceId, confirmedById)) {
    throw new Error("Square collection is unavailable.")
  }
  const token = await authorizedSquareSeller(tx, merchant, config)
  const locations = await squareReadyLocations(config, token, merchantId)
  if (!locations.some((location) => location.id === locationId && location.sellerName === sellerName
    && location.locationName === locationName)) throw new Error("Square could not verify the original seller location.")
  return token
}
