import { readdirSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

// CI runs this renderer fixture in a separate job. The regular test command
// still covers it for developers running the complete suite locally.
const root = fileURLToPath(new URL("../", import.meta.url))
const isolated = "offline-background-browser.test.mjs"
const tests = readdirSync(new URL("../tests/", import.meta.url))
  .filter((name) => name.endsWith(".test.mjs"))
  .sort()

if (!tests.includes(isolated)) throw new Error(`Missing isolated CI test ${isolated}`)
const paths = tests.filter((name) => name !== isolated).map((name) => `tests/${name}`)

if (process.argv[2] === "--list") {
  console.log(paths.join("\n"))
} else {
  const result = spawnSync(process.execPath, ["--test", ...paths], { cwd: root, stdio: "inherit" })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}
