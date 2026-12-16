import * as React from "react"
import {
  AppActionLink,
  AppStatusTile,
  AppSurface,
  appInsetClassName,
  appSurfaceClassName,
} from "@/components/ui/app-surface"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

export const settingsSurfaceClassName = appSurfaceClassName

export const settingsInsetClassName = appInsetClassName

export function SettingsSurface({
  id,
  title,
  description,
  icon,
  badge,
  children,
  className,
  contentClassName,
}: {
  id?: string
  title: string
  description?: string
  icon?: React.ReactNode
  badge?: string
  children: React.ReactNode
  className?: string
  contentClassName?: string
}) {
  return (
    <AppSurface
      id={id}
      title={title}
      description={description}
      icon={icon}
      badge={badge}
      className={className}
      contentClassName={contentClassName}
    >
      {children}
    </AppSurface>
  )
}

export function SettingsStatusTile({
  label,
  value,
  description,
}: {
  label: string
  value: string
  description?: string
}) {
  return (
    <AppStatusTile label={label} value={value} description={description} />
  )
}

export function SettingsActionLink({
  href,
  icon,
  title,
  description,
  badge,
}: {
  href: string
  icon?: React.ReactNode
  title: string
  description: string
  badge?: string
}) {
  return (
    <AppActionLink href={href} icon={icon} title={title} description={description} badge={badge} />
  )
}

export function SettingsSectionSeparator() {
  return <Separator className="bg-border/80" />
}

/** Keeps the setting label and its trailing value aligned while allowing the copy to wrap. */
export function SettingsCompactRow({
  icon,
  title,
  labelId,
  description,
  trailing,
  className,
}: {
  icon?: React.ReactNode
  title: string
  labelId?: string
  description?: string
  trailing?: React.ReactNode
  className?: string
}) {
  return (
    <div role={labelId ? "group" : undefined} aria-labelledby={labelId} className={cn("flex items-center gap-3 px-4 py-3", className)}>
      {icon ? <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border/70 text-primary">{icon}</span> : null}
      <span className="min-w-0 flex-1">
        <span id={labelId} className="block text-sm font-medium">{title}</span>
        {description ? <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span> : null}
      </span>
      {trailing}
    </div>
  )
}

/** Aligns a setting’s label with its control, stacking them when either needs more room. */
export function SettingsRow({
  id,
  label,
  description,
  children,
}: {
  id?: string
  label: React.ReactNode
  description?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div id={id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 py-3.5">
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-48">
        <div className="text-sm font-medium">{label}</div>
        {description ? <div className="mt-1 text-sm leading-snug text-muted-foreground">{description}</div> : null}
      </div>
      {children}
    </div>
  )
}
