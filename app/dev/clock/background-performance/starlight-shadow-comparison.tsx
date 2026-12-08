import type { MassageLabLightSpeedOptions } from "@/components/backgrounds/effects/css-backgrounds"
import MassageLabLightSpeedBackground from "@/components/backgrounds/effects/massage-lab-light-speed-background"

export function StarlightShadowComparison({ options, comparison, useClockRenderer }: {
  options?: MassageLabLightSpeedOptions
  comparison?: "cached-backdrop" | "no-ray-shadow" | "gpu-shadows"
  useClockRenderer: boolean
}) {
  return (
    <MassageLabLightSpeedBackground
      comparison={comparison}
      massageLabLightSpeed={options}
      reportRendererForComparison
      starlightClockWebGL={useClockRenderer}
    />
  )
}
