import { normalizeRoleAssignments, normalizeRoles } from "./account-permissions.js"
import { ATMOSPHERE_PUBLIC_LABELS } from "./atmosphere/public-labels.js"
import { FEATURE_KEYS, hasFeature } from "./membership.js"
import { PUBLIC_PRODUCT_IDENTITY } from "./public-product-identity.js"

const allAudiences = ["anonymous", "signed-in", "student", "therapist", "practice", "client", "admin"]
const accountNavigationAudiences = ["signed-in", "student", "therapist", "practice", "client", "admin"]
const calendarOperatorRoles = ["OWNER", "THERAPIST", "STAFF"]
const calendarProviderRoles = ["OWNER", "THERAPIST"]

/**
 * @typedef {"anonymous" | "signed-in" | "student" | "therapist" | "practice" | "client" | "admin"} NavigationAudience
 * @typedef {"anonymous" | "signed-in"} NavigationAuthState
 * @typedef {"USER" | "STUDENT" | "LICENSED_THERAPIST" | "CLIENT" | "EDITOR" | "ANATOMY_ADMIN" | "ANATOMY_REVIEWER" | "ANATOMY_EDITOR" | "ADMIN"} NavigationAccountRole
 * @typedef {"OWNER" | "THERAPIST" | "STAFF"} NavigationPracticeRole
 * @typedef {{ role: NavigationAccountRole | string, status?: string }} NavigationRoleAssignment
 * @typedef {{ practiceId?: string, role: NavigationPracticeRole | string }} NavigationPracticeRoleAssignment
 * @typedef {Record<string, boolean>} NavigationCapabilities
 * @typedef {Object} NavigationRoute
 * @property {string} id
 * @property {string} href
 * @property {string} label
 * @property {string} icon
 * @property {NavigationAudience[]} audiences
 * @property {boolean} visibleInSidebar
 * @property {string} groupId
 * @property {NavigationAuthState} [auth]
 * @property {NavigationAccountRole[]} [accountRoles]
 * @property {NavigationAccountRole[]} [hiddenForAccountRoles]
 * @property {string[]} [hiddenForAccountRolesUnlessFeature]
 * @property {NavigationPracticeRole[]} [practiceRoles]
 * @property {string[]} [featureKeys]
 * @property {keyof NavigationCapabilities} [capability]
 *
 * @typedef {Object} NavigationGroup
 * @property {string} id
 * @property {string} label
 * @property {NavigationRoute[]} routes
 *
 * @typedef {Object} NavigationContext
 * @property {NavigationAuthState} [authState]
 * @property {(NavigationAccountRole | string)[]} [accountRoles]
 * @property {NavigationRoleAssignment[]} [roleAssignments]
 * @property {string[]} [featureKeys]
 * @property {NavigationCapabilities} [capabilities]
 * @property {(NavigationPracticeRole | string | NavigationPracticeRoleAssignment)[]} [practiceRoles]
 *
 * @typedef {Object} ResolvedNavigation
 * @property {NavigationGroup[]} primaryNavigationGroups
 * @property {NavigationRoute[]} secondaryNavigationRoutes
 * @property {NavigationRoute[]} accountMenuRoutes
 * @property {NavigationRoute[]} calendarSidebarActions
 * @property {NavigationRoute[]} calendarMenuActions
 */

