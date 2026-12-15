export const BROWSER_QA_PROJECT_NAMES = [
  "desktop-chromium",
  "mobile-chromium",
]

export const ORDINARY_BROWSER_QA_SPEC_FILES = [
  "admin-user-operations.spec.ts",
  "anatomime-traffic.spec.ts",
  "app-shell.spec.ts",
  "appointment-notices.spec.ts",
  "appointment-progress.spec.ts",
  "appointment-series.spec.ts",
  "appointment-sms-replies.spec.ts",
  "appointment-waitlist-advancement.spec.ts",
  "appointment-waitlist-guest-offer.spec.ts",
  "appointment-waitlist-recovery.spec.ts",
  "appointment-waitlist-replacement.spec.ts",
  "appointment-waitlist-schedule.spec.ts",
  "appointment-waitlist-staff.spec.ts",
  "appointment-waitlist-timed-offer.spec.ts",
  "appointment-waitlist.spec.ts",
  "atmoshaper.spec.ts",
  "background-commerce.spec.ts",
  "booking-credits.spec.ts",
  "booking-for-attendee.spec.ts",
  "booking-sharing.spec.ts",
  "calendar-booking-reports.spec.ts",
  "calendar-location-permissions.spec.ts",
  "calendar-saved-views.spec.ts",
  "class-attendee-payments.spec.ts",
  "class-roster.spec.ts",
  "class-waitlist.spec.ts",
  "client-booking-reschedule.spec.ts",
  "client-booking-self-service.spec.ts",
  "clock-bubbles-website.spec.ts",
  "concurrent-packages.spec.ts",
  "control-system-review.spec.ts",
  "couples-booking.spec.ts",
  "fixed-location-booking.spec.ts",
  "identity-method-safety.spec.ts",
  "immersive-panel-shell.spec.ts",
  "interaction-feedback.spec.ts",
  "local-first.spec.ts",
  "membership-return-status.spec.ts",
  "mobile-visit-booking.spec.ts",
  "music-media-session.spec.ts",
  "music-visualizer.spec.ts",
  "outlook-calendar.spec.ts",
  "phase6-preview-rebrand.spec.ts",
  "practice-booking-policy.spec.ts",
  "practice-import.spec.ts",
  "public-booking-traffic.spec.ts",
  "public-provider-ingress.spec.ts",
  "public-routes.spec.ts",
  "pwa.spec.ts",
  "resource-pool-booking.spec.ts",
  "service-room-move.spec.ts",
  "service-variant-editor.spec.ts",
  "solo-practice-switch.spec.ts",
  "square-booking-deposit.spec.ts",
  "stripe-booking-deposit.spec.ts",
  "successive-booking.spec.ts",
  "transferred-approval.spec.ts",
  "waitlist-booking-fee-waiver.spec.ts",
  "walk-in-queue.spec.ts",
]

