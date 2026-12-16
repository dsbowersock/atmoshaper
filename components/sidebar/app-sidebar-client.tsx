"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { signOut } from "next-auth/react"
import {
  BadgeDollarSign,
  Brain,
  BookOpen,
  BriefcaseBusiness,
  Calculator,
  CalendarCog,
  CalendarDays,
  CalendarOff,
  ChevronsUpDown,
  ChevronRight,
  CircleHelp,
  Clock,
  ClipboardList,
  createLucideIcon,
  Download,
  FileText,
  GraduationCap,
  Home,
  HeartPulse,
  Info,
  Images,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogIn,
  LogOut,
  LucideIcon,
  Map,
  MessageSquareText,
  MoreHorizontal,
  NotebookPen,
  Plus,
  Radio,
  Settings,
  Settings2,
  ShieldCheck,
  Timer,
  UserPlus,
  UserRound,
  UsersRound,
  Waves,
  Wind,
  Wrench,
} from "lucide-react"
import { InstallMassageLabDialog } from "@/components/pwa/install-massagelab-dialog"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import { LinkPendingIndicator } from "@/components/shell/link-pending-indicator"
import { usePwaInstall } from "@/components/providers/pwa-install-provider"
import { useSettings } from "@/components/providers/settings-provider"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { useSidebarCalendarContext } from "@/components/sidebar/sidebar-calendar-provider"
import { calendarNavigationHref, selectedCalendarPractice } from "@/lib/calendar-practice-navigation"
import { isNavigationRouteActive, selectCalendarPracticeMenu } from "@/lib/navigation"
import { getAccountTabHref, getSettingsEntryHref, getSettingsReturnPath } from "@/lib/account-page"
import { shouldExpandSidebarFromRail } from "@/lib/sidebar-layout"
import { cn } from "@/lib/utils"

export type SidebarUser = {
  name: string
  email: string
  image: string
  quickActionOnboarding?: {
    primaryRole?: unknown
    useCases?: unknown
    quickActions?: unknown
  }
} | null

/**
 * Renders the shared ownership notice for both sidebar footer surfaces.
 * Callers control collapsed-state visibility through `className`.
 */
function ProprietaryCopyrightNotice({ className }: { className?: string }): React.JSX.Element {
  return (
    <p
      className={cn(
        "px-2 py-1 text-[0.6875rem] leading-relaxed text-sidebar-foreground/60",
        className,
      )}
    >
      © 2025–2026 Derrick Bowersock, doing business as AtmoShaper. All rights reserved.
    </p>
  )
}

const routeIcons = {
  BadgeDollarSign,
  Brain,
  BookOpen,
  BriefcaseBusiness,
  Calculator,
  CalendarCog,
  CalendarDays,
  CalendarOff,
  CircleHelp,
  Clock,
  ClipboardList,
  Download,
  FileText,
  Home,
  HeartPulse,
  Info,
  Images,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Map,
  MessageSquareText,
  Plus,
  Radio,
  Settings,
  Settings2,
  ShieldCheck,
  Timer,
  UserRound,
  UsersRound,
  Wind,
} satisfies Record<string, LucideIcon>

// This Lucide release predates ChessKnight, so backport the canonical Lucide
// node until the app takes a dedicated icon-library upgrade.
const ChessKnight = createLucideIcon("ChessKnight", [
  ["path", { d: "M5 20a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z", key: "knight-base" }],
  ["path", { d: "M16.5 18c1-2 2.5-5 2.5-9a7 7 0 0 0-7-7H6.635a1 1 0 0 0-.768 1.64L7 5l-2.32 5.802a2 2 0 0 0 .95 2.526l2.87 1.456", key: "knight-body" }],
  ["path", { d: "m15 5 1.425-1.425", key: "knight-ear" }],
  ["path", { d: "m17 8 1.53-1.53", key: "knight-mane" }],
  ["path", { d: "M9.713 12.185 7 18", key: "knight-neck" }],
])

