"use client"

import { useId } from "react"
import { Monitor, Moon, PanelBottom, PanelLeft, PanelRight, PanelTop, Sun, Waves } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { useSettings } from "@/components/providers/settings-provider"
import { useTherapistSettings } from "@/components/providers/therapist-settings-provider"
import { cn } from "@/lib/utils"
import { SettingsRow } from "@/components/account/settings-surfaces"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ToggleControl } from "@/components/ui/toggle-control"
import { AccountSetupOptions } from "@/components/account/account-setup-options"

const sidebarSides = [
  { value: "left", label: "Left", icon: PanelLeft },
  { value: "right", label: "Right", icon: PanelRight },
] as const

const appBarPositions = [
  { value: "top", label: "Top", icon: PanelTop },
  { value: "bottom", label: "Bottom", icon: PanelBottom },
] as const

const themeModes = [
  { value: "system", label: "System", icon: Monitor },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
] as const

const ambientMotionModes = [
  { value: "system", label: "System", icon: Monitor },
  { value: "reduced", label: "Low motion", icon: Waves },
] as const

type PreferenceChoice<Value extends string> = {
  value: Value
  label: string
  icon: LucideIcon
}

/** Aligns a named, keyboard-operable choice group with its independent help text. */
function PreferenceChoiceRow<Value extends string>({
  label,
  description,
  options,
  selected,
  onChange,
}: {
  label: string
  description: string
  options: readonly PreferenceChoice<Value>[]
  selected: Value
  onChange: (value: Value) => void
}) {
  const id = useId()
  const labelId = id + "-label"
  const descriptionId = id + "-description"

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 py-3.5">
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-48">
        <p id={labelId} className="text-sm font-medium">{label}</p>
        <p id={descriptionId} className="mt-1 text-sm leading-snug text-muted-foreground">{description}</p>
      </div>
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        value={selected}
        onValueChange={(value) => onChange(value as Value)}
        className="flex min-w-0 flex-wrap gap-1.5 sm:justify-end"
      >
        {options.map(({ value, label: choiceLabel, icon: Icon }) => {
          const choiceId = id + "-" + value
          return (
            <label
              key={value}
              htmlFor={choiceId}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-sm font-medium sm:min-h-9",
                selected === value
                  ? "border-primary/45 bg-primary/10 text-foreground"
                  : "border-border bg-card text-muted-foreground hover:border-primary/45 hover:text-foreground",
              )}
            >
              <RadioGroupItem id={choiceId} value={value} className="size-3.5 shrink-0" />
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {choiceLabel}
            </label>
          )
        })}
      </RadioGroup>
    </div>
  )
}

export function AccountAppSettingsPanel({ returnPath }: { returnPath?: string }) {
  const { settings, updateSettings } = useSettings()

  return (
    <div className="space-y-7 md:space-y-8">
      <section id="app-theme-settings" aria-labelledby="app-theme-settings-heading">
        <h2 id="app-theme-settings-heading" className="mb-2 text-base font-semibold">Theme and motion</h2>
        <div className="divide-y divide-border border-y border-border">
          <PreferenceChoiceRow
            label="Color mode"
            description="Use light or dark mode, or follow this device’s appearance."
            options={themeModes}
            selected={settings.themeMode}
            onChange={(themeMode) => updateSettings({ themeMode })}
          />
          <PreferenceChoiceRow
            label="Visual background motion"
            description="Follow the device’s motion preference or use static visual backgrounds."
            options={ambientMotionModes}
            selected={settings.ambientMotionMode}
            onChange={(ambientMotionMode) => updateSettings({ ambientMotionMode })}
          />
        </div>
      </section>
      <section id="app-layout-settings" aria-labelledby="app-layout-settings-heading">
        <h2 id="app-layout-settings-heading" className="mb-2 text-base font-semibold">Layout and sidebar</h2>
        <div className="divide-y divide-border border-y border-border">
          <PreferenceChoiceRow
            label="App bar position"
            description="Place navigation and theme controls at the top or bottom."
            options={appBarPositions}
            selected={settings.appBarPosition}
            onChange={(appBarPosition) => updateSettings({ appBarPosition, sidebarTriggerPosition: appBarPosition })}
          />
          <PreferenceChoiceRow
            label="Sidebar side"
            description="Choose the edge for the sidebar and its drawer button."
            options={sidebarSides}
            selected={settings.sidebarPosition}
            onChange={(sidebarPosition) => updateSettings({ sidebarPosition })}
          />
        </div>
      </section>
      <section id="app-haptics-settings" aria-labelledby="app-haptics-settings-heading">
        <h2 id="app-haptics-settings-heading" className="mb-2 text-base font-semibold">Input feedback</h2>
        <div className="border-y border-border">
          <ToggleControl
            label="Haptic feedback"
            description="Vibrate on key button presses when the device supports it."
            className="min-h-16 rounded-none border-0 bg-transparent px-0 py-3.5 shadow-none"
            checked={settings.hapticFeedbackEnabled}
            onCheckedChange={(hapticFeedbackEnabled) => updateSettings({ hapticFeedbackEnabled })}
          />
        </div>
      </section>
      <AccountSetupOptions returnPath={returnPath} />
    </div>
  )
}

export function LocalTherapistDefaultsPanel() {
  const { settings, updateSettings } = useTherapistSettings()

  return (
    <div id="local-therapist-defaults" className="space-y-7">
      <section aria-labelledby="therapist-practice-heading">
        <h2 id="therapist-practice-heading" className="mb-2 text-base font-semibold">Practice details</h2>
        <div className="divide-y divide-border border-y border-border">
          <SettingsRow label={<Label htmlFor="local-therapist-name">Full name</Label>}>
            <Input
              id="local-therapist-name"
              className="w-full sm:w-64"
              value={settings.name}
              onChange={(event) => updateSettings({ name: event.target.value })}
            />
          </SettingsRow>
          <SettingsRow label={<Label htmlFor="local-therapist-location">Practice location</Label>}>
            <Input
              id="local-therapist-location"
              className="w-full sm:w-64"
              value={settings.location}
              onChange={(event) => updateSettings({ location: event.target.value })}
            />
          </SettingsRow>
        </div>
      </section>

      <section aria-labelledby="therapist-identifiers-heading">
        <h2 id="therapist-identifiers-heading" className="mb-2 text-base font-semibold">Professional identifiers</h2>
        <div className="divide-y divide-border border-y border-border">
          <SettingsRow label={<Label htmlFor="local-license-number">License number</Label>}>
            <Input
              id="local-license-number"
              className="w-full sm:w-64"
              value={settings.licenseNumber}
              onChange={(event) => updateSettings({ licenseNumber: event.target.value })}
            />
          </SettingsRow>
          <SettingsRow label={<Label htmlFor="local-license-organization">Licensing organization</Label>}>
            <Input
              id="local-license-organization"
              className="w-full sm:w-64"
              value={settings.licenseOrganization}
              onChange={(event) => updateSettings({ licenseOrganization: event.target.value })}
            />
          </SettingsRow>
          <SettingsRow label={<Label htmlFor="local-npi-number">NPI number</Label>}>
            <Input
              id="local-npi-number"
              className="w-full sm:w-64"
              value={settings.npiNumber}
              onChange={(event) => updateSettings({ npiNumber: event.target.value })}
            />
          </SettingsRow>
        </div>
      </section>

      <Button
        type="button"
        variant="outline"
        onClick={() => updateSettings({
          name: "",
          location: "",
          licenseNumber: "",
          licenseOrganization: "",
          npiNumber: "",
        })}
      >
        Clear local therapist info
      </Button>
    </div>
  )
}
