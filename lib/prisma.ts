import { PrismaClient } from "@prisma/client"
import { neonConfig } from "@neondatabase/serverless"
import { PrismaNeon } from "@prisma/adapter-neon"
import ws from "ws"
import { isBrowserQaDatabaseTargetAuthorized } from "../scripts/assert-browser-qa-database-target.mjs"

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

neonConfig.webSocketConstructor = ws

let prismaClient: PrismaClient | undefined
const NEON_HOST_SUFFIX = ".neon.tech"
const NEON_POOLED_HOST_MARKER = "-pooler."

type DatabaseUrlValidationOptions = {
  nodeEnv?: string
}

/**
 * Validates the runtime Prisma URL without echoing the candidate value. In
 * production, Neon runtime traffic must use the pooled host; direct Neon URLs
 * remain reserved for migrations, exports, and other one-off maintenance work.
 */
export function validatePrismaDatabaseUrl(value: string | undefined, options: DatabaseUrlValidationOptions = {}) {
  const trimmedValue = value?.trim()

  if (!trimmedValue) {
    throw new Error("DATABASE_URL is required. Use the pooled Neon connection string for Prisma Client.")
  }

  let url: URL

  try {
    url = new URL(trimmedValue)
  } catch {
    throw new Error("DATABASE_URL must be a valid postgres:// or postgresql:// URL. Check the Vercel Production DATABASE_URL value.")
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use the postgres:// or postgresql:// protocol. Check the Vercel Production DATABASE_URL value.")
  }

  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV
  if (nodeEnv === "production" && url.hostname.endsWith(NEON_HOST_SUFFIX) && !url.hostname.includes(NEON_POOLED_HOST_MARKER)) {
    throw new Error("Production DATABASE_URL must use the Neon pooled host (-pooler) for Prisma Client. Use DIRECT_URL or DATABASE_URL_UNPOOLED for migrations and maintenance scripts.")
  }

  return trimmedValue
}

function databaseUrl() {
  return validatePrismaDatabaseUrl(process.env.DATABASE_URL)
}

function createPrismaClient() {
  if (process.env.NEXT_PUBLIC_ATMOSHAPER_BROWSER_QA === "1" && process.env.ATMO_TRANSFERRED_APPROVAL_LOOPBACK === "1") {
    // The Browser QA fixture emulates Neon's transport on loopback only.
    if (!isBrowserQaDatabaseTargetAuthorized() || databaseUrl() !== "postgresql://handoff_qa:handoff_qa@127.0.0.1:35432/handoff_qa") {
      throw new Error("Transferred approval Browser QA requires its exact disposable loopback database.")
    }
    neonConfig.useSecureWebSocket = false
    neonConfig.pipelineConnect = false
    neonConfig.wsProxy = (host, port) => {
      if (host !== "127.0.0.1" || port !== 35432) throw new Error("Transferred approval Browser QA proxy is loopback-only.")
      return "127.0.0.1:35433/"
    }
  }
  const adapter = new PrismaNeon({ connectionString: databaseUrl() })

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  })
}

function getPrismaClient() {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma
  }

  prismaClient ??= createPrismaClient()

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prismaClient
  }

  return prismaClient
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getPrismaClient()
    const value = Reflect.get(client, property, client)

    return typeof value === "function" ? value.bind(client) : value
  },
  set(_target, property, value) {
    return Reflect.set(getPrismaClient(), property, value)
  },
  has(_target, property) {
    return property in getPrismaClient()
  },
  ownKeys() {
    return Reflect.ownKeys(getPrismaClient())
  },
  getOwnPropertyDescriptor(_target, property) {
    const descriptor = Reflect.getOwnPropertyDescriptor(getPrismaClient(), property)

    if (descriptor) {
      descriptor.configurable = true
    }

    return descriptor
  },
})