// Rebalance only from exact-head hosted wall-clock evidence, not static test counts.
// Run 34025979327 showed lane 1 owning both slow App Shell and Anatomime rows;
// moving mobile App Shell to lane 4 preserved headroom. Run 48287178867
// reached 40 minutes in lane 4 after the Clock trial suite grew. Desktop
// background commerce moved to lane 1. Main run 49454608435 put lane 4
// at 38m43s and lane 3 at 16m09s, so mobile App Shell and Admin move to lane 3.
export const BROWSER_QA_LANES = {
  "1": {
    "desktop-chromium": [
      "background-commerce.spec.ts",
      "public-routes.spec.ts",
      "local-first.spec.ts",
      "identity-method-safety.spec.ts",
      "membership-return-status.spec.ts",
      "interaction-feedback.spec.ts",
      "anatomime-traffic.spec.ts",
      "public-booking-traffic.spec.ts",
      "appointment-waitlist.spec.ts",
      "appointment-notices.spec.ts",
      "booking-for-attendee.spec.ts",
      "booking-sharing.spec.ts",
      "couples-booking.spec.ts",
      "appointment-progress.spec.ts",
      "appointment-series.spec.ts",
      "appointment-sms-replies.spec.ts",
      "appointment-waitlist-advancement.spec.ts",
      "appointment-waitlist-guest-offer.spec.ts",
      "appointment-waitlist-recovery.spec.ts",
      "appointment-waitlist-replacement.spec.ts",
      "appointment-waitlist-timed-offer.spec.ts",
      "appointment-waitlist-schedule.spec.ts",
      "appointment-waitlist-staff.spec.ts",
      "calendar-booking-reports.spec.ts",
      "outlook-calendar.spec.ts",
      "calendar-location-permissions.spec.ts",
      "calendar-saved-views.spec.ts",
      "class-attendee-payments.spec.ts",
      "booking-credits.spec.ts",
      "class-roster.spec.ts",
      "class-waitlist.spec.ts",
      "client-booking-reschedule.spec.ts",
      "client-booking-self-service.spec.ts",
      "fixed-location-booking.spec.ts",
      "mobile-visit-booking.spec.ts",
      "resource-pool-booking.spec.ts",
      "service-room-move.spec.ts",
      "successive-booking.spec.ts",
      "concurrent-packages.spec.ts",
      "practice-import.spec.ts",
      "practice-booking-policy.spec.ts",
      "service-variant-editor.spec.ts",
      "solo-practice-switch.spec.ts",
      "square-booking-deposit.spec.ts",
      "stripe-booking-deposit.spec.ts",
      "transferred-approval.spec.ts",
      "waitlist-booking-fee-waiver.spec.ts",
      "walk-in-queue.spec.ts",
      "public-provider-ingress.spec.ts",
    ],
    "mobile-chromium": [
      "pwa.spec.ts",
    ],
  },
  "2": {
    "desktop-chromium": [
      "app-shell.spec.ts",
      "pwa.spec.ts",
    ],
    "mobile-chromium": [
      "public-routes.spec.ts",
      "local-first.spec.ts",
      "identity-method-safety.spec.ts",
      "membership-return-status.spec.ts",
      "interaction-feedback.spec.ts",
      "anatomime-traffic.spec.ts",
      "public-booking-traffic.spec.ts",
      "appointment-waitlist.spec.ts",
      "appointment-notices.spec.ts",
      "booking-for-attendee.spec.ts",
      "booking-sharing.spec.ts",
      "couples-booking.spec.ts",
      "appointment-progress.spec.ts",
      "appointment-series.spec.ts",
      "appointment-sms-replies.spec.ts",
      "appointment-waitlist-advancement.spec.ts",
      "appointment-waitlist-guest-offer.spec.ts",
      "appointment-waitlist-recovery.spec.ts",
      "appointment-waitlist-replacement.spec.ts",
      "appointment-waitlist-timed-offer.spec.ts",
      "appointment-waitlist-schedule.spec.ts",
      "appointment-waitlist-staff.spec.ts",
      "calendar-booking-reports.spec.ts",
      "outlook-calendar.spec.ts",
      "calendar-location-permissions.spec.ts",
      "calendar-saved-views.spec.ts",
      "class-attendee-payments.spec.ts",
      "booking-credits.spec.ts",
      "class-roster.spec.ts",
      "class-waitlist.spec.ts",
      "client-booking-reschedule.spec.ts",
      "client-booking-self-service.spec.ts",
      "fixed-location-booking.spec.ts",
      "mobile-visit-booking.spec.ts",
      "resource-pool-booking.spec.ts",
      "service-room-move.spec.ts",
      "successive-booking.spec.ts",
      "concurrent-packages.spec.ts",
      "practice-import.spec.ts",
      "practice-booking-policy.spec.ts",
      "service-variant-editor.spec.ts",
      "solo-practice-switch.spec.ts",
      "square-booking-deposit.spec.ts",
      "stripe-booking-deposit.spec.ts",
      "transferred-approval.spec.ts",
      "waitlist-booking-fee-waiver.spec.ts",
      "walk-in-queue.spec.ts",
      "public-provider-ingress.spec.ts",
    ],
  },
  "3": {
    "desktop-chromium": [
      "atmoshaper.spec.ts",
      "music-media-session.spec.ts",
      "phase6-preview-rebrand.spec.ts",
      "admin-user-operations.spec.ts",
    ],
    "mobile-chromium": [
      "app-shell.spec.ts",
      "admin-user-operations.spec.ts",
      "atmoshaper.spec.ts",
      "music-media-session.spec.ts",
      "phase6-preview-rebrand.spec.ts",
    ],
  },
  "4": {
    "desktop-chromium": [
      "clock-bubbles-website.spec.ts",
      "control-system-review.spec.ts",
      "immersive-panel-shell.spec.ts",
      "music-visualizer.spec.ts",
    ],
    "mobile-chromium": [
      "background-commerce.spec.ts",
      "clock-bubbles-website.spec.ts",
      "control-system-review.spec.ts",
      "immersive-panel-shell.spec.ts",
      "music-visualizer.spec.ts",
    ],
  },
}

