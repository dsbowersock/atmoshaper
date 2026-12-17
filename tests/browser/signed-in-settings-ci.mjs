import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { basename } from "node:path"
import { pathToFileURL } from "node:url"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { BROWSER_QA_PROJECT_NAMES, resolveCiBrowserQaLaneProjects } from "./ci-lanes.mjs"

const journeysBySpec = {
  "app-shell.spec.ts": [
    "Data & sync reports preference sync and explains the clinical data boundary",
    "Tools and Billing retain account access, purchase status, and Checkout feedback",
    "Exit Settings returns to the explicitly selected second Calendar practice",
    "Exit Settings returns to Calendar practice setup when a first practice is being created",
    "signed-in Settings shortcuts expose available categories and retain a theme choice",
    "signed-in Account opens Overview and saves Profile without losing the originating tool",
    "signed-in Credentials keeps agreement and pending review feedback for student enrollment",
    "Activity deep links show private account history only when signed in",
  ],
  "practice-booking-policy.spec.ts": [
    "selected practice Booking rules keep role controls and independent saves",
  ],
}

/** Reuse the ordinary lanes so each signed-in journey runs once per browser project. */
export function selectSettingsJourneys(lane) {
  const projects = resolveCiBrowserQaLaneProjects(lane)
    ?? BROWSER_QA_PROJECT_NAMES.map((name) => ({ name }))
  return projects.flatMap(({ name, testMatch }) =>
    Object.entries(journeysBySpec)
      .filter(([spec]) => !testMatch || testMatch.includes("**/" + spec))
      .flatMap(([spec, titles]) => titles.map((title) => ({ project: name, spec, title }))),
  )
}

function reportSpecs(suites = []) {
  return suites.flatMap((suite) => [...(suite.specs ?? []), ...reportSpecs(suite.suites)])
}

/** A successful Playwright exit can include skips. Require an actual pass for every assigned journey. */
export function assertSettingsJourneysPassed(journeys, report) {
  const specs = reportSpecs(report.suites)
  for (const { project, spec, title } of journeys) {
    const tests = specs
      .filter((entry) => basename(entry.file) === spec && entry.title === title)
      .flatMap((entry) => entry.tests)
      .filter((entry) => entry.projectName === project)
    if (tests.length !== 1 || tests[0].expectedStatus !== "passed" || tests[0].results.at(-1)?.status !== "passed") {
      throw new Error(project + " · " + title + " must run exactly once and pass")
    }
  }
}

function main([mode, extra]) {
  if (!mode || extra) throw new Error("Usage: signed-in-settings-ci.mjs --assigned | REPORT_PATH")
  const journeys = selectSettingsJourneys(process.env.PLAYWRIGHT_CI_LANE)
  if (mode === "--assigned") {
    console.log(journeys.length > 0)
    return
  }
  if (!journeys.length || !isBrowserQaDatabaseTargetAuthorized(process.env)) {
    throw new Error("Signed-in Settings and Calendar QA requires assigned tests and an approved disposable database.")
  }
  const files = [...new Set(journeys.map(({ spec }) => spec))]
  const titles = [...new Set(journeys.map(({ title }) => title))]
  const result = spawnSync("npm", [
    "run", "test:browser", "--", ...files,
    "--grep", "(?:" + titles.map((title) => RegExp.escape(title)).join("|") + ")$",
    "--reporter=list,json", "--output=test-results/signed-in-settings",
  ], {
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: mode },
    stdio: "inherit",
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1
    return
  }
  assertSettingsJourneysPassed(journeys, JSON.parse(readFileSync(mode, "utf8")))
  console.log("Verified " + journeys.length + " signed-in Settings and Calendar journeys against disposable PostgreSQL.")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2))
}
