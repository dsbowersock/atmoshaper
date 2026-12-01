import {
  PRACTICE_INVITATION_LOGIN_PATH,
  clearPracticeInvitationHandoff,
  readPracticeInvitationHandoff,
  writePracticeInvitationHandoff,
} from "../lib/practice-invitation-handoff.ts"
import * as invitationHandoff from "../lib/practice-invitation-handoff.ts"
import assert from "node:assert/strict"
import { AsyncLocalStorage } from "node:async_hooks"
import { readFile } from "node:fs/promises"
import { createServer } from "node:http"
import test from "node:test"
import { chromium, expect } from "@playwright/test"
import { renderToStaticMarkup } from "react-dom/server"
import { jsx, jsxs } from "react/jsx-runtime"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import { acceptPracticeInvitation, managePracticeInvitation, validPracticeInviteToken } from "../lib/practice-invitations.ts"
import * as membership from "../lib/membership.js"
import * as practiceSchedulingAccess from "../lib/practice-scheduling-access.ts"

function invitationEntitlementReads(subscriptions = () => [{ status: "active", membershipLevel: "SUPPORTER" }]) {
  return {
    membershipSubscription: { findMany: async ({ where }) => subscriptions(where.userId) },
    studentAccess: { findUnique: async () => null },
    temporaryFeatureGrant: { findMany: async () => [] },
    userRole: { findFirst: async () => null },
  }
}

test("an owner can send a Therapist invitation to one address on AtmoShaper", async () => {
  const messages = []
  let saved
  const result = await managePracticeInvitation({
    actorId: "owner", practiceId: "studio", email: "  Teammate@Example.test  ",
    role: "THERAPIST", operation: "send",
  }, {
    async transaction(run) {
      return run({
        ...invitationEntitlementReads(),
        $queryRaw: async () => [{ id: "studio" }],
        practice: { findUnique: async () => ({ createdById: "owner", memberships: [{ userId: "owner" }] }) },
        practiceMembership: { findUnique: async () => ({ role: "OWNER" }), findFirst: async () => null },
        practiceInvitation: {
          findUnique: async () => null,
          create: async ({ data }) => { saved = data; return data },
        },
      })
    },
    now: () => new Date("2030-01-01T00:00:00Z"),
    async deliver(email, token) { messages.push({ email, token }); return true },
  })
  assert.equal(result, "sent")
  assert.equal(saved.role, "THERAPIST")
  assert.equal(saved.expiresAt.toISOString(), "2030-01-08T00:00:00.000Z")
  assert.deepEqual(messages.map(({ email }) => email), ["teammate@example.test"])
  assert.match(messages[0].token, /^[a-zA-Z0-9_-]{43}$/)
  assert.notEqual(saved.tokenHash, messages[0].token)
})