const primaryGroupIcons: Record<string, LucideIcon> = {
  wellness: HeartPulse,
  practice: BriefcaseBusiness,
  tools: Wrench,
  atmosphere: Waves,
  documentation: NotebookPen,
  education: GraduationCap,
  games: ChessKnight,
  about: Info,
}

const sidebarSectionTriggerClass = cn(
  "h-9 cursor-pointer gap-2 px-2 text-sm font-semibold text-sidebar-foreground",
  "hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground data-[state=open]:bg-sidebar-accent/60",
  "group-data-[collapsible=icon]:!mt-0 group-data-[collapsible=icon]:!h-9 group-data-[collapsible=icon]:!w-9",
  "group-data-[collapsible=icon]:!px-0 group-data-[collapsible=icon]:!opacity-100 group-data-[collapsible=icon]:justify-center",
)
const primaryChildRouteListClass = cn(
  "ml-4 mt-1 w-[calc(100%_-_1rem)] border-l border-sidebar-border/70 pl-2",
  "group-data-[collapsible=icon]:hidden",
)
const primaryChildRouteButtonClass = cn(
  "h-8 rounded-md px-2 text-[0.8125rem] font-normal text-sidebar-foreground/85",
  "data-[active=true]:font-medium [&>svg]:size-3.5",
)

function SidebarSectionTrigger({
  icon: Icon,
  label,
  onRailOpen,
}: {
  icon: LucideIcon
  label: string
  onRailOpen: () => void
}) {
  const { renderMode, setOpen, state } = useSidebar()

  return (
    <SidebarGroupLabel asChild className={sidebarSectionTriggerClass}>
      <CollapsibleTrigger
        aria-label={label}
        title={label}
        onClick={(event) => {
          if (shouldExpandSidebarFromRail({ renderMode, state })) {
            event.preventDefault()
            onRailOpen()
            setOpen(true)
          }
        }}
      >
        <Icon aria-hidden="true" />
        <span className="truncate group-data-[collapsible=icon]:hidden">{label}</span>
        <ChevronRight className="ml-auto transition-transform group-data-[collapsible=icon]:hidden group-data-[state=open]/collapsible:rotate-90" />
      </CollapsibleTrigger>
    </SidebarGroupLabel>
  )
}

type NavigationRoute = {
  id: string
  href: string
  label: string
  icon: keyof typeof routeIcons
}

type NavigationGroup = {
  id: string
  label: string
  routes: NavigationRoute[]
}

export type SidebarNavigation = {
  primaryNavigationGroups: NavigationGroup[]
  secondaryNavigationRoutes: NavigationRoute[]
  accountMenuRoutes: NavigationRoute[]
  calendarSidebarActions: NavigationRoute[]
  calendarPracticeMenus?: Array<{ practiceId: string; routes: NavigationRoute[]; sidebarActions: NavigationRoute[] }>
}

function initials(name: string, email: string) {
  const source = name || email

  if (!source) {
    return "ML"
  }

  const parts = source
    .replace(/@.*/, "")
    .split(/\s+|[._-]+/)
    .filter(Boolean)

  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "ML"
}

function useSidebarNavigation() {
  const { isMobile, setOpenMobile } = useSidebar()

  const closeMobileSidebar = React.useCallback(() => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }, [isMobile, setOpenMobile])

  return { closeMobileSidebar }
}

/**
 * Keeps the existing sidebar icon footprint stable while its owning Link shows
 * a decorative local-pending loader.
 */
function SidebarPendingLinkContent({
  icon: Icon,
  children,
  className,
}: {
  icon: LucideIcon
  children: React.ReactNode
  className?: string
}) {
  return (
    <>
      <span className={cn("relative flex size-4 shrink-0 items-center justify-center", className)}>
        <Icon aria-hidden="true" className="size-4 group-data-[navigation-pending=true]:opacity-0" />
        <LinkPendingIndicator />
      </span>
      {children}
    </>
  )
}

