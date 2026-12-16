"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowLeft,
  BadgeCheck,
  ChevronRight,
  CreditCard,
  FileCheck2,
  KeyRound,
  Pause,
  ReceiptText,
  Search,
  Settings2,
  UserRound,
  X,
} from "lucide-react"
import { filterAccountPageGroups, getAccountTabHref, getSettingsEntryHref } from "@/lib/account-page"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useMusic } from "@/components/providers/music-provider"

const sectionIcons = { BadgeCheck, CreditCard, FileCheck2, KeyRound, ReceiptText, Settings2, UserRound }

type SettingsSection = {
  id: string
  label: string
  description: string
  icon: string
}

type SettingsGroup = {
  id: string
  label: string
  items: SettingsSection[]
}

type AccountSettingsShellProps = {
  children: React.ReactNode
  notice?: React.ReactNode
  section: SettingsSection
  groups: SettingsGroup[]
  showMobileIndex: boolean
  returnPath: string
}

/** Keeps the shared station transport within reach while Settings owns the screen. */
function SettingsPauseControl({ onBeforePause }: { onBeforePause: () => void }) {
  const { activePlaybackKind, playbackState, pauseCurrent } = useMusic()
  if (activePlaybackKind !== "station" || playbackState !== "playing") return null

  return (
    <div className="col-span-full flex justify-end border-t border-border bg-card px-5 pb-[max(0.5rem,var(--ml-safe-bottom))] pt-2">
      <Button type="button" variant="outline" onClick={() => {
        onBeforePause()
        void pauseCurrent()
      }}>
        <Pause aria-hidden="true" />Pause
      </Button>
    </div>
  )
}

