import Link from "next/link"
import { getAccountTabHref } from "@/lib/account-page"
import { Button } from "@/components/ui/button"

/** Keeps optional guided setup and direct account editing available from App layout. */
export function AccountSetupOptions({ returnPath }: { returnPath?: string }) {
  return (
    <section aria-labelledby="account-setup-heading">
      <h2 id="account-setup-heading" className="mb-2 text-base font-semibold">Account setup</h2>
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-3.5">
        <div className="min-w-0 basis-full lg:flex-1 lg:basis-52">
          <p className="text-sm font-medium">Guided setup</p>
          <p className="mt-1 text-sm text-muted-foreground">Start or continue setup for role-based shortcuts and preferences.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href="/onboarding">Open guided setup</Link></Button>
          <Button asChild variant="ghost"><Link href={getAccountTabHref("profile", returnPath)}>Edit profile</Link></Button>
          <Button asChild variant="ghost"><Link href={getAccountTabHref("credentials", returnPath)}>Credentials</Link></Button>
        </div>
      </div>
    </section>
  )
}