// Copy-on-write transactions model committed state and forbid mail during a transaction.
function fixture() {
  let now = new Date("2030-01-01T00:00:00Z")
  let state = {
    invitations: [],
    sponsorships: [],
    memberships: [
      { practiceId: "studio", userId: "owner", role: "OWNER" },
      { practiceId: "other", userId: "teammate", role: "OWNER" },
    ],
    users: [
      { id: "teammate", email: "Teammate@example.test", emailVerified: now },
      { id: "wrong", email: "other@example.test", emailVerified: now },
    ],
  }
  const messages = []
  const subscribers = new Set(["owner", "teammate"])
  const entitlementReads = invitationEntitlementReads((id) =>
    subscribers.has(id) ? [{ status: "active", membershipLevel: "SUPPORTER" }] : [])
  let queue = Promise.resolve()
  let qualifierId
  const practice = (getState) => ({
    findUnique: async ({ where: { id } }) => ({
      createdById: id === "studio" ? "owner" : "teammate",
      schedulingSponsorMembershipId: id === "studio" ? qualifierId : undefined,
      memberships: getState().memberships.filter(({ practiceId, role }) => practiceId === id && role === "OWNER"),
    }),
  })
  const dependencies = {
    now: () => now,
    transaction(run) {
      const work = queue.then(async () => {
        const copy = structuredClone(state)
        const result = await run({
          ...entitlementReads,
          $queryRaw: async () => [{ id: "studio" }],
          practice: practice(() => copy),
          practiceMembership: {
            findUnique: async ({ where: { practiceId_userId: { practiceId, userId } } }) =>
              copy.memberships.find((row) => row.practiceId === practiceId && row.userId === userId),
            findFirst: async ({ where }) => copy.memberships.find((row) => row.practiceId === where.practiceId
              && (where.id ? row.userId === where.id
                : copy.users.find((user) => user.id === row.userId)?.email.toLowerCase() === where.user.email.equals)),
            create: async ({ data }) => {
              assert.ok(!copy.memberships.some((row) => row.practiceId === data.practiceId && row.userId === data.userId))
              copy.memberships.push(data)
            },
          },
          practiceInvitation: {
            findUnique: async ({ where: { practiceId_email, ...fields } }) => copy.invitations.find((row) =>
              Object.entries(practiceId_email ?? fields).every(([key, value]) => row[key] === value)),
            create: async ({ data }) => copy.invitations.push({ ...data, id: "invitation-one", revision: 1 }),
            update: async ({ where: { id }, data: { revision, ...changes } }) => {
              const row = copy.invitations.find((invite) => invite.id === id)
              Object.assign(row, changes, { revision: row.revision + revision.increment })
            },
          },
          practiceSupporterSponsorship: {
            findFirst: async ({ where }) => copy.sponsorships.find((row) => row.invitationId === where.invitationId
              && row.state !== where.state.not && row.providerEndedAt === where.providerEndedAt),
          },
          user: { findUnique: async ({ where: { id } }) => copy.users.find((row) => row.id === id) },
        })
        state = copy
        return result
      })
      queue = work.catch(() => {})
      return work
    },
    async deliver(email, token) {
      assert.equal(state.invitations.find((row) => row.email === email)?.email, email)
      messages.push({ email, token })
      return true
    },
  }
  return {
    dependencies,
    subscribers,
    entitlementReads,
    practice: practice(() => state),
    setQualifier: (id) => { qualifierId = id },
    messages,
    state: () => state,
    setTime: (value) => { now = new Date(value) },
    send: (override = {}) => managePracticeInvitation({
      operation: "send", actorId: "owner", practiceId: "studio", role: "STAFF", email: "teammate@example.test", ...override,
    }, dependencies),
    manage: (operation, override = {}) => managePracticeInvitation({
      operation, actorId: "owner", practiceId: "studio", id: "invitation-one", revision: 1, ...override,
    }, dependencies),
    accept: (actorId = "teammate", token = messages.at(-1).token) => acceptPracticeInvitation({ actorId, token }, dependencies),
  }
}

test("a former sponsor can reinvite a departed therapist without reusing historical paid funding", async () => {
  const f = fixture()
  assert.equal(await f.send({ role: "THERAPIST" }), "sent")
  assert.equal((await f.accept()).status, "accepted")
  const state = f.state()
  state.memberships = state.memberships.filter(({ practiceId, userId }) => practiceId !== "studio" || userId !== "teammate")
  state.sponsorships.push({ id: "previous", invitationId: state.invitations[0].id, state: "ACTIVE", providerEndedAt: null })
  assert.equal(await f.send({ role: "THERAPIST" }), "sponsorshipPaymentPending")
  f.state().sponsorships[0].providerEndedAt = new Date("2030-01-02")
  assert.equal(await f.send({ role: "THERAPIST" }), "sent")
  assert.equal((await f.accept()).status, "accepted")
  assert.equal(f.state().sponsorships[0].state, "ACTIVE")
})

test("a lapsed owner can revoke a pending invitation but cannot send or resend", async () => {
  const f = fixture()
  assert.equal(await f.send(), "sent")
  f.subscribers.delete("owner")
  assert.equal(await f.send({ email: "second@example.test" }), "featureUnavailable")
  assert.equal(await f.manage("resend"), "featureUnavailable")
  assert.equal(await f.manage("revoke"), "revoked")
  assert.equal(f.messages.length, 1)
})

test("a verified attendee accepts once without changing their role at a second practice", async () => {
  const f = fixture()
  assert.equal(await f.send(), "sent")
  f.subscribers.delete("teammate")
  const results = await Promise.all([f.accept(), f.accept()])
  assert.deepEqual(results, [{ status: "accepted", practiceId: "studio" }, { status: "duplicate" }])
  assert.deepEqual(f.state().memberships.filter((row) => row.userId === "teammate"), [
    { practiceId: "other", userId: "teammate", role: "OWNER" },
    { practiceId: "studio", userId: "teammate", role: "STAFF" },
  ])
  f.state().memberships.pop()
  assert.deepEqual(await f.accept(), { status: "duplicate" })
})

