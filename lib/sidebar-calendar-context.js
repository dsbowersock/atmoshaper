// @ts-check

import { createAsyncKeyedTtlCache } from "./async-ttl-cache.js"
import { calendarAccessForMember, calendarRequestLocationWhere, calendarWaitlistLocationWhere, hasCalendarLocations } from "./calendar-location-permissions.js"
import { emptySidebarCalendarContext } from "./sidebar-calendar-contract.js"
export { emptySidebarCalendarContext } from "./sidebar-calendar-contract.js"

const SIDEBAR_CALENDAR_CONTEXT_CACHE_TTL_MS = 60_000

/**
 * @typedef {{ id: string, name: string }} SidebarPractice
 * @typedef {{ id: string, label: string }} SidebarTherapist
 * @typedef {{
 *   practice: SidebarPractice | null,
 *   therapists: SidebarTherapist[],
 *   canManageAvailability: boolean,
 *   pendingAppointmentRequestCount: number,
 *   openWaitlistEntryCount: number,
 * }} SidebarCalendarContext
 */

/**
 * Account ids are opaque cache/database keys. Reject surrounding whitespace
 * rather than silently remapping a session to a different owner key.
 *
 * @param {unknown} value
 * @returns {value is string}
 */
export function isCanonicalSidebarCalendarOwnerId(value) {
  return typeof value === "string" && value.length > 0 && value === value.trim()
}

/** Revalidate the selected practice and permission revision before serving cached counts.
 * @param {string} userId
 */
async function readSidebarCalendarMembership(userId) {
  if (!(await isCalendarReady())) {
    return null
  }

  try {
    const prisma = await getPrismaClient()
    const membership = await prisma.practiceMembership.findFirst({
      where: {
        userId,
        role: {
          in: ["OWNER", "THERAPIST", "STAFF"],
        },
      },
      include: {
        practice: {
          select: {
            id: true,
            name: true,
            calendarRoleDefaults: true,
            calendarAccessRevision: true,
          },
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })

    return membership ? { prisma, membership } : null
  } catch (error) {
    console.error("Failed to authorize sidebar calendar context", { userId, error })
    return null
  }
}

/**
 * @param {NonNullable<Awaited<ReturnType<typeof readSidebarCalendarMembership>>>} context
 * @returns {Promise<SidebarCalendarContext>}
 */
async function loadSidebarCalendarContext({ prisma, membership }) {
  const { userId } = membership
  const { view } = calendarAccessForMember(membership)
  try {
    const [therapistMemberships, pendingAppointmentRequestCount, openWaitlistEntryCount] = await Promise.all([
      hasCalendarLocations(view) ? prisma.practiceMembership.findMany({
        where: {
          practiceId: membership.practiceId,
          role: {
            in: ["OWNER", "THERAPIST"],
          },
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              profile: {
                select: {
                  displayName: true,
                  therapistName: true,
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      }) : [],
      prisma.appointment.count({
        where: {
          practiceId: membership.practiceId,
          status: "REQUESTED",
          ...calendarRequestLocationWhere(view),
          ...(membership.role === "THERAPIST" ? { therapistId: userId } : {}),
        },
      }),
      prisma.bookingWaitlistEntry.count({
        where: {
          practiceId: membership.practiceId,
          status: "OPEN",
          ...calendarWaitlistLocationWhere(view, membership.practiceId),
        },
      }),
    ])

    return {
      practice: { id: membership.practice.id, name: membership.practice.name },
      therapists: therapistMemberships.map((therapistMembership) => {
        const user = therapistMembership.user
        const label = user.profile?.therapistName
          ?? user.profile?.displayName
          ?? user.name
          ?? user.email
          ?? "Practitioner"

        return {
          id: user.id,
          label,
        }
      }),
      canManageAvailability: view.unassigned && (membership.role === "OWNER" || membership.role === "THERAPIST"),
      pendingAppointmentRequestCount,
      openWaitlistEntryCount,
    }
  } catch (error) {
    console.error("Failed to load sidebar calendar context", { userId, error })
    return emptySidebarCalendarContext
  }
}

const sidebarCalendarContextCache = createAsyncKeyedTtlCache({
  ttlMs: SIDEBAR_CALENDAR_CONTEXT_CACHE_TTL_MS,
  /** @param {string} key */
  load: async (key) => {
    const [userId, membershipId, role, revision] = JSON.parse(key)
    const context = await readSidebarCalendarMembership(userId)
    if (!context || context.membership.id !== membershipId || context.membership.role !== role
      || context.membership.practice.calendarAccessRevision !== revision) return emptySidebarCalendarContext
    return loadSidebarCalendarContext(context)
  },
})

/**
 * @param {string | undefined} userId
 * @returns {Promise<SidebarCalendarContext>}
 */
export async function getSidebarCalendarContext(userId) {
  if (!isCanonicalSidebarCalendarOwnerId(userId)) {
    return emptySidebarCalendarContext
  }

  const context = await readSidebarCalendarMembership(userId)
  if (!context) return emptySidebarCalendarContext
  const { membership } = context
  const key = JSON.stringify([userId, membership.id, membership.role, membership.practice.calendarAccessRevision])
  return sidebarCalendarContextCache.get(key)
}

/**
 * @param {string | null | undefined} userId
 */
export function clearSidebarCalendarContextCache(userId) {
  if (!isCanonicalSidebarCalendarOwnerId(userId)) {
    return
  }

  // This invalidation is infrequent and account changes can move the primary workspace.
  sidebarCalendarContextCache.clear()
}

/**
 * @param {unknown} pathname
 */
export function shouldLoadSidebarCalendarContext(pathname) {
  const path = String(pathname ?? "")

  return path === "/" || path.startsWith("/")
}

async function isCalendarReady() {
  const calendarReadinessModule = await import("@/lib/calendar-readiness")
  return calendarReadinessModule.isCalendarDatabaseReady()
}

async function getPrismaClient() {
  const prismaModule = await import("@/lib/prisma")
  return prismaModule.prisma
}
