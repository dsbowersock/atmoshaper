import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { PRACTICE_DISCOVERY_MAX_OFFSET, PRACTICE_DISCOVERY_PATH, PRACTICE_DISCOVERY_QUERY_MAX, readPublicPracticeDiscovery } from "@/lib/public-practice-discovery"
import { safeErrorCode } from "@/lib/safe-error-code"
import { createNoindexPageMetadata } from "@/lib/seo"

export const dynamic = "force-dynamic"
export const metadata = createNoindexPageMetadata({
  title: "Find a practice | AtmoShaper",
  description: "Find practices and services that offer online booking through AtmoShaper.",
  canonicalPath: PRACTICE_DISCOVERY_PATH,
})

export default async function FindAPracticePage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; after?: string | string[] }>
}) {
  const { q, after } = await searchParams
  const query = typeof q === "string" ? q.trim().slice(0, PRACTICE_DISCOVERY_QUERY_MAX) : ""
  const from = typeof after === "string" && /^[1-9][0-9]*$/.test(after) ? Number(after) : 0
  const offset = from <= PRACTICE_DISCOVERY_MAX_OFFSET ? from : 0
  const result = await isCalendarDatabaseReady()
    ? await readPublicPracticeDiscovery(prisma, query, offset).catch((error: unknown) => {
      console.error("Public practice discovery read failed.", { code: safeErrorCode(error) })
      return null
    })
    : null
  const nextSearch = result?.nextOffset ? new URLSearchParams({ ...(query && { q: query }), after: String(result.nextOffset) }) : null

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="grid gap-4">
        <h1 className="text-3xl font-semibold text-foreground">Find a practice</h1>
        <form action={PRACTICE_DISCOVERY_PATH} method="get" className="grid max-w-xl items-end gap-2 sm:grid-cols-[1fr_auto]">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="practice-search">Practice, location, or service</Label>
            <Input id="practice-search" name="q" type="search" defaultValue={query} maxLength={PRACTICE_DISCOVERY_QUERY_MAX} />
          </div>
          <Button type="submit">Search</Button>
        </form>
        {query && <Link href={PRACTICE_DISCOVERY_PATH} className="w-fit text-sm text-primary underline">Clear search</Link>}
      </header>
      {result === null ? (
        <p role="status" className="text-muted-foreground">Practice discovery is temporarily unavailable.</p>
      ) : result.listings.length === 0 ? (
        <p role="status" className="text-muted-foreground">{nextSearch ? "No bookable practices on this page."
          : query ? "No bookable practices match this search." : "No practices are listed yet."}</p>
      ) : (
        <section aria-label="Bookable practices" className="grid items-start gap-4 md:grid-cols-2">
          {result.listings.map((practice) => (
            <AppSurface key={practice.href} title={<h2 className="break-words [overflow-wrap:anywhere]">{practice.name}</h2>} description={practice.locationLabel ?? undefined}>
              <ul className="grid gap-1">
                {practice.offers.map(({ name, durationMinutes, href }) => (
                  <li key={href}>
                    <Link prefetch={false} href={href} className="block break-words rounded-md px-2 py-2.5 text-sm text-primary underline hover:bg-muted">
                      {name} · {durationMinutes} min
                    </Link>
                  </li>
                ))}
              </ul>
              <Button asChild variant="outline" className="w-fit max-w-full whitespace-normal">
                <Link prefetch={false} href={practice.href} aria-label={`Open booking page for ${practice.name}`}>Open booking page</Link>
              </Button>
            </AppSurface>
          ))}
        </section>
      )}
      {nextSearch ? (
        <Link href={`${PRACTICE_DISCOVERY_PATH}?${nextSearch}`} className="w-fit text-sm text-primary underline">More practices</Link>
      ) : result && result.listings.length === result.limit && (
        <p className="text-sm text-muted-foreground">Showing {result.limit} practices. Search by name, location, or service to narrow results.</p>
      )}
    </div>
  )
}