test("acceptance checks the current verified account address and expiry", async () => {
  const f = fixture()
  f.dependencies.lifetimeHours = 6
  await f.send()
  assert.deepEqual(await f.accept("wrong"), { status: "unavailable" })
  const originalVerified = f.state().users[0].emailVerified
  f.state().users[0].emailVerified = null
  assert.deepEqual(await f.accept(), { status: "unavailable" })
  f.state().users[0].emailVerified = originalVerified
  f.state().users[0].email = "updated@example.test"
  assert.deepEqual(await f.accept(), { status: "unavailable" })
  f.state().users[0].email = "teammate@example.test"
  f.setTime("2030-01-01T06:00:00Z")
  assert.deepEqual(await f.accept(), { status: "unavailable" })
  assert.equal(f.state().memberships.length, 2)
})

test("only a current owner can send, revoke, or resend the selected practice's invitation", async () => {
  const f = fixture()
  assert.equal(await f.send({ role: "OWNER" }), "invalid")
  assert.equal(await f.send({ email: "person@example.test,group:;" }), "invalid")
  assert.equal(await f.send({ actorId: "teammate" }), "denied")
  assert.equal(await f.send(), "sent")
  assert.equal(await f.send(), "alreadyIssued")
  assert.equal(await f.manage("revoke", { actorId: "teammate", practiceId: "other" }), "unavailable")
  f.state().memberships[0].role = "STAFF"
  assert.equal(await f.manage("resend"), "denied")
  assert.equal(await f.manage("revoke"), "denied")
  assert.equal(f.messages.length, 1)
})

test("an administration successor uses the retained coverage for ordinary invitations and needs a grant to sponsor", async () => {
  const f = fixture()
  f.state().memberships[0].practice = { billingDelegatedAt: new Date("2030-01-01T00:00:00Z") }
  f.state().memberships.push({ practiceId: "studio", userId: "former-owner", role: "THERAPIST" })
  f.setQualifier("former-owner")
  f.subscribers.add("former-owner")
  f.subscribers.delete("owner")
  assert.equal(await f.send({ role: "THERAPIST", sponsorship: { amountChoiceId: "synthetic" } }), "sponsorshipUnavailable")
  assert.deepEqual(f.state().invitations, [])
  assert.equal(await f.send(), "sent")
  f.subscribers.delete("former-owner")
  f.subscribers.add("owner")
  assert.equal(await f.send({ email: "later@example.test" }), "featureUnavailable")
  assert.equal(await f.manage("resend"), "featureUnavailable")
  assert.equal(await f.manage("revoke"), "revoked")
  assert.equal(f.messages.length, 1)
})

test("revocation blocks the original link and resend rotates it for the original mailbox and role", async () => {
  const f = fixture()
  await f.send({ role: "THERAPIST" })
  const oldToken = f.messages[0].token
  assert.equal(await f.manage("revoke"), "revoked")
  assert.deepEqual(await f.accept(), { status: "unavailable" })
  assert.equal(await f.manage("resend"), "unavailable")
  assert.equal(await f.manage("resend", { revision: 2 }), "sent")
  assert.equal(await f.manage("resend", { revision: 2 }), "unavailable")
  assert.deepEqual(f.messages.map(({ email }) => email), ["teammate@example.test", "teammate@example.test"])
  assert.notEqual(f.messages[1].token, oldToken)
  assert.deepEqual(await f.accept("teammate", oldToken), { status: "unavailable" })
  assert.deepEqual(await f.accept(), { status: "accepted", practiceId: "studio" })
  assert.equal(f.state().memberships.at(-1).role, "THERAPIST")
})

test("disabled delivery creates no invitation, and ambiguous delivery is never automatically retried", async () => {
  const f = fixture()
  f.dependencies.deliver = undefined
  assert.equal(await f.send(), "deliveryDisabled")
  assert.equal(f.state().invitations.length, 0)
  let attempts = 0
  f.dependencies.deliver = async () => { attempts += 1; throw new Error("fictional timeout") }
  assert.equal(await f.send(), "deliveryFailed")
  assert.equal(attempts, 1)
  assert.equal(await f.send(), "alreadyIssued")
  assert.equal(attempts, 1)
})