/** @type {NavigationGroup[]} */
export const navigationGroups = [
  {
    id: "home",
    label: "Home",
    routes: [
      {
        id: "home",
        href: "/",
        label: "Home",
        icon: "Home",
        audiences: allAudiences,
        visibleInSidebar: false,
        groupId: "home",
      },
    ],
  },
  {
    id: "atmosphere",
    label: ATMOSPHERE_PUBLIC_LABELS.name,
    routes: [
      {
        id: "music", href: "/music", label: "Music", icon: "Radio",
        audiences: allAudiences, visibleInSidebar: true, groupId: "atmosphere",
      },
      {
        id: "clock", href: "/clock", label: "Clock & timer", icon: "Clock",
        audiences: allAudiences, visibleInSidebar: true, groupId: "atmosphere",
      },
      {
        id: "chimer",
        href: "/chimer",
        label: "Chimer",
        icon: "Timer",
        audiences: allAudiences,
        visibleInSidebar: false,
        groupId: "atmosphere",
      },
      {
        id: "wellness-breathing", href: "/wellness/breathing", label: "Breathing guide", icon: "Wind",
        audiences: allAudiences, visibleInSidebar: true, groupId: "atmosphere",
      },
    ],
  },
  {
    id: "wellness", label: "My Wellness",
    routes: [
      {
        id: "wellness", href: "/wellness", label: "Wellness", icon: "HeartPulse",
        audiences: allAudiences, visibleInSidebar: true, groupId: "wellness",
      },
      {
        id: "personal-calendar", href: "/calendar/personal", label: "My Calendar", icon: "CalendarDays",
        audiences: allAudiences, visibleInSidebar: true, groupId: "wellness",
      },
    ],
  },
  {
    id: "practice", label: "My Practice",
    routes: [
      {
        id: "business-planner",
        href: "/tools/business-planner",
        label: "Business Planner",
        icon: "BriefcaseBusiness",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "practice",
      },
      {
        id: "business-income-planner",
        href: "/tools/business-planner/income",
        label: "Income Planner",
        icon: "Calculator",
        audiences: allAudiences,
        visibleInSidebar: false,
        groupId: "practice",
      },
      {
        id: "business-break-even-planner",
        href: "/tools/business-planner/break-even",
        label: "Break-Even",
        icon: "BadgeDollarSign",
        audiences: allAudiences,
        visibleInSidebar: false,
        groupId: "practice",
      },
      {
        id: "calendar",
        href: "/calendar?setup=practice",
        label: "Practice Calendar",
        icon: "CalendarDays",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "practice",
      },
      {
        id: "notes",
        href: "/notes",
        label: "Notes",
        icon: "FileText",
        audiences: ["anonymous", "signed-in", "student", "therapist", "practice", "admin"],
        visibleInSidebar: true,
        groupId: "practice",
        hiddenForAccountRoles: ["CLIENT"],
        hiddenForAccountRolesUnlessFeature: [FEATURE_KEYS.therapistDocumentationTools],
      },
    ],
  },
  {
    id: "education",
    label: "Learn & Play",
    routes: [
      {
        id: "education-flashcards",
        href: "/education/flashcards",
        label: "Flashcards",
        icon: "BookOpen",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "education",
      },
      {
        id: "anatomime",
        href: "/anatomime",
        label: "Anatomime",
        icon: "Brain",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "education",
      },
    ],
  },
  {
    id: "about",
    label: "About",
    routes: [
      {
        id: "pricing",
        href: "/pricing",
        label: "Pricing",
        icon: "BadgeDollarSign",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "about",
      },
      {
        id: "roadmap",
        href: "/roadmap",
        label: "Roadmap",
        icon: "Map",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "about",
      },
      {
        id: "about-project",
        href: "/about",
        label: `About ${PUBLIC_PRODUCT_IDENTITY.name}`,
        icon: "Info",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "about",
      },
      {
        id: "about-derrick",
        href: "/about/derrick",
        label: "About Derrick",
        icon: "UserRound",
        audiences: allAudiences,
        visibleInSidebar: true,
        groupId: "about",
      },
    ],
  },
  {
    id: "news",
    label: "News",
    routes: [],
  },
  {
    id: "admin",
    label: "Admin",
    routes: [
      {
        id: "admin-dashboard",
        href: "/admin",
        label: "Admin Dashboard",
        icon: "LayoutDashboard",
        audiences: ["admin"],
        visibleInSidebar: true,
        groupId: "admin",
        auth: "signed-in",
        accountRoles: ["ANATOMY_REVIEWER", "ANATOMY_EDITOR", "ADMIN"],
      },
      {
        id: "admin-anatomy",
        href: "/admin/anatomy",
        label: "Anatomy Browser",
        icon: "Brain",
        audiences: ["admin"],
        visibleInSidebar: true,
        groupId: "admin",
        auth: "signed-in",
        accountRoles: ["ANATOMY_EDITOR", "ADMIN"],
      },
      {
        id: "admin-anatomy-media-review",
        href: "/admin/anatomy/media-review",
        label: "Image Review",
        icon: "Images",
        audiences: ["admin"],
        visibleInSidebar: true,
        groupId: "admin",
        auth: "signed-in",
        accountRoles: ["ANATOMY_REVIEWER", "ANATOMY_EDITOR", "ADMIN"],
      },
    ],
  },
]

