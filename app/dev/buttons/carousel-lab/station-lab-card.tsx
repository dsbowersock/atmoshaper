"use client"

import {
  AtmosphereStationCarouselCard,
  type AtmosphereStation,
  type StationPrewarmRequestOptions,
} from "@/components/atmosphere/station-carousel-card"
import { useMusic } from "@/components/providers/music-provider"
import { purpleGlowClassName } from "./carousel-lab-button-classes"

interface StationLabCardProps {
  groupId: string
  station: AtmosphereStation
  detailLevel: "full" | "summary"
  prewarmStation: (
    stationId: string,
    options?: StationPrewarmRequestOptions,
  ) => void
}

/** Binds the production station card to the real shared Music provider. */
export function StationLabCard(props: StationLabCardProps) {
  const music = useMusic()
  return (
    <AtmosphereStationCarouselCard
      {...props}
      displayMode="carousel"
      favoriteClassName={purpleGlowClassName}
      music={music}
    />
  )
}