/**
 * Validates a lane-ID-to-project/spec manifest. Exactly four non-empty lanes
 * must cover every ordinary Playwright project/spec pair once; invalid manifests throw.
 */
export function assertBrowserQaLaneCoverage(lanes = BROWSER_QA_LANES) {
  if (!lanes || typeof lanes !== "object" || Array.isArray(lanes)) {
    throw new Error("Browser QA lanes must be an object with exactly four lane IDs")
  }

  const laneEntries = Object.entries(lanes)
  if (laneEntries.length !== 4) {
    throw new Error(`Browser QA lanes must contain exactly four lane IDs; found ${laneEntries.length}`)
  }
  const expectedLaneIds = ["1", "2", "3", "4"]
  const laneIds = laneEntries.map(([laneId]) => laneId)
  if (!expectedLaneIds.every((laneId) => laneIds.includes(laneId))) {
    throw new Error(`Browser QA lanes must use exact lane IDs 1, 2, 3, and 4; found ${laneIds.join(", ")}`)
  }

  const expectedPairs = new Set(
    BROWSER_QA_PROJECT_NAMES.flatMap((projectName) => (
      ORDINARY_BROWSER_QA_SPEC_FILES.map((spec) => `${projectName}:${spec}`)
    )),
  )
  const coveredPairs = new Set()

  for (const [laneId, laneProjects] of laneEntries) {
    if (!laneProjects || typeof laneProjects !== "object" || Array.isArray(laneProjects)) {
      throw new Error(`Browser QA lane ${laneId} must contain at least one project/spec assignment`)
    }

    let hasAssignments = false
    for (const [projectName, specs] of Object.entries(laneProjects)) {
      if (!BROWSER_QA_PROJECT_NAMES.includes(projectName)) {
        throw new Error(`Browser QA lane ${laneId} uses unknown Playwright project: ${projectName}`)
      }
      if (!Array.isArray(specs)) {
        throw new Error(`Browser QA lane ${laneId} project ${projectName} must list ordinary specs`)
      }

      for (const spec of specs) {
        if (!ORDINARY_BROWSER_QA_SPEC_FILES.includes(spec)) {
          throw new Error(`Browser QA lane ${laneId} uses unknown ordinary spec: ${spec}`)
        }

        hasAssignments = true
        const pair = `${projectName}:${spec}`
        if (coveredPairs.has(pair)) {
          throw new Error(`Browser QA lanes duplicate project/spec pair: ${pair}`)
        }
        coveredPairs.add(pair)
      }
    }

    if (!hasAssignments) {
      throw new Error(`Browser QA lane ${laneId} must not be empty`)
    }
  }

  for (const pair of expectedPairs) {
    if (!coveredPairs.has(pair)) {
      throw new Error(`Browser QA lanes are missing project/spec pair: ${pair}`)
    }
  }
}

/**
 * Resolves a requested CI lane to its non-empty Playwright project descriptors.
 * A missing lane preserves the ordinary local project matrix unchanged.
 */
export function resolveCiBrowserQaLaneProjects(laneId) {
  if (typeof laneId !== "string" || laneId.trim().length === 0) return null

  assertBrowserQaLaneCoverage()
  const normalizedLaneId = laneId.trim()
  if (!Object.hasOwn(BROWSER_QA_LANES, normalizedLaneId)) {
    throw new Error(`Unknown browser QA lane: ${normalizedLaneId}`)
  }
  const lane = BROWSER_QA_LANES[normalizedLaneId]

  return Object.entries(lane)
    .filter(([, specs]) => specs.length > 0)
    .map(([name, specs]) => ({
      name,
      testMatch: specs.map((spec) => `**/${spec}`),
    }))
}
