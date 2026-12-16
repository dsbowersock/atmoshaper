import { getAccountTabHref } from "@/lib/account-page"
import Link from "next/link"
import { Activity, ClipboardCheck, ClipboardList, FileText, Footprints, HeartPulse, LifeBuoy, LockKeyhole, ShieldCheck } from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { AppInset, AppPageShell, AppSurface, appCalloutClassName } from "@/components/ui/app-surface"
import { Badge } from "@/components/ui/badge"
import { createPublicPageMetadata } from "@/lib/seo"

export const metadata = createPublicPageMetadata("/notes")

const noteTypes = [
  {
    title: "S.O.A.P. Notes",
    description: "Create and save session notes in the encrypted professional-record vault.",
    icon: FileText,
    href: "/notes/soap",
    available: true,
    roadmapLabel: "Voice notes goal",
    roadmapDescription: "Member support helps fund local transcription experiments and therapist-reviewed SOAP drafting.",
  },
  {
    title: "Intake Forms",
    description: "Build templates, fill tablet forms, and link intake documents inside the shared vault.",
    icon: ClipboardList,
    href: "/notes/intake",
    available: true,
    roadmapLabel: "Conversation transcription goal",
    roadmapDescription: "A future consent-first transcription helper should make intake conversations easier to turn into usable notes.",
  },
  {
    title: "Client Journal",
    description: "Track pain, sensation, and incidents in encrypted local records.",
    icon: HeartPulse,
    href: "/notes/journal",
    available: true,
    roadmapLabel: "",
    roadmapDescription: "",
  },
  {
    title: "Range of Motion",
    description: "Capture manual or phone-orientation movement measurements in the vault.",
    icon: Activity,
    href: "/notes/rom",
    available: true,
    roadmapLabel: "",
    roadmapDescription: "",
  },
]

const plannedTools = [
  { title: "Postural Assessment", description: "Structured observations and photo-free posture notes.", icon: Activity },
  { title: "Muscle Testing", description: "Scope-aware strength and response tracking.", icon: ClipboardCheck },
  { title: "Gait Assessment", description: "Walking observations that stay in the local record.", icon: Footprints },
  { title: "Orthopedic Tests", description: "Therapist-entered test notes with review prompts.", icon: Activity },
]

const documentationProofs = [
  {
    title: "One encrypted browser vault",
    description: "SOAP, intake, journal, and ROM records use the shared local professional-record vault.",
    icon: LockKeyhole,
  },
  {
    title: "Massage intake to SOAP continuity",
    description: "Selected intake responses can seed a therapist-reviewed SOAP draft on the same device.",
    icon: ClipboardList,
  },
  {
    title: "Hosted clinical sync is not active",
    description: "AtmoShaper does not upload therapist professional records in this alpha.",
    icon: ShieldCheck,
  },
] as const

/** Show local tools while routing locked accounts through the existing capability-access destinations. */
export default async function NotesPage() {
  const session = await getCurrentSession()
  const canUseLocalClinicalTools = Boolean(session?.user?.capabilities?.canUseLocalClinicalTools)
  const lockedHref = session?.user?.id ? getAccountTabHref("membership", "/notes") : "/login"
  const membershipHref = session?.user?.id ? getAccountTabHref("membership", "/notes") : "/pricing"

  return (
    <AppPageShell title="Local-First Documentation" contentClassName="gap-6">
        <AppSurface
          title="Local-first massage documentation"
          description={
            <>
              AtmoShaper&apos;s alpha documentation tools are built for therapist-controlled local records: SOAP notes, massage intake forms, client journals, and range-of-motion records stay in an encrypted browser vault unless you explicitly export them.
            </>
          }
          icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
          badge="Local-first alpha"
          className={appCalloutClassName}
        >
          <div className="grid gap-3 md:grid-cols-3">
            {documentationProofs.map((proof) => {
              const Icon = proof.icon
              return (
                <AppInset key={proof.title} className="space-y-2 p-3 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2 font-medium text-foreground">
                    <Icon className="h-4 w-4 text-brand-orange" aria-hidden="true" />
                    <span>{proof.title}</span>
                  </div>
                  <p>{proof.description}</p>
                </AppInset>
              )
            })}
          </div>
        </AppSurface>

        <AppSurface
          title={canUseLocalClinicalTools ? "PHI stays under user control" : "Documentation access required"}
          description={
            <>
                AtmoShaper stores therapist documentation in one encrypted local professional-record vault in this alpha. Using these tools requires documentation access on your account. A Supporter membership funds development but does not unlock these tools.
            </>
          }
          icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
          className={appCalloutClassName}
        />

        <div className="grid gap-4 md:grid-cols-2">
          {noteTypes.map((note) => {
            const Icon = note.icon
            const href = canUseLocalClinicalTools ? note.href : lockedHref
            return (
              <Link key={note.href} href={href}>
                <AppSurface
                  title={note.title}
                  description={note.description}
                  icon={<Icon className="h-5 w-5" aria-hidden="true" />}
                  className="h-full transition-colors hover:bg-accent"
                >
                    {note.roadmapLabel ? (
                      <div className="mb-3 rounded-md border border-brand-orange/35 bg-primary/10 p-3">
                        <Badge variant="outline" className="mb-2 border-brand-orange/40 text-brand-orange">
                          {note.roadmapLabel}
                        </Badge>
                        <p className="text-sm text-muted-foreground">{note.roadmapDescription}</p>
                      </div>
                    ) : null}
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      {!canUseLocalClinicalTools ? <LockKeyhole className="h-4 w-4" aria-hidden="true" /> : null}
                      <span>{canUseLocalClinicalTools ? `Open ${note.title.toLowerCase()}` : "Documentation access required"}</span>
                    </p>
                </AppSurface>
              </Link>
            )
          })}
        </div>

        <AppSurface
          title="More documentation tools we want to build"
          description="These are roadmap tools, not hidden features. Member support helps turn them into careful, useful workflows."
        >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {plannedTools.map((tool) => {
                const Icon = tool.icon
                return (
                  <AppInset key={tool.title} className="min-h-24 space-y-2 p-3 text-sm text-muted-foreground">
                    <div className="flex items-center gap-3 font-medium text-foreground">
                      <Icon className="h-4 w-4 text-brand-orange" />
                      <span>{tool.title}</span>
                    </div>
                    <p>{tool.description}</p>
                  </AppInset>
                )
              })}
            </div>
        </AppSurface>

        <Link href={membershipHref}>
          <AppSurface
            title="Help fund careful documentation features"
            description={
              <>
                Memberships help fund the legal, security, and compliance work needed for advanced documentation features like voice notes, SOAP assistance, and future managed sync.
              </>
            }
            icon={<LifeBuoy className="h-5 w-5" aria-hidden="true" />}
            className="transition-colors hover:bg-accent"
          >
              <p className="text-sm text-muted-foreground">{session?.user?.id ? "Open membership" : "View memberships"}</p>
          </AppSurface>
        </Link>
    </AppPageShell>
  )
}
