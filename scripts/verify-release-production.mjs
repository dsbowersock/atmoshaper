#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { pathToFileURL } from "node:url"

const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i

function commandJson(program, args) {
  return JSON.parse(execFileSync(program, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }))
}

/** Both records must describe the same immutable production deployment. */
export function productionState(publicAlias, build, expected) {
  if (build.target !== "production") return "wrong environment"
  if (build.readyState !== "READY") return "build pending"
  if (build.url !== expected) return "wrong deployment URL"
  return typeof build.id === "string" && publicAlias.id === build.id ? "serving requested commit" : "production build staged"
}

function unverified(commit, domain, status, detail = {}) {
  console.log(JSON.stringify({ commit, domain, status, ...detail }, null, 2))
  process.exitCode = 2
}

async function main([repo, commit, scope, domain, route = "/clock", extra]) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !/^[a-f0-9]{40}$/.test(commit ?? "")
      || !/^[\w-]+$/.test(scope ?? "") || !domainPattern.test(domain ?? "")
      || !/^\/[\w/-]*$/.test(route) || extra) {
    throw new Error("Usage: release:verify-production -- <owner/repo> <commit> <vercel-scope> <public-domain> [/route]")
  }

  const deploys = commandJson("gh", ["api", `repos/${repo}/deployments?sha=${commit}&environment=Production&per_page=100`])
  const deployments = deploys.filter(deployment => deployment.sha === commit && deployment.environment === "Production")
  if (!deployments.length) return unverified(commit, domain, "GitHub has no Production deployment for the requested commit")
  const inspect = (host) => commandJson("vercel", ["inspect", host, "--scope", scope, "--json"])
  const alias = inspect(domain)
  const verified = []
  for (const { id } of deployments) {
    const [status] = commandJson("gh", ["api", `repos/${repo}/deployments/${id}/statuses?per_page=1`])
    if (status?.state !== "success") continue
    const url = new URL(status.environment_url)
    if (url.protocol !== "https:" || url.origin !== status.environment_url.replace(/\/$/, "")
        || !url.hostname.endsWith(".vercel.app")) continue
    const build = inspect(url.hostname)
    const state = productionState(alias, build, url.hostname)
    verified.push({ githubDeployment: id, build: url.origin, state })
    if (state !== "serving requested commit") continue
    const response = await fetch(`https://${domain}${route}`, { redirect: "manual", signal: AbortSignal.timeout(20_000) })
    await response.body?.cancel()
    if (!response.ok) return unverified(commit, domain, "The public route failed its HTTP check", { route, http: response.status })
    if (inspect(domain).id !== build.id) return unverified(commit, domain, "Production alias moved during verification")
    console.log(JSON.stringify({ commit, domain, route, http: response.status, ...verified.at(-1) }, null, 2))
    return
  }
  return unverified(commit, domain, "public alias not verified for requested commit", { verified })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