/**
 * @param {NavigationContext} [context]
 */
export function getVisibleNavigationGroups(context = {}) {
  const resolutionState = createNavigationResolutionState()
  return getVisibleNavigationGroupsForResolution(context, resolutionState)
}

/**
 * @param {NavigationContext} [context]
 * @param {{ unknownPracticeRoles: Set<string> }} resolutionState
 */
function getVisibleNavigationGroupsForResolution(context = {}, resolutionState) {
  return navigationGroups
    .map((group) => ({
      ...group,
      routes: group.routes.filter((route) => isRouteVisibleForResolution(route, context, resolutionState)),
    }))
    .filter((group) => group.routes.length > 0)
}

export const primaryNavigationGroups = getVisibleNavigationGroups()

/** @type {NavigationRoute[]} */
export const secondaryNavigationRoutes = []

/** @type {NavigationRoute[]} */
export const accountMenuRoutes = [
  {
    id: "account",
    href: "/account",
    label: "Account",
    icon: "UserRound",
    audiences: accountNavigationAudiences,
    visibleInSidebar: true,
    groupId: "account",
    auth: "signed-in",
  },
  {
    id: "settings",
    href: "/account?tab=app-settings",
    label: "Settings",
    icon: "Settings",
    audiences: accountNavigationAudiences,
    visibleInSidebar: true,
    groupId: "account",
  },
  {
    id: "account-security",
    href: "/account?tab=security",
    label: "Security",
    icon: "ShieldCheck",
    audiences: accountNavigationAudiences,
    visibleInSidebar: true,
    groupId: "account",
    auth: "signed-in",
  },
  {
    id: "help-faq",
    href: "/help",
    label: "Help & FAQ",
    icon: "CircleHelp",
    audiences: allAudiences,
    visibleInSidebar: true,
    groupId: "account",
  },
  {
    id: "send-feedback",
    href: "/support",
    label: "Send Feedback",
    icon: "MessageSquareText",
    audiences: allAudiences,
    visibleInSidebar: true,
    groupId: "account",
  },
  {
    id: "legal",
    href: "/legal",
    label: "Legal",
    icon: "FileText",
    audiences: allAudiences,
    visibleInSidebar: true,
    groupId: "account",
  },
]

