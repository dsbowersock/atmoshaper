import { attestProductionRuntimeTarget } from "@/lib/production-target-attestation.mjs"

export const dynamic = "force-dynamic"

/** Verify the configured production target for an authorized operator. */
export function GET(request: Request) {
  return new Response(null, {
    status: attestProductionRuntimeTarget(request.headers),
    headers: { "Cache-Control": "no-store" },
  })
}