test("browsers can send, revoke, resend, and accept across a token-free sign-in handoff", { timeout: 30_000 }, async (t) => {
  const previousSecret = process.env.AUTH_SECRET
  process.env.AUTH_SECRET = "synthetic-handoff-browser-key"
  t.after(() => {
    if (previousSecret === undefined) delete process.env.AUTH_SECRET
    else process.env.AUTH_SECRET = previousSecret
  })
  const f = fixture()
  const requests = new AsyncLocalStorage()
  const getCurrentSession = async () => {
    const id = requests.getStore().cookieHeader.match(/fixture-user=([\w-]+)/)?.[1]
    return id ? { user: { id, emailVerified: true } } : null
  }
  const cookies = async () => ({
    get(name) {
      const entry = requests.getStore().cookieHeader.split("; ")
        .find((value) => value.startsWith(`${name}=`))
      return entry ? { value: entry.slice(name.length + 1) } : undefined
    },
    set(name, value, options) {
      requests.getStore().response.setHeader("Set-Cookie",
        `${name}=${value}; Max-Age=${options.maxAge}; Path=${options.path}; HttpOnly; SameSite=Lax`)
    },
  })
  const active = {
    "/calendar/team": "app/calendar/team/page.tsx",
    "/calendar/invitation": "app/calendar/invitation/page.tsx",
  }
  const load = createCompiledModuleLoader(import.meta.url)
  const compile = async (path, dependencies) =>
    load(await readFile(new URL(`../${path}`, import.meta.url), "utf8"), path, dependencies)
  class Redirect extends Error {}
  const calendarPracticeNavigation = await import("../lib/calendar-practice-navigation.ts")
  const shared = {
    "next/headers": { cookies },
    "@/lib/practice-invitation-handoff": invitationHandoff,
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/calendar-practice-navigation": calendarPracticeNavigation,
    "@/lib/practice-invitation-mail": { getPracticeInvitationDelivery: () => f.dependencies.deliver },
    "@/lib/supporter-sponsorship/terms": { ...await import("../lib/supporter-sponsorship/terms.ts"), sponsorshipEnabled: () => true },
    "../sponsorship/terms-options": { SponsorshipTermsOptions: () => jsx("p", { children: "Choose sponsorship terms" }) },
    "@/lib/membership": membership,
    "@/lib/practice-scheduling-access": practiceSchedulingAccess,
    "@/lib/practice-invitations": { acceptPracticeInvitation, managePracticeInvitation, validPracticeInviteToken },
  }
  const actions = await compile("app/calendar/team/actions.ts", {
    ...shared,
    "@/auth": { getCurrentSession },
    "@/lib/prisma": { prisma: {} },
    "@/lib/practice-departures": {},
    "@/lib/practice-departure-mail": {},
    "@/lib/practice-invitation-transaction": { withPracticeInvitationTransaction: f.dependencies.transaction },
    "@/lib/supporter-sponsorship/transaction": await import("../lib/supporter-sponsorship/transaction.ts"),
    "@/lib/sidebar-calendar-context": { clearSidebarCalendarContextCache() {} },
    "../actions/access": { fieldString: (form, key) => form.get(key)?.trim() ?? "" },
    "../actions/revalidation": { revalidateCalendarRoutes() {} },
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect(path) { throw new Redirect(path) } },
  })
  const dispatch = {
    "/calendar/team": actions.managePracticeInvitationAction,
    "/calendar/invitation": actions.acceptPracticeInvitationAction,
  }
  const formPaths = new Map(Object.entries(dispatch).map(([path, action]) => [action, path]))
  const renderElement = (render) => (type, props, key) => type === "form" && formPaths.has(props.action)
    ? render(type, { ...props, action: formPaths.get(props.action), method: "post" }, key)
    : render(type, props, key)
  const practices = { studio: "Studio Practice", other: "Independent Practice" }
  const dependencies = {
    ...shared,
    "react/jsx-runtime": { jsx: renderElement(jsx), jsxs: renderElement(jsxs) },
    "next/link": ({ href, children }) => jsx("a", { href, children }),
    "@/lib/seo": { PRIVATE_ROUTE_METADATA: {} },
    "@/lib/rsc-session": { getCurrentRscSession: getCurrentSession },
    "@/lib/prisma": { prisma: {
      ...f.entitlementReads,
      practice: f.practice,
      practiceMembership: { findMany: async () => [], findFirst: async ({ where }) => {
        const row = f.state().memberships.find(({ userId, practiceId }) =>
          userId === (where.userId ?? where.id) && (!where.practiceId || where.practiceId === practiceId))
        return row && { ...row, practice: { ...row.practice, name: practices[row.practiceId], timezone: "UTC" } }
      } },
      practiceSupporterSponsorship: { findFirst: async () => null },
      practiceInvitation: { findMany: async ({ where }) =>
        f.state().invitations.filter(({ practiceId }) => practiceId === where.practiceId) },
    } },
    "@/components/ui/app-surface": { AppSurface: ({ title, description, children }) =>
      jsxs("section", { children: [jsx("h1", { children: title }), jsx("p", { children: description }), children] }) },
    "@/components/ui/button": { Button: ({ asChild, ...props }) => asChild ? props.children : jsx("button", props) },
    "@/components/ui/label": { Label: (props) => jsx("label", props) },
    "@/components/ui/input": { Input: (props) => jsx("input", props) },
    "../calendar-operator-shell": { CalendarOperatorShell: ({ children }) => jsx("main", { children }) },
    "./handover-panel": { PracticeHandoverPanel: () => null },
    "./actions": actions,
    "../team/actions": actions,
  }
  const pages = Object.fromEntries(await Promise.all(Object.entries(active).map(async ([route, path]) =>
    [route, (await compile(path, dependencies)).default])))
  const server = createServer((request, response) => requests.run({ cookieHeader: request.headers.cookie ?? "", response }, async () => {
    try {
      const url = new URL(request.url, "http://localhost")
      if (request.method === "POST" && dispatch[url.pathname]) {
        const body = []
        for await (const chunk of request) body.push(chunk)
        const form = new FormData()
        for (const [key, value] of new URLSearchParams(Buffer.concat(body).toString())) form.append(key, value)
        await dispatch[url.pathname](form)
        throw new Error("Expected the action to redirect")
      }
      if (pages[url.pathname]) {
        const props = { searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) }
        const html = renderToStaticMarkup(await pages[url.pathname](props))
        return response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html)
      }
      if (url.pathname === "/login") return response.end("Sign-in fixture destination")
      if (url.pathname === "/calendar") return response.end("Calendar fixture destination")
      response.writeHead(404).end()
    } catch (error) {
      if (error instanceof Redirect) response.writeHead(303, { Location: error.message }).end()
      else response.writeHead(500).end(String(error))
    }
  }))
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  let browser
  try {
    browser = await chromium.launch()
    const signedIn = async (user) => {
      const page = await browser.newPage()
      await page.context().addCookies([{ name: "fixture-user", value: user, url: origin }])
      await page.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
      return page
    }
    const owner = await signedIn("owner")
    f.state().memberships[0].practice = { billingDelegatedAt: new Date("2030-01-01T00:00:00Z") }
    f.state().memberships.push({ practiceId: "studio", userId: "former-owner", role: "THERAPIST" })
    f.setQualifier("former-owner")
    f.subscribers.add("former-owner")
    f.subscribers.delete("owner")
    await owner.goto(`${origin}/calendar/team?practice=studio`)
    await expect(owner.getByText("Choose sponsorship terms")).toHaveCount(0)
    await owner.getByLabel("Teammate email").fill("teammate@example.test")
    await owner.getByLabel("Practice role", { exact: true }).selectOption("STAFF")
    await owner.getByRole("button", { name: "Send invitation" }).click()
    await expect(owner.getByRole("status")).toHaveText("Invitation email sent.")
    const firstLink = `${origin}/calendar/invitation?token=${f.messages[0].token}`
    f.subscribers.delete("former-owner")
    f.subscribers.add("owner")
    await owner.reload()
    await expect(owner.getByText("This practice’s membership coverage does not currently include invitations.")).toBeVisible()
    await expect(owner.getByRole("button", { name: "Send invitation" })).toHaveCount(0)
    await expect(owner.getByRole("button", { name: "Resend" })).toHaveCount(0)
    await owner.getByRole("button", { name: "Revoke" }).click()
    await expect(owner.getByRole("status")).toHaveText("Invitation revoked.")

    const invitee = await signedIn("teammate")
    await invitee.goto(firstLink)
    await invitee.getByRole("button", { name: "Accept invitation" }).click()
    await expect(invitee.getByText(/invitation is unavailable/)).toBeVisible()
    f.subscribers.add("former-owner")
    f.subscribers.delete("teammate")
    await owner.reload()
    await owner.getByRole("button", { name: "Resend" }).click()
    await expect(owner.getByRole("status")).toHaveText("Invitation email sent.")
    const currentLink = `${origin}/calendar/invitation?token=${f.messages[1].token}`

    const wrongAccount = await signedIn("wrong")
    await wrongAccount.goto(currentLink)
    await wrongAccount.getByRole("button", { name: "Accept invitation" }).click()
    await expect(wrongAccount.getByText(/invitation is unavailable/)).toBeVisible()

    await invitee.context().clearCookies()
    await invitee.goto(currentLink)
    await expect(invitee.getByRole("button", { name: "Sign in to accept" })).toBeVisible()
    assert.equal((await invitee.context().cookies()).length, 0, "initial GET must not create a handoff")
    await invitee.getByRole("button", { name: "Sign in to accept" }).click()
    await expect(invitee).toHaveURL(`${origin}${PRACTICE_INVITATION_LOGIN_PATH}`)
    const cookiesAfterPost = await invitee.context().cookies()
    assert.equal(cookiesAfterPost.length, 1)
    assert.equal(cookiesAfterPost[0].httpOnly, true)
    assert.ok(!cookiesAfterPost[0].value.includes(f.messages[1].token))
    await invitee.context().addCookies([{ name: "fixture-user", value: "teammate", url: origin }])
    await invitee.goto(`${origin}/calendar/invitation`)
    await invitee.reload()
    assert.ok(!f.state().invitations[0].acceptedAt)
    assert.ok(!(await invitee.content()).includes(f.messages[1].token))
    await invitee.getByRole("button", { name: "Accept invitation" }).click()
    await expect(invitee).toHaveURL(`${origin}/calendar?practice=studio`)
    await invitee.goto(`${origin}/calendar/team?practice=studio`)
    await expect(invitee.getByRole("heading", { name: "Studio Practice" })).toBeVisible()
    await expect(invitee.getByText("Your practice role is Staff.")).toBeVisible()
    await expect(invitee.getByRole("button", { name: "Send invitation" })).toHaveCount(0)
    await invitee.getByRole("link", { name: "Back to Calendar" }).click()
    await expect(invitee).toHaveURL(`${origin}/calendar?practice=studio`)
    await invitee.goto(`${origin}/calendar/team?practice=other`)
    await expect(invitee.getByText("Your practice role is Owner.")).toBeVisible()

    await invitee.goto(currentLink)
    await invitee.getByRole("button", { name: "Accept invitation" }).click()
    await expect(invitee.getByText("This invitation has already been used.")).toBeVisible()
    f.state().memberships = f.state().memberships.filter(({ practiceId, userId }) =>
      practiceId !== "studio" || userId !== "teammate")
    await invitee.goto(`${origin}/calendar/team?practice=studio`)
    await expect(invitee.getByText("Choose a practice you belong to in Calendar.")).toBeVisible()
  } finally {
    try { await browser?.close() } finally { await new Promise((resolve) => server.close(resolve)) }
  }
})

