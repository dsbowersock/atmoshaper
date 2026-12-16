"use client"

import { useEffect, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { BackgroundCheckoutReturnStatus } from "@/components/backgrounds/BackgroundCheckoutReturnStatus"
import { BackgroundCommerceCart } from "@/components/backgrounds/BackgroundCommerceCart"
import { BackgroundCommerceProvider } from "@/components/backgrounds/BackgroundCommerceProvider"
import { ClockBackgroundTrialFaceProvider } from "@/components/backgrounds/ClockBackgroundTrialFace"
import { BreathingQuickAccess } from "@/components/atmosphere/breathing-quick-access"
import { CalendarOperatorTopBar } from "@/components/calendar/calendar-operator-top-bar"
import { CalendarOperatorToolbarProvider } from "@/components/calendar/calendar-operator-toolbar-context"
import { MovingBackground } from "@/components/moving-background"
import { MusicMiniPlayer } from "@/components/providers/music-mini-player"
import { useAccountShellBootstrap } from "@/components/providers/account-shell-bootstrap-provider"
import { useSettings } from "@/components/providers/settings-provider"
import { MobileMainBar } from "@/components/shell/mobile-main-bar"
import type { SidebarNavigation, SidebarUser } from "@/components/sidebar/app-sidebar-client"
import { getMusicPlayerPlacement } from "@/lib/app-shell"
import { cn } from "@/lib/utils"

export function LayoutWrapper({
  children,
  backgroundPurchasesAvailable,
  navigation,
  user,
}: {
  children: ReactNode
  backgroundPurchasesAvailable: boolean
  navigation: SidebarNavigation
  user: SidebarUser
}) {
  const pathname = usePathname() ?? ""
  const { settings } = useSettings()
  const { ownerKey } = useAccountShellBootstrap()
  const isCalendarOperatorRoute = pathname === "/calendar" || pathname.startsWith("/calendar/")
  const isCalendarWorkspaceRoute = pathname === "/calendar"
  const isSettingsRoute = pathname === "/account"
  const isPublicBookingRoute = pathname.startsWith("/book/")
  const isMusicWorkspaceRoute = pathname === "/music"
  const isBreathingWorkspaceRoute = pathname === "/wellness/breathing"
  const isChimerRoute = pathname.startsWith("/chimer")
    || pathname.startsWith("/clock")
    || pathname === "/dev/clock"
  const routeOwnsBackground = isChimerRoute
    || pathname.startsWith("/anatomime")
  // Active Chimer and Clock views hide global bars with body classes; clear stale classes after route changes.
  useEffect(() => {
    if (!isChimerRoute) {
      document.body.classList.remove("chimer-running", "chimer-alerting")
    }
  }, [isChimerRoute])

  // Chimer and Clock setup still need bottom controls; active states hide them by body class.
  const routeShowsMobileMainBar = !routeOwnsBackground
    || isChimerRoute
  const musicPlayerPlacement = getMusicPlayerPlacement(settings)

  const shell = (
    <div
      className="ml-app-shell relative isolate flex h-full w-full flex-col overflow-hidden bg-background"
      data-app-bar-position={settings.appBarPosition}
      data-main-bar-visible={routeShowsMobileMainBar ? "true" : "false"}
      data-music-workspace-route={isMusicWorkspaceRoute ? "true" : "false"}
      data-breathing-workspace-route={isBreathingWorkspaceRoute ? "true" : "false"}
    >
      {!routeOwnsBackground && (
        <>
          <MovingBackground
            className="pointer-events-none fixed inset-0 z-0 h-[100dvh] w-screen"
            testId="app-moving-background"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[1] bg-background/80"
          />
        </>
      )}
      <CalendarOperatorTopBar
        user={user}
        calendarActions={navigation.calendarSidebarActions}
        calendarPracticeMenus={navigation.calendarPracticeMenus}
      />
      <div
        className={cn(
          "ml-app-scroll relative z-10 min-h-0 min-w-0 w-full flex-1 overscroll-contain",
          isCalendarWorkspaceRoute || isMusicWorkspaceRoute || isBreathingWorkspaceRoute ? "overflow-hidden" : "overflow-y-auto",
        )}
      >
        <div
          className={cn(
            "ml-app-content mx-auto min-w-0 w-full",
            isCalendarOperatorRoute || isPublicBookingRoute ? "max-w-none" : "max-w-screen-2xl",
            (isCalendarWorkspaceRoute || isMusicWorkspaceRoute || isBreathingWorkspaceRoute) && "h-full min-h-0",
          )}
        >
          {children}
        </div>
      </div>
      {routeShowsMobileMainBar && <MobileMainBar user={user} calendarPracticeMenus={navigation.calendarPracticeMenus} />}
      <MusicMiniPlayer placement={musicPlayerPlacement} />
      {/* Only the quick-guide controller resets on navigation, not shared media. */}
      <BreathingQuickAccess key={pathname} onBreathingPage={isBreathingWorkspaceRoute} />
    </div>
  )

  const content = isSettingsRoute ? (
    children
  ) : isCalendarOperatorRoute ? (
    <CalendarOperatorToolbarProvider>{shell}</CalendarOperatorToolbarProvider>
  ) : shell

  return (
    <BackgroundCommerceProvider ownerKey={ownerKey} backgroundPurchasesAvailable={backgroundPurchasesAvailable}>
      <ClockBackgroundTrialFaceProvider enabled={pathname === "/clock"}>
        {content}
        <BackgroundCommerceCart variant="dialog" />
      </ClockBackgroundTrialFaceProvider>
      <BackgroundCheckoutReturnStatus />
    </BackgroundCommerceProvider>
  )
}
