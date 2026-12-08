"use client"

import type { MassageLabLightSpeedOptions } from "@/components/backgrounds/effects/css-backgrounds"
import MassageLabLightSpeedBackground from "@/components/backgrounds/effects/massage-lab-light-speed-background"
import { createStarlightShadows } from "./starlight-shadows"

export function StarlightShadowComparison({ options }: { options?: MassageLabLightSpeedOptions }) {
  return <MassageLabLightSpeedBackground massageLabLightSpeed={options} createRayShadows={createStarlightShadows} />
}