export function AccountSettingsShell({
  children,
  notice,
  section,
  groups,
  showMobileIndex,
  returnPath,
}: AccountSettingsShellProps) {
  const [query, setQuery] = React.useState("")
  const searchRef = React.useRef<HTMLInputElement>(null)
  const indexTitleRef = React.useRef<HTMLHeadingElement>(null)
  const detailTitleRef = React.useRef<HTMLHeadingElement>(null)
  const navigationFocus = React.useRef<"index" | "detail" | null>(null)
  const previousPane = React.useRef({ sectionId: section.id, showMobileIndex })
  const filteredGroups = filterAccountPageGroups(query, groups)

  // Follow navigation once the destination exists, so keyboard users can
  // continue from its heading and the detail scroll position resets.
  React.useEffect(() => {
    const indexTitle = indexTitleRef.current
    const detailTitle = detailTitleRef.current
    const previous = previousPane.current
    previousPane.current = { sectionId: section.id, showMobileIndex }
    const target = navigationFocus.current === "index" ? indexTitle
      : navigationFocus.current === "detail" ? detailTitle
      : null
    navigationFocus.current = null
    if (target) {
      target.focus()
    } else if (previous.sectionId !== section.id || previous.showMobileIndex !== showMobileIndex) {
      // Browser history skips Link callbacks. Move focus only when the
      // responsive layout displays one pane and the route has changed.
      const visibleTitle = showMobileIndex ? indexTitle : detailTitle
      const otherTitle = showMobileIndex ? detailTitle : indexTitle
      if (otherTitle?.getClientRects().length === 0) visibleTitle?.focus()
    }
  }, [section.id, showMobileIndex])

  function focusVisibleHeading() {
    // Pause removes its own control. Keep focus in the visible Settings pane.
    const detailTitle = detailTitleRef.current
    const heading = detailTitle?.getClientRects().length ? detailTitle : indexTitleRef.current
    heading?.focus()
  }

  // Settings buttons need an outline because the ghost style suppresses the shared button ring.
  return (
    <div
      className="grid h-full min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[15.5rem_minmax(0,1fr)]
        [&_.ml-button-press-motion:focus-visible]:outline-2
        [&_.ml-button-press-motion:focus-visible]:outline-offset-2
        [&_.ml-button-press-motion:focus-visible]:outline-ring"
    >
      <aside className={cn(
        "min-h-0 min-w-0 overflow-y-auto overscroll-contain bg-card md:block md:border-r md:border-border",
        !showMobileIndex && "hidden",
      )}>
        <div className="mx-auto max-w-lg px-5 pb-8 pt-[max(1rem,var(--ml-safe-top))] md:px-4 md:pt-5">
          <Button asChild variant="ghost" className="-ml-2.5 min-h-10 justify-start gap-2 px-2.5 text-muted-foreground">
            <Link href={returnPath}><ArrowLeft aria-hidden="true" />Exit Settings</Link>
          </Button>
          <h2 ref={indexTitleRef} tabIndex={-1} className="mb-4 mt-3 text-2xl font-semibold tracking-tight outline-none">Settings</h2>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              ref={searchRef}
              type="search"
              aria-label="Search settings"
              placeholder="Search settings"
              className="h-10 bg-background pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute inset-y-0 right-0.5 my-auto size-9"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("")
                  searchRef.current?.focus()
                }}
              >
                <X aria-hidden="true" />
              </Button>
            )}
          </div>

          <nav aria-label="Settings categories" className="mt-6 space-y-5">
            {filteredGroups.length === 0 && (
              <p role="status" className="px-1 text-sm text-muted-foreground">No settings match your search.</p>
            )}
            {filteredGroups.map((group) => (
              <section key={group.id} aria-labelledby={`settings-group-${group.id}`}>
                <h3 id={`settings-group-${group.id}`} className="mb-1 px-2.5 text-xs font-semibold text-muted-foreground">{group.label}</h3>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = sectionIcons[item.icon as keyof typeof sectionIcons] ?? Settings2
                    const active = section.id === item.id
                    return (
                      <li key={item.id}>
                        <Link
                          href={getAccountTabHref(item.id, returnPath)}
                          aria-current={active ? "page" : undefined}
                          prefetch={false}
                          scroll={false}
                          onNavigate={() => {
                            if (!active || showMobileIndex) navigationFocus.current = "detail"
                          }}
                          className={cn(
                            "flex min-h-11 items-center gap-2.5 rounded-md border border-transparent px-2.5 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring md:min-h-9",
                            active
                              ? "border-primary/25 bg-primary/10 font-semibold text-foreground"
                              : "font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                          )}
                        >
                          <Icon className={cn("size-4 shrink-0", active && "text-primary")} aria-hidden="true" />
                          <span className="min-w-0 flex-1">{item.label}</span>
                          <ChevronRight className="size-4 shrink-0 opacity-60 md:hidden" aria-hidden="true" />
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </nav>
        </div>
      </aside>

      <section aria-labelledby="settings-detail-heading" className={cn(
        "min-h-0 min-w-0 overflow-y-auto overscroll-contain bg-background md:block",
        showMobileIndex && "hidden",
      )}>
        <div className="mx-auto max-w-5xl px-5 pb-[max(2.5rem,var(--ml-safe-bottom))] pt-[max(1rem,var(--ml-safe-top))] md:px-8 md:pt-9 lg:px-12 lg:pt-11">
          <Button asChild variant="ghost" className="-ml-2.5 mb-4 min-h-10 justify-start gap-2 px-2.5 text-muted-foreground md:hidden">
            <Link href={getSettingsEntryHref(returnPath)} scroll={false} onNavigate={() => {
              navigationFocus.current = "index"
            }}>
              <ArrowLeft aria-hidden="true" />Back to Settings
            </Link>
          </Button>
          <header className="mb-7 border-b border-border pb-5 md:mb-8">
            <h1 ref={detailTitleRef} id="settings-detail-heading" tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none">{section.label}</h1>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{section.description}</p>
          </header>
          {notice && <div className="mb-5 space-y-4">{notice}</div>}
          {children}
        </div>
      </section>
      <SettingsPauseControl onBeforePause={focusVisibleHeading} />
    </div>
  )
}
