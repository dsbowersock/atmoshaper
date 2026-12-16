import { calendarNavigationHref, calendarPracticeHref, selectedCalendarPractice } from "./calendar-practice-navigation.ts"
import { accountMenuRoutes, navigationGroups, selectCalendarPracticeMenu } from "./navigation.js"

export const accountPageGroups = [
  {
    id: "general",
    label: "General",
    description: "Overview, app layout, and high-priority account shortcuts.",
    items: [
      {
        id: "overview",
        label: "Overview",
        description: "Account health, role summary, and high-priority actions.",
        icon: "UserRound",
        status: "current",
        statusLabel: "Summary",
        sections: ["account-summary", "quick-actions"],
      },
      {
        id: "app-settings",
        label: "App layout",
        description: "Theme, motion, app bar position, drawer side, sidebar position, and quick actions.",
        icon: "Settings2",
        status: "current",
        statusLabel: "Theme, drawer, and quick actions",
        sections: ["app-layout-settings", "app-theme-settings"],
      },
    ],
  },
  {
    id: "account",
    label: "Account",
    description: "Profile, access, security, and role verification.",
    items: [
      {
        id: "profile",
        label: "Profile",
        description: "Personal and professional defaults used by account-backed workflows.",
        icon: "UserRound",
        status: "current",
        statusLabel: "Defaults",
        sections: ["profile-defaults"],
      },
      {
        id: "security",
        label: "Security",
        description: "Sign-in methods, password access, authenticator 2FA, and backup codes.",
        icon: "KeyRound",
        status: "current",
        statusLabel: "Priority",
        sections: ["security-settings"],
      },
      {
        id: "credentials",
        label: "Credentials",
        description: "Roles, licenses, student verification, and review history.",
        icon: "BadgeCheck",
        status: "current",
        statusLabel: "Verification",
        sections: ["role-verification"],
      },
      {
        id: "activity",
        label: "Activity",
        description: "A private record of account changes and support updates.",
        icon: "FileCheck2",
        status: "current",
        statusLabel: "Account history",
        sections: ["account-activity"],
      },
    ],
  },
  {
    id: "preferences",
    label: "Preferences",
    description: "Local defaults, data boundaries, and planned preference areas.",
    items: [
      {
        id: "therapist-defaults",
        label: "Therapist defaults",
        description: "Local therapist defaults used to pre-fill documentation on this device.",
        icon: "UserRound",
        status: "current",
        statusLabel: "Local defaults",
        sections: ["local-therapist-defaults"],
      },
      {
        id: "sync",
        label: "Data & sync",
        description: "Preference sync controls and the clinical sync boundary.",
        icon: "FileCheck2",
        status: "current",
        statusLabel: "Local-first",
        sections: ["preference-sync", "clinical-sync"],
      },
      {
        id: "accessibility",
        label: "Accessibility",
        description: "Future account-level display, motion, and accessibility preferences.",
        icon: "Accessibility",
        status: "planned",
        statusLabel: "Planned",
        sections: [],
      },
      {
        id: "notifications",
        label: "Notifications",
        description: "Future reminders, email preferences, and notification controls.",
        icon: "Bell",
        status: "planned",
        statusLabel: "Planned",
        sections: [],
      },
    ],
  },
  {
    id: "practice",
    label: "Practice",
    description: "Practice identity, people, calendar, and content tools.",
    items: [
      {
        id: "calendar-availability",
        label: "Calendar availability",
        description: "Manage availability on the calendar when practice scheduling is enabled.",
        icon: "CalendarDays",
        status: "link",
        statusLabel: "Open page",
        href: "/calendar/availability",
        sections: [],
      },
      {
        id: "practice-profile",
        label: "Practice profile",
        description: "Future practice identity, contact details, and public booking context.",
        icon: "Building2",
        status: "planned",
        statusLabel: "Planned",
        sections: [],
      },
      {
        id: "people",
        label: "People",
        description: "Future team, practitioner, and invitation management.",
        icon: "UsersRound",
        status: "planned",
        statusLabel: "Planned",
        sections: [],
      },
    ],
  },
  {
    id: "support",
    label: "Support",
    description: "Support, utilities, and account session actions.",
    items: [
      {
        id: "tools",
        label: "Tools",
        description: "Feedback, sign out, and the role-gated anatomy browser.",
        icon: "Settings2",
        status: "current",
        statusLabel: "Utilities",
        sections: ["anatomy-feedback", "anatomy-browser-access", "account-session"],
      },
    ],
  },
  {
    id: "legal",
    label: "Legal",
    description: "Membership, billing, receipts, and legal acceptance records.",
    items: [
      {
        id: "membership",
        label: "Membership & billing",
        description: "Current Supporter benefits, pricing, subscription status, and billing account access.",
        icon: "CreditCard",
        status: "current",
        statusLabel: "Billing",
        sections: ["membership", "membership-pricing", "subscription-status", "billing-portal"],
      },
      {
        id: "orders-invoices",
        label: "Orders & purchases",
        description: "Background credits, permanent access, account cart, and purchase history.",
        icon: "ReceiptText",
        status: "current",
        statusLabel: "Commerce",
        sections: ["background-commerce"],
      },
    ],
  },
]