/** @type {NavigationRoute[]} */
export const calendarSidebarActions = [
  {
    id: "calendar-open",
    href: "/calendar",
    label: "Open Calendar",
    icon: "CalendarDays",
    audiences: ["therapist", "practice", "client"],
    visibleInSidebar: true,
    groupId: "calendar",
    auth: "signed-in",
  },
  {
    id: "calendar-add",
    href: "/calendar/new",
    label: "Add Appointment/Event",
    icon: "Plus",
    audiences: ["therapist", "practice", "client"],
    visibleInSidebar: true,
    groupId: "calendar",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
  {
    id: "calendar-availability",
    href: "/calendar/availability",
    label: "Set Availability",
    icon: "Clock",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar",
    auth: "signed-in",
    practiceRoles: calendarProviderRoles,
  },
  {
    id: "calendar-services",
    href: "/calendar/services",
    label: "Services",
    icon: "Settings2",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
  {
    id: "calendar-booking",
    href: "/calendar/booking",
    label: "Booking Settings",
    icon: "CalendarCog",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
  {
    id: "calendar-sync",
    href: "/calendar/sync",
    label: "Sync",
    icon: "CalendarCog",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar",
    auth: "signed-in",
    practiceRoles: calendarProviderRoles,
    featureKeys: [FEATURE_KEYS.externalCalendarSync],
  },
  {
    id: "calendar-requests",
    href: "/calendar/requests",
    label: "Requests",
    icon: "ListChecks",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
]

/** @type {NavigationRoute[]} */
export const calendarMenuActions = [
  {
    id: "calendar-new-appointment",
    href: "/calendar/new/appointment",
    label: "Appointment",
    icon: "Plus",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar-menu",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
  {
    id: "calendar-new-personal",
    href: "/calendar/new/personal",
    label: "Personal event",
    icon: "CalendarOff",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar-menu",
    auth: "signed-in",
    practiceRoles: calendarProviderRoles,
  },
  {
    id: "calendar-new-class",
    href: "/calendar/new/class",
    label: "Class",
    icon: "UsersRound",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar-menu",
    auth: "signed-in",
    practiceRoles: ["OWNER", "STAFF"],
  },
  {
    id: "calendar-new-reminder",
    href: "/calendar/new/reminder",
    label: "Reminder",
    icon: "ClipboardList",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar-menu",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
  {
    id: "calendar-services-menu",
    href: "/calendar/services",
    label: "Services",
    icon: "Settings2",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar-menu",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
  {
    id: "calendar-requests-menu",
    href: "/calendar/requests",
    label: "Requests",
    icon: "ListChecks",
    audiences: ["therapist", "practice"],
    visibleInSidebar: true,
    groupId: "calendar-menu",
    auth: "signed-in",
    practiceRoles: calendarOperatorRoles,
  },
]

/**
 * Selects the navigation for one server-verified workspace. An explicit unknown
 * selection fails closed, including while a removed membership is stale.
 * @template {{ practiceId: string }} Projection
 * @param {Projection[]} practiceMenus
 * @param {string | undefined} practiceId
 */
export function selectCalendarPracticeMenu(practiceMenus, practiceId) {
  return practiceId === undefined
    ? practiceMenus[0]
    : practiceMenus.find((menu) => menu.practiceId === practiceId)
}

export const footerNavigationRoutes = accountMenuRoutes

/**
 * @param {NavigationContext} [context]
 * @returns {ResolvedNavigation}
 */
export function resolveNavigation(context = {}) {
  const resolutionState = createNavigationResolutionState()

  return {
    primaryNavigationGroups: getVisibleNavigationGroupsForResolution(context, resolutionState),
    secondaryNavigationRoutes: resolveRoutes(secondaryNavigationRoutes, context, resolutionState),
    accountMenuRoutes: resolveRoutes(accountMenuRoutes, context, resolutionState),
    calendarSidebarActions: resolveRoutes(calendarSidebarActions, context, resolutionState),
    calendarMenuActions: resolveRoutes(calendarMenuActions, context, resolutionState),
  }
}

/**
 * @param {NavigationRoute[]} routes
 * @param {NavigationContext} context
 * @param {{ unknownPracticeRoles: Set<string> }} resolutionState
 */
function resolveRoutes(routes, context, resolutionState) {
  return routes.filter((route) => isRouteVisibleForResolution(route, context, resolutionState))
}

/**
 * @param {NavigationRoute} route
 * @param {NavigationContext} context
 */
export function isRouteVisible(route, context = {}) {
  return isRouteVisibleForResolution(route, context, createNavigationResolutionState())
}

/**
 * @param {NavigationRoute} route
 * @param {NavigationContext} context
 * @param {{ unknownPracticeRoles: Set<string> }} resolutionState
 */
function isRouteVisibleForResolution(route, context, resolutionState) {
  if (!route.visibleInSidebar) {
    return false
  }

  const normalizedContext = normalizeNavigationContext(context, resolutionState)
  const isSignedIn = normalizedContext.authState === "signed-in"

  if (route.auth === "signed-in" && !isSignedIn) {
    return false
  }

  if (route.accountRoles?.length && !route.accountRoles.some((role) => normalizedContext.verifiedAccountRoles.has(role))) {
    return false
  }

  if (route.hiddenForAccountRoles?.some((role) => normalizedContext.verifiedAccountRoles.has(role))) {
    const bypassFeatures = route.hiddenForAccountRolesUnlessFeature ?? []
    if (!bypassFeatures.some((featureKey) => hasFeature(normalizedContext.featureKeys, featureKey))) {
      return false
    }
  }

  if (route.practiceRoles?.length && !route.practiceRoles.some((role) => normalizedContext.practiceRoles.has(role))) {
    return false
  }

  if (route.featureKeys?.length && !route.featureKeys.every((featureKey) => hasFeature(normalizedContext.featureKeys, featureKey))) {
    return false
  }

  if (route.capability && !normalizedContext.capabilities[route.capability]) {
    return false
  }

  return true
}

function createNavigationResolutionState() {
  return {
    unknownPracticeRoles: new Set(),
  }
}

/**
 * @param {NavigationContext} context
 * @param {{ unknownPracticeRoles: Set<string> }} resolutionState
 */
function normalizeNavigationContext(context, resolutionState) {
  const explicitAuthState = context.authState === "signed-in" ? "signed-in" : "anonymous"
  const roleAssignments = normalizeRoleAssignments(context.roleAssignments)
  const fallbackRoles = normalizeRoles(context.accountRoles)
  const assignments = roleAssignments.length > 0
    ? roleAssignments
    : fallbackRoles.map((role) => ({ role, status: "VERIFIED" }))

  if (explicitAuthState === "signed-in" && assignments.length === 0) {
    assignments.push({ role: "USER", status: "VERIFIED" })
  }

  return {
    authState: explicitAuthState,
    verifiedAccountRoles: new Set(assignments
      .filter((assignment) => assignment.status === "VERIFIED")
      .map((assignment) => assignment.role)),
    featureKeys: Array.isArray(context.featureKeys) ? context.featureKeys.filter((featureKey) => typeof featureKey === "string") : [],
    capabilities: context.capabilities && typeof context.capabilities === "object" ? context.capabilities : {},
    practiceRoles: normalizePracticeRoles(context.practiceRoles, resolutionState.unknownPracticeRoles),
  }
}

/**
 * @param {NavigationContext["practiceRoles"]} practiceRoles
 * @param {Set<string>} unknownPracticeRoles
 */
function normalizePracticeRoles(practiceRoles, unknownPracticeRoles) {
  const roles = new Set()

  if (!Array.isArray(practiceRoles)) {
    return roles
  }

  for (const practiceRole of practiceRoles) {
    const rawRole = typeof practiceRole === "string"
      ? practiceRole
      : practiceRole && typeof practiceRole === "object" && "role" in practiceRole
        ? practiceRole.role
        : ""
    const normalizedRole = String(rawRole ?? "").toUpperCase()

    if (calendarOperatorRoles.includes(normalizedRole)) {
      roles.add(normalizedRole)
    } else if (normalizedRole) {
      warnUnknownPracticeRole(rawRole, normalizedRole, unknownPracticeRoles)
    }
  }

  return roles
}

function warnUnknownPracticeRole(originalRole, normalizedRole, unknownPracticeRoles) {
  if (process.env.NODE_ENV === "production") {
    return
  }

  if (unknownPracticeRoles.has(normalizedRole)) {
    return
  }

  unknownPracticeRoles.add(normalizedRole)
  console.warn("Unknown practice role in navigation context", {
    originalRole,
    normalizedRole,
  })
}

/** Navigation presets share a workspace, while personal and practice entry points
 * keep exclusive highlights. Legacy Chimer URLs still select the single Clock. */
export function isNavigationRouteActive(pathname, href) {
  const canonical = (value) => value === "/chimer" || value.startsWith("/chimer/") ? value.replace(/^\/chimer(?=\/|$)/, "/clock") : value
  const currentPathname = canonical((pathname || "/").split(/[?#]/)[0])
  const target = canonical(href.split(/[?#]/)[0])

  if (target === "/") {
    return currentPathname === "/"
  }

  if (target === "/calendar" && (currentPathname === "/calendar/personal" || currentPathname.startsWith("/calendar/personal/"))) return false
  return currentPathname === target || currentPathname.startsWith(`${target}/`)
}