function SidebarRoute({
  nested = false,
  route,
  pathname,
  tooltipSide,
}: {
  nested?: boolean
  route: NavigationRoute
  pathname: string
  tooltipSide: "left" | "right"
}) {
  const Icon = routeIcons[route.icon] ?? Home
  const { closeMobileSidebar } = useSidebarNavigation()

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isNavigationRouteActive(pathname, route.href)}
        tooltip={{ children: route.label, side: tooltipSide }}
        className={cn("ml-sidebar-route", nested && primaryChildRouteButtonClass)}
      >
        <Link href={route.href} onNavigate={closeMobileSidebar} className="group relative">
          <SidebarPendingLinkContent icon={Icon}>
            <span>{route.label}</span>
          </SidebarPendingLinkContent>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function NavPrimary({
  calendarPracticeMenus,
  pathname,
  primaryGroups,
  tooltipSide,
}: {
  calendarPracticeMenus: SidebarNavigation["calendarPracticeMenus"]
  pathname: string
  primaryGroups: NavigationGroup[]
  tooltipSide: "left" | "right"
}) {
  const activeGroupId = React.useMemo(() => {
    return primaryGroups
      .filter((group) => group.id !== "home")
      .find((group) => group.routes.some((route) => isNavigationRouteActive(pathname, route.href)))?.id ?? null
  }, [pathname, primaryGroups])
  // Primary navigation is a single-open accordion so stale route lists do not remain expanded.
  const [openGroupId, setOpenGroupId] = React.useState<string | null>(activeGroupId)

  React.useEffect(() => {
    setOpenGroupId(activeGroupId)
  }, [activeGroupId, pathname])

  const setGroupOpen = React.useCallback((groupId: string, isOpen: boolean) => {
    setOpenGroupId((current) => (isOpen ? groupId : current === groupId ? null : current))
  }, [])

  const expandGroup = React.useCallback((groupId: string) => {
    setGroupOpen(groupId, true)
  }, [setGroupOpen])

  return (
    <>
      {primaryGroups.map((group) => {
        if (group.id === "home") {
          return (
            <SidebarGroup key={group.id} className="py-1">
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.routes.map((route) => (
                    route.id === "calendar" ? (
                      <CalendarSidebarRoute key={route.id} route={route} calendarPracticeMenus={calendarPracticeMenus} pathname={pathname} tooltipSide={tooltipSide} />
                    ) : (
                      <SidebarRoute key={route.id} route={route} pathname={pathname} tooltipSide={tooltipSide} />
                    )
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )
        }

        const groupIsOpen = openGroupId === group.id

        return (
          <Collapsible
            key={group.id}
            open={groupIsOpen}
            onOpenChange={(isOpen) => setGroupOpen(group.id, isOpen)}
            className="group/collapsible"
          >
            <SidebarGroup className="py-1">
              <SidebarSectionTrigger
                icon={primaryGroupIcons[group.id] ?? FileText}
                label={group.label}
                onRailOpen={() => expandGroup(group.id)}
              />
              <CollapsibleContent className="group-data-[collapsible=icon]:hidden">
                <SidebarGroupContent className={primaryChildRouteListClass}>
                  <SidebarMenu className="gap-0.5">
                    {group.routes.map((route) => (
                      route.id === "calendar" ? (
                        <CalendarSidebarRoute key={route.id} route={route} nested calendarPracticeMenus={calendarPracticeMenus} pathname={pathname} tooltipSide={tooltipSide} />
                    ) : (
                        <SidebarRoute key={route.id} nested route={route} pathname={pathname} tooltipSide={tooltipSide} />
                      )
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        )
      })}
    </>
  )
}

function formatSidebarCount(count: number) {
  if (count > 99) {
    return "99+"
  }

  return String(count)
}

function CalendarRequestBadges({
  pendingAppointmentRequestCount,
  openWaitlistEntryCount,
}: {
  pendingAppointmentRequestCount: number
  openWaitlistEntryCount: number
}) {
  const hasRequests = pendingAppointmentRequestCount > 0
  const hasWaitlist = openWaitlistEntryCount > 0

  if (!hasRequests && !hasWaitlist) {
    return null
  }

  return (
    <>
      <div className="absolute right-8 top-1/2 flex -translate-y-1/2 items-center gap-1 group-data-[collapsible=icon]:hidden">
        {hasRequests && (
          <Badge
            variant="secondary"
            className="h-5 rounded-full px-1.5 py-0 text-[10px] leading-none"
            title={`${pendingAppointmentRequestCount} pending appointment request${pendingAppointmentRequestCount === 1 ? "" : "s"}`}
          >
            R {formatSidebarCount(pendingAppointmentRequestCount)}
          </Badge>
        )}
        {hasWaitlist && (
          <Badge
            variant="outline"
            className="h-5 rounded-full border-sidebar-border bg-sidebar-accent/60 px-1.5 py-0 text-[10px] leading-none text-sidebar-foreground"
            title={`${openWaitlistEntryCount} open waitlist ${openWaitlistEntryCount === 1 ? "entry" : "entries"}`}
          >
            W {formatSidebarCount(openWaitlistEntryCount)}
          </Badge>
        )}
      </div>
      <span
        aria-hidden="true"
        className="absolute right-1.5 top-1.5 hidden size-1.5 rounded-full bg-primary shadow-[0_0_0_2px_hsl(var(--sidebar-background))] group-data-[collapsible=icon]:block"
      />
    </>
  )
}

function CalendarSidebarRoute(props: CalendarSidebarRouteProps) {
  return (
    <React.Suspense fallback={<CalendarSidebarRouteContent {...props} calendarPracticeMenus={[]} />}>
      <SelectedCalendarSidebarRoute {...props} />
    </React.Suspense>
  )
}

function SelectedCalendarSidebarRoute(props: CalendarSidebarRouteProps) {
  const params = useSearchParams()
  const selectedPractice = selectedCalendarPractice(props.pathname, params)
  return <CalendarSidebarRouteContent {...props} selectedPractice={selectedPractice} />
}

type CalendarSidebarRouteProps = {
  route: NavigationRoute
  calendarPracticeMenus: SidebarNavigation["calendarPracticeMenus"]
  nested?: boolean
  pathname: string
  tooltipSide: "left" | "right"
}

function CalendarSidebarRouteContent({
  route,
  calendarPracticeMenus,
  nested = false,
  pathname,
  tooltipSide,
  selectedPractice,
}: CalendarSidebarRouteProps & { selectedPractice?: string }) {
  const { isMobile } = useSidebar()
  const { settings } = useSettings()
  const { calendarContext } = useSidebarCalendarContext()
  const { closeMobileSidebar } = useSidebarNavigation()
  const menuSide = isMobile ? "bottom" : settings.sidebarPosition === "right" ? "left" : "right"
  const menuAlign = isMobile ? "end" : "start"
  const activePracticeMenu = selectCalendarPracticeMenu(calendarPracticeMenus ?? [], selectedPractice)
  const calendarMenuRoutes = activePracticeMenu?.routes ?? []
  // The summary is independently loaded for the default workspace. Display it
  // only when that workspace matches the current verified menu selection.
  const matchingContext = Boolean(activePracticeMenu && calendarContext.practice?.id === activePracticeMenu.practiceId)
  const pendingAppointmentRequestCount = matchingContext ? calendarContext.pendingAppointmentRequestCount : 0
  const openWaitlistEntryCount = matchingContext ? calendarContext.openWaitlistEntryCount : 0

  const practiceId = activePracticeMenu ? selectedPractice : undefined

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isNavigationRouteActive(pathname, route.href)}
        tooltip={{ children: route.label, side: tooltipSide }}
        className={cn("ml-sidebar-route max-w-full group-has-[[data-sidebar=menu-action]]/menu-item:pr-9 md:group-has-[[data-sidebar=menu-action]]/menu-item:pr-[5.75rem]", nested && primaryChildRouteButtonClass)}
      >
        <Link href={calendarNavigationHref(route.href, practiceId)} onNavigate={closeMobileSidebar} className="group relative">
          <SidebarPendingLinkContent icon={CalendarDays}>
            <span>{route.label}</span>
          </SidebarPendingLinkContent>
        </Link>
      </SidebarMenuButton>
      <CalendarRequestBadges
        pendingAppointmentRequestCount={pendingAppointmentRequestCount}
        openWaitlistEntryCount={openWaitlistEntryCount}
      />
      {calendarMenuRoutes.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuAction showOnHover aria-label="Calendar actions" data-slot="menu-action-trigger">
              <MoreHorizontal />
            </SidebarMenuAction>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            data-sidebar-floating="true"
            side={menuSide}
            align={menuAlign}
            sideOffset={4}
            className="min-w-56"
          >
            <DropdownMenuLabel>Calendar actions</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {calendarMenuRoutes.map((route) => {
              const Icon = routeIcons[route.icon] ?? CalendarDays

              return (
                <DropdownMenuItem key={route.id} asChild>
                  <Link href={calendarNavigationHref(route.href, practiceId)} onNavigate={closeMobileSidebar} className="group relative">
                    <SidebarPendingLinkContent icon={Icon} className="mr-2">
                      {route.label}
                    </SidebarPendingLinkContent>
                  </Link>
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </SidebarMenuItem>
  )
}

function NavSecondary({
  compact = false,
  pathname,
  secondaryRoutes,
}: {
  compact?: boolean
  pathname: string
  secondaryRoutes: NavigationRoute[]
}) {
  const { closeMobileSidebar } = useSidebarNavigation()

  if (secondaryRoutes.length === 0) {
    return null
  }

  return (
    <SidebarGroup className="p-0">
      <SidebarGroupContent>
        <SidebarMenu className={cn(compact && "gap-1")}>
          {secondaryRoutes.map((route) => {
            const Icon = routeIcons[route.icon] ?? LifeBuoy

            return (
              <SidebarMenuItem key={route.id}>
                <SidebarMenuButton
                  asChild
                  size="sm"
                  isActive={isNavigationRouteActive(pathname, route.href)}
                  className={cn("ml-sidebar-route", compact && "h-8 px-2 text-xs")}
                >
                  <Link href={route.href} onNavigate={closeMobileSidebar} className="group relative">
                    <SidebarPendingLinkContent icon={Icon}>
                      <span>{route.label}</span>
                    </SidebarPendingLinkContent>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

type AccountMenuProps = {
  accountRoutes: NavigationRoute[]
  compact?: boolean
  pathname: string
  user: SidebarUser
}

/** Reads the Calendar query behind Suspense to keep other tool menus pathname-only. */
function AccountMenu(props: AccountMenuProps & { calendarPracticeMenus: SidebarNavigation["calendarPracticeMenus"] }) {
  if (props.pathname !== "/calendar" && !props.pathname.startsWith("/calendar/")) {
    return <AccountMenuContent {...props} />
  }

  return (
    <React.Suspense fallback={<AccountMenuContent {...props} />}>
      <CalendarAccountMenu {...props} />
    </React.Suspense>
  )
}

function CalendarAccountMenu({ calendarPracticeMenus, ...props }: AccountMenuProps & {
  calendarPracticeMenus: SidebarNavigation["calendarPracticeMenus"]
}) {
  const selectedPractice = selectedCalendarPractice(props.pathname, useSearchParams())
  const practice = selectedPractice && selectCalendarPracticeMenu(calendarPracticeMenus ?? [], selectedPractice)?.practiceId
  return <AccountMenuContent {...props} origin={calendarNavigationHref(props.pathname, practice)} />
}

function AccountMenuContent({
  accountRoutes,
  compact = false,
  pathname,
  user,
  origin = pathname,
}: AccountMenuProps & { origin?: string }) {
  const { isMobile } = useSidebar()
  const { status, requestInstall } = usePwaInstall()
  const { settings } = useSettings()
  const { closeMobileSidebar } = useSidebarNavigation()
  const [installInstructionsOpen, setInstallInstructionsOpen] = React.useState(false)
  const name = user?.name || "Guest"
  const email = user?.email || "Sign in to sync"
  const fallback = initials(name, email)
  const menuSide = isMobile ? "bottom" : settings.sidebarPosition === "right" ? "left" : "right"
  const isAccountRouteActive = accountRoutes.some((route) => isNavigationRouteActive(pathname, route.href))
  const installAvailable = status === "prompt" || status === "instructions"
  const siteSettingsRoute = accountRoutes.find((route) => route.id === "settings")
  const settingsOrigin = getSettingsReturnPath(origin)
  const authRoutes = accountRoutes.filter((route) => ["account", "account-security"].includes(route.id))
  const publicRoutes = accountRoutes.filter((route) => ["help-faq", "send-feedback", "legal"].includes(route.id))

  async function handleInstall() {
    const result = await requestInstall()
    if (result === "instructions") {
      // Keep this AccountMenu mounted while its nested manual-instructions dialog is open.
      setInstallInstructionsOpen(true)
      return
    }
    closeMobileSidebar()
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {/* The phone drawer already owns modal focus and pointer dismissal. */}
        <DropdownMenu modal={!isMobile}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              data-testid="account-menu-trigger"
              isActive={isAccountRouteActive}
              size="lg"
              className={cn(
                "data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground",
                compact && "h-10",
              )}
            >
              <Avatar className={cn("h-8 w-8 rounded-lg", compact && "h-7 w-7")}>
                {user?.image && <AvatarImage src={user.image} alt={name} />}
                <AvatarFallback className="rounded-lg">{fallback}</AvatarFallback>
              </Avatar>
              <span className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate font-semibold">{name}</span>
                <span className={cn("truncate text-xs", compact && "hidden")}>{email}</span>
              </span>
              <ChevronsUpDown className="ml-auto size-4 group-data-[collapsible=icon]:hidden" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            data-sidebar-floating="true"
            className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
            side={menuSide}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="h-8 w-8 rounded-lg">
                  {user?.image && <AvatarImage src={user.image} alt={name} />}
                  <AvatarFallback className="rounded-lg">{fallback}</AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{name}</span>
                  <span className="truncate text-xs">{email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {user ? (
              <>
                <DropdownMenuGroup>
                  {authRoutes.map((route) => {
                    const Icon = routeIcons[route.icon] ?? UserRound

                    return (
                      <DropdownMenuItem key={route.id} asChild>
                        <Link
                          href={getAccountTabHref(route.id === "account" ? "overview" : "security", settingsOrigin)}
                          onNavigate={closeMobileSidebar}
                          className="group relative"
                        >
                          <SidebarPendingLinkContent icon={Icon} className="mr-2">
                            {route.label}
                          </SidebarPendingLinkContent>
                        </Link>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => {
                  closeMobileSidebar()
                  void signOut({ redirectTo: "/" })
                }}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </>
            ) : (
              <DropdownMenuGroup>
                <DropdownMenuItem asChild>
                  <Link href="/login" onNavigate={closeMobileSidebar} className="group relative">
                    <SidebarPendingLinkContent icon={LogIn} className="mr-2">
                      Login
                    </SidebarPendingLinkContent>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/register" onNavigate={closeMobileSidebar} className="group relative">
                    <SidebarPendingLinkContent icon={UserPlus} className="mr-2">
                      Create Account
                    </SidebarPendingLinkContent>
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuGroup>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {siteSettingsRoute ? (
                <DropdownMenuItem asChild>
                  <Link
                    href={getSettingsEntryHref(settingsOrigin)}
                    onNavigate={closeMobileSidebar}
                    className="group relative"
                  >
                    <SidebarPendingLinkContent icon={Settings2} className="mr-2">
                      Site Settings
                    </SidebarPendingLinkContent>
                  </Link>
                </DropdownMenuItem>
              ) : null}
              {installAvailable ? (
                <DropdownMenuItem onSelect={() => void handleInstall()}>
                  <Download className="mr-2 h-4 w-4" />
                  {"Install " + PUBLIC_PRODUCT_IDENTITY.name}
                </DropdownMenuItem>
              ) : null}
              {publicRoutes.map((route) => {
                const Icon = routeIcons[route.icon] ?? CircleHelp

                return (
                  <DropdownMenuItem key={route.id} asChild>
                    <Link href={route.href} onNavigate={closeMobileSidebar} className="group relative">
                      <SidebarPendingLinkContent icon={Icon} className="mr-2">
                        {route.label}
                      </SidebarPendingLinkContent>
                    </Link>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <InstallMassageLabDialog
          open={installInstructionsOpen}
          onOpenChange={setInstallInstructionsOpen}
        />
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

export function AppSidebarClient({
  navigation,
  user,
}: {
  navigation: SidebarNavigation
  user: SidebarUser
}) {
  const pathname = usePathname() ?? ""
  const { settings } = useSettings()
  const { renderMode, setOpen } = useSidebar()
  const tooltipSide = settings.sidebarPosition === "right" ? "left" : "right"
  const isDrawer = renderMode === "drawer"
  const isCompactLandscape = renderMode === "compact-rail"
  const previousPathnameRef = React.useRef(pathname)

  React.useEffect(() => {
    if (previousPathnameRef.current === pathname) {
      return
    }

    previousPathnameRef.current = pathname

    if (renderMode !== "drawer") {
      setOpen(false)
    }
  }, [pathname, renderMode, setOpen])

  if (pathname === "/account") return null

  return (
    <Sidebar side={settings.sidebarPosition} collapsible="icon" className="ml-app-sidebar-frame">
      {isCompactLandscape ? (
        <>
          <SidebarContent
            className={cn(
              "gap-0 group-data-[state=expanded]:grid group-data-[state=expanded]:overflow-hidden",
              settings.sidebarPosition === "right"
                ? "group-data-[state=expanded]:grid-cols-[10rem_minmax(0,1fr)]"
                : "group-data-[state=expanded]:grid-cols-[minmax(0,1fr)_10rem]",
            )}
          >
            <div className={cn(
              "min-h-0 overflow-auto",
              settings.sidebarPosition === "right" && "group-data-[state=expanded]:order-2",
            )}>
              <NavPrimary
                calendarPracticeMenus={navigation.calendarPracticeMenus}
                pathname={pathname}
                primaryGroups={navigation.primaryNavigationGroups}
                tooltipSide={tooltipSide}
              />
            </div>
            <div
              className={cn(
                "hidden min-h-0 flex-col p-2 group-data-[state=expanded]:flex",
                "justify-end",
                settings.sidebarPosition === "right"
                  ? "border-r border-sidebar-border group-data-[state=expanded]:order-1"
                  : "border-l border-sidebar-border group-data-[state=expanded]:order-2",
              )}
            >
              <div className="flex flex-col gap-2">
                <NavSecondary pathname={pathname} secondaryRoutes={navigation.secondaryNavigationRoutes} compact />
                <AccountMenu calendarPracticeMenus={navigation.calendarPracticeMenus} accountRoutes={navigation.accountMenuRoutes} user={user} pathname={pathname} compact />
                <ProprietaryCopyrightNotice />
              </div>
            </div>
          </SidebarContent>
          <SidebarFooter className="group-data-[state=expanded]:hidden">
            <AccountMenu calendarPracticeMenus={navigation.calendarPracticeMenus} accountRoutes={navigation.accountMenuRoutes} user={user} pathname={pathname} compact />
          </SidebarFooter>
        </>
      ) : (
        <>
          <SidebarContent className="gap-0">
            <NavPrimary
              calendarPracticeMenus={navigation.calendarPracticeMenus}
              pathname={pathname}
              primaryGroups={navigation.primaryNavigationGroups}
              tooltipSide={tooltipSide}
            />
          </SidebarContent>
          <SidebarFooter className={cn(isDrawer && "gap-2 border-t border-sidebar-border")}>
            <NavSecondary pathname={pathname} secondaryRoutes={navigation.secondaryNavigationRoutes} />
            <AccountMenu calendarPracticeMenus={navigation.calendarPracticeMenus} accountRoutes={navigation.accountMenuRoutes} user={user} pathname={pathname} />
            <ProprietaryCopyrightNotice className="group-data-[collapsible=icon]:hidden" />
          </SidebarFooter>
        </>
      )}
      <SidebarRail />
    </Sidebar>
  )
}