export const accountPageNavigationItems = accountPageGroups.flatMap((group) => (
  group.items.map((item) => ({
    ...item,
    groupId: group.id,
    groupLabel: group.label,
  }))
))

export const accountPageTabs = accountPageNavigationItems.filter((item) => (
  item.status === "current" && item.sections.length > 0
))

export const accountPageSectionIds = accountPageTabs.flatMap((tab) => tab.sections)

const accountPageTabIds = new Set(accountPageTabs.map((tab) => tab.id))

export function selectAccountTab(requestedTab, returnState = {}) {
  if (accountPageTabIds.has(requestedTab)) {
    return requestedTab
  }

  if (returnState.checkout || returnState.portal || returnState.billing) {
    return "membership"
  }

  return "overview"
}

/**
 * Uses the existing tool routes and their workspaces as valid exit targets.
 * Calendar may carry its explicit practice or practice setup entry. Other query state can include private context.
 */
const settingsToolPaths = navigationGroups
  .flatMap(({ routes }) => routes.map(({ href }) => href.split("?")[0]))
  .filter((path) => path !== "/")
const settingsStandalonePaths = [
  "/browse",
  "/education",
  "/tools",
  ...accountMenuRoutes
    .filter(({ id }) => id === "help-faq" || id === "send-feedback")
    .map(({ href }) => href),
]

/** @param {unknown} value */
export function getSettingsReturnPath(value) {
  if (typeof value !== "string") return "/"

  const target = value.split("#", 1)[0]
  const pathname = target.split("?", 1)[0]
  if (!pathname.startsWith("/") || /[^a-zA-Z0-9/_-]/.test(pathname) || pathname.includes("//")) return "/"
  const allowed = settingsStandalonePaths.includes(pathname)
    || settingsToolPaths.some((path) => pathname === path || pathname.startsWith(path + "/"))
  if (!allowed) return "/"

  const params = new URLSearchParams(target.slice(pathname.length + 1))
  const practice = selectedCalendarPractice(pathname, params)
  if (practice === "" || (practice && (practice.length > 191 || /[^a-zA-Z0-9_-]/.test(practice)))) return "/"
  if (pathname === "/calendar" && hasPracticeSetup(params)) {
    return calendarPracticeHref(pathname, practice, { setup: "practice" })
  }
  return calendarNavigationHref(pathname, practice)
}

function hasPracticeSetup(params) {
  const values = params.getAll("setup")
  return values.length === 1 && values[0] === "practice"
}

/** Identifies routes whose Settings shortcuts need the live Calendar location. */
export function isCalendarSettingsOrigin(pathname) {
  return pathname === "/calendar" || pathname.startsWith("/calendar/")
}

/** Captures the current Calendar choice only when it is available to the signed-in user. */
export function getCalendarSettingsOrigin(pathname, params, practiceMenus = []) {
  const practice = selectedCalendarPractice(pathname, params)
  const availablePractice = practice && selectCalendarPracticeMenu(practiceMenus, practice)?.practiceId
  const target = pathname === "/calendar" && hasPracticeSetup(params) ? "/calendar?setup=practice" : pathname
  return getSettingsReturnPath(calendarNavigationHref(target, availablePractice || undefined))
}

/** Keeps the originating tool in scope while navigating account section links. */
export function getAccountTabHref(tabId, origin = "/") {
  const query = new URLSearchParams({ tab: String(tabId ?? "overview") })
  const returnPath = getSettingsReturnPath(origin)
  if (returnPath !== "/") query.set("settingsFrom", returnPath)
  return `/account?${query}`
}

/** The Settings shortcut uses the same App layout route with a phone index. */
export function getSettingsEntryHref(origin = "/") {
  return `${getAccountTabHref("app-settings", origin)}&view=categories`
}

/** Projects only the currently usable sections into the web Settings rail. */
export function getSettingsCategoryGroups(signedIn) {
  return accountPageGroups.map(({ id, label, items }) => ({
    id,
    label: id === "legal" ? "Billing" : label,
    items: items.filter(({ id, status }) => (
      status === "current" && (signedIn || id === "app-settings" || id === "therapist-defaults")
    )).map(({ id, label, description, icon }) => ({ id, label, description, icon })),
  })).filter(({ items }) => items.length > 0)
}

export function formatAccountDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")

  return `${year}-${month}-${day}`
}

export function filterAccountPageGroups(query = "", groups = getSettingsCategoryGroups(true)) {
  const normalizedQuery = normalizeSearchText(query)

  if (!normalizedQuery) {
    return groups
  }

  return groups
    .map((group) => ({
      ...group,
      items: normalizeSearchText(group.label).includes(normalizedQuery) ? group.items
        : group.items.filter(({ label, description }) => (
          normalizeSearchText(`${label} ${description}`).includes(normalizedQuery)
        )),
    }))
    .filter((group) => group.items.length > 0)
}

function normalizeSearchText(value) {
  return String(value ?? "").trim().toLowerCase()
}