test("carries an invitation across sign-in in an expiring cookie with a token-free callback", (t) => {
  const token = "x".repeat(43)
  const previousSecret = process.env.AUTH_SECRET
  process.env.AUTH_SECRET = "synthetic-handoff-test-key"
  t.after(() => {
    if (previousSecret === undefined) delete process.env.AUTH_SECRET
    else process.env.AUTH_SECRET = previousSecret
  })
  let current
  let writes = 0
  const cookieStore = {
    get: (name) => name === current?.name ? current : undefined,
    set(name, value, options) {
      writes += 1
      current = { name, value, options }
    },
  }
  const now = Date.UTC(2026, 10, 30)
  assert.equal(writePracticeInvitationHandoff(cookieStore, token, now), true)
  assert.ok(!current.value.includes(token))
  assert.equal(current.options.httpOnly, true)
  assert.equal(current.options.sameSite, "lax")
  assert.equal(current.options.path, "/calendar/invitation")
  assert.equal(new URL(PRACTICE_INVITATION_LOGIN_PATH, "https://example.test").searchParams.get("callbackUrl"), "/calendar/invitation")
  assert.equal(readPracticeInvitationHandoff(cookieStore, now + 1), token)
  assert.equal(readPracticeInvitationHandoff(cookieStore, now + 2), token)
  assert.equal(writes, 1)
  assert.equal(readPracticeInvitationHandoff(cookieStore, now + 600_000), null)
  clearPracticeInvitationHandoff(cookieStore)
  assert.equal(readPracticeInvitationHandoff(cookieStore, now), null)
  assert.equal(current.options.maxAge, 0)
})
