import { sponsorshipEnabled } from "@/lib/supporter-sponsorship/terms"
import Link from "next/link"
import { Suspense } from "react"
import {
  BadgeCheck,
  CreditCard,
  Database,
  FileCheck2,
  GraduationCap,
  Shield,
  ShieldAlert,
  Sparkles,
  UserRound,
} from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { requestCredentialVerificationAction, saveProfileAction } from "@/app/account/actions"
import { AccountAppSettingsPanel, LocalTherapistDefaultsPanel } from "@/app/account/app-settings-panel"
import { AccountSettingsShell } from "@/app/account/account-settings-shell"
import { MembershipReturnStatus } from "@/app/account/membership-return-status"
import { PreferenceSync } from "@/app/account/preference-sync"
import {
  SecurityPanel,
  type TwoFactorGoogleReauthPurpose,
} from "@/app/account/security/security-panel"
import { SignOutButton } from "@/app/account/sign-out-button"
import { SupporterInterestsPanel } from "@/app/account/supporter-interests-panel"
import { BackgroundCommercePanel } from "@/components/account/BackgroundCommercePanel"
import { BackgroundSubscriptionPanel } from "@/components/account/BackgroundSubscriptionPanel"
import { backgroundSubscriptionConfig } from "@/lib/background-subscription/config"
import { PendingSubmissionForm, PendingSubmitButton } from "@/components/forms/pending-submission-form"
import { accountPageTabs, formatAccountDate, getAccountTabHref, getSettingsCategoryGroups, getSettingsReturnPath, selectAccountTab } from "@/lib/account-page"
import { getAccountSurfaceData } from "@/lib/account-surface-data"
import { BILLING_PORTAL_DESTINATIONS } from "@/lib/billing-portal-destinations"
import { getLegalDocumentByKey, legalDocumentAcceptanceId } from "@/lib/legal-documents"
import { US_MASSAGE_JURISDICTIONS } from "@/lib/license-verification"
import { BACKGROUND_SUBSCRIPTION_LEVEL, FEATURE_KEYS, resolveMembershipPricingMode } from "@/lib/membership"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import { getPublicLaunchControls, SUPPORTER_CHECKOUT_PAUSED_MESSAGE } from "@/lib/public-launch-controls"
import type { AccountRole, VerificationStatus } from "@/lib/domain-types"
import { cn } from "@/lib/utils"
import {
  SettingsActionLink,
  SettingsRow,
  SettingsStatusTile,
  SettingsSurface,
  settingsInsetClassName,
  settingsSurfaceClassName,
} from "@/components/account/settings-surfaces"
import { MembershipPricingCards } from "@/components/membership/pricing-cards"
import { AppNotice } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader } from "@/components/ui/loader"

type AccountPageProps = {
  searchParams?: Promise<{
    backgroundBilling?: string
    billing?: string
    checkout?: string
    credential?: string
    legal?: string
    portal?: string
    profile?: string
    reauth?: string
    settingsFrom?: string
    tab?: string
    view?: string
  }>
}

type AccountNoticeInput = {
  billing?: string
  checkout?: string
  credential?: string
  legal?: string
  portal?: string
  profile?: string
  returnKind?: "checkout" | "portal" | null
}

type NormalizedAccountReturnState = {
  kind: "checkout" | "portal" | null
  notice: AccountNoticeInput
}

/**
 * Selects exactly one account-return owner. Controller returns outrank notices,
 * and Checkout success wins when malformed input contains both controllers.
 */
function normalizeAccountReturnState(params: {
  billing?: string
  checkout?: string
  credential?: string
  legal?: string
  portal?: string
  profile?: string
} | undefined): NormalizedAccountReturnState {
  if (params?.checkout === "success") {
    return { kind: "checkout", notice: {} }
  }
  if (params?.portal === "returned") {
    return { kind: "portal", notice: {} }
  }
  if (params?.checkout === "cancelled") {
    return { kind: null, notice: { checkout: "cancelled" } }
  }
  if (
    params?.portal === "customer-not-found"
    || params?.portal === "subscription-not-found"
    || params?.portal === "sponsorship-scheduled"
    || params?.portal === "error"
  ) {
    return { kind: null, notice: { portal: params.portal } }
  }
  if (params?.legal === "therapist-agreement-required") {
    return { kind: null, notice: { legal: params.legal } }
  }
  if (params?.profile === "saved" || params?.profile === "save-failed") {
    return { kind: null, notice: { profile: params.profile } }
  }
  if (params?.credential === "submitted" || params?.credential === "submit-failed") {
    return { kind: null, notice: { credential: params.credential } }
  }
  if (params?.billing) {
    return { kind: null, notice: { billing: params.billing } }
  }
  return { kind: null, notice: {} }
}

export default async function AccountPage({ searchParams }: AccountPageProps) {
  const params = await searchParams
  const googleReauthReturnHint = twoFactorGoogleReauthReturnHint(params?.reauth)
  const returnState = normalizeAccountReturnState(params)
  const session = await getCurrentSession()
  const defaultTab = selectAccountTab(params?.tab, {
    billing: params?.billing,
    checkout: params?.checkout,
    legal: params?.legal,
    portal: params?.portal,
  })
  const signedInUser = session?.user?.id ? session.user : null
  const returnPath = getSettingsReturnPath(params?.settingsFrom)
  const section = accountPageTabs.find(({ id }) => id === defaultTab) ?? accountPageTabs[0]
  const showMobileIndex = params?.view === "categories" && defaultTab === "app-settings"
  const notice = signedInUser && returnState.kind
    ? <MembershipReturnStatus kind={returnState.kind} />
    : returnState.kind || Object.keys(returnState.notice).length > 0
      ? <AccountNotice {...returnState.notice} returnKind={returnState.kind} />
      : null

  return (
    <AccountSettingsShell
      section={section}
      groups={getSettingsCategoryGroups(Boolean(signedInUser))}
      returnPath={returnPath}
      showMobileIndex={showMobileIndex}
      notice={notice}
    >
      {signedInUser ? (
        <Suspense fallback={<AccountTabLoading />}>
          <ActiveAccountTab
            tabId={defaultTab}
            userId={signedInUser.id}
            sessionUser={signedInUser as AccountSessionUser}
            googleReauthReturnHint={googleReauthReturnHint}
            backgroundBilling={params?.backgroundBilling}
            returnPath={returnPath}
          />
        </Suspense>
      ) : <SignedOutAccountTab tabId={defaultTab} returnPath={returnPath} />}
    </AccountSettingsShell>
  )
}

type AccountSessionUser = {
  id: string
  name?: string | null
  email?: string | null
  emailVerified?: boolean | Date | null
  image?: string | null
  role: AccountRole
  roles?: AccountRole[]
  roleAssignments?: Array<{ role: AccountRole; status: VerificationStatus }>
  capabilities?: {
    canManageAnatomyContent?: boolean
    canUsePremiumBackgrounds?: boolean
    hasActiveMembershipBenefits?: boolean
  }
  twoFactorEnabled?: boolean
}

function AccountTabLoading() {
  return (
    <SettingsSurface title="Loading account section" description="Preparing this account section.">
      <div className="flex min-h-20 items-center justify-center">
        <Loader label="Loading account section" />
      </div>
    </SettingsSurface>
  )
}

const signedOutAccountPrompts: Record<string, string> = {
  overview: "Sign in to sync your account",
  profile: "Sign in to manage profile defaults",
  security: "Sign in to manage security",
  credentials: "Sign in to verify credentials",
  activity: "Sign in to review account activity",
  sync: "Sign in to sync account data",
  "orders-invoices": "Sign in to review orders and purchases",
  tools: "Sign in to use account tools",
}

/** Keeps guarded direct links useful while the guest index shows usable settings. */
function SignedOutAccountTab({ tabId, returnPath }: { tabId: string; returnPath: string }) {
  if (tabId === "app-settings") return <AccountAppSettingsPanel returnPath={returnPath} />
  if (tabId === "therapist-defaults") return <LocalTherapistDefaultsPanel />
  if (tabId === "membership") {
    return (
      <SignedOutAccountPrompt
        title="Sign in to manage membership and billing"
        description="Pricing can be viewed publicly, but checkout, subscription status, and billing portal access require an account."
        secondaryHref="/pricing"
        secondaryLabel="View pricing"
      />
    )
  }
  return <SignedOutAccountPrompt title={signedOutAccountPrompts[tabId] ?? signedOutAccountPrompts.overview} />
}

async function ActiveAccountTab({
  tabId,
  userId,
  sessionUser,
  googleReauthReturnHint,
  backgroundBilling,
  returnPath,
}: {
  tabId: string
  userId: string
  sessionUser: AccountSessionUser
  googleReauthReturnHint: TwoFactorGoogleReauthPurpose | null
  backgroundBilling?: string
  returnPath: string
}) {
  if (tabId === "profile") {
    return <ProfileTab userId={userId} sessionUser={sessionUser} />
  }

  if (tabId === "security") {
    return <SecurityTab userId={userId} sessionUser={sessionUser} googleReauthReturnHint={googleReauthReturnHint} />
  }

  if (tabId === "credentials") {
    return <CredentialsTab userId={userId} sessionUser={sessionUser} />
  }

  if (tabId === "activity") {
    return <ActivityTab userId={userId} sessionUser={sessionUser} />
  }

  if (tabId === "app-settings") {
    return <AccountAppSettingsPanel returnPath={returnPath} />
  }

  if (tabId === "therapist-defaults") {
    return <LocalTherapistDefaultsPanel />
  }

  if (tabId === "sync") {
    return <SyncTab userId={userId} sessionUser={sessionUser} />
  }

  if (tabId === "membership") {
    return <MembershipTab userId={userId} sessionUser={sessionUser} returnPath={returnPath} />
  }

  if (tabId === "orders-invoices") {
    return <BackgroundCommerceTab userId={userId} sessionUser={sessionUser} billingNotice={backgroundBilling} />
  }

  if (tabId === "tools") {
    return <ToolsTab sessionUser={sessionUser} />
  }

  return <OverviewTab userId={userId} sessionUser={sessionUser} returnPath={returnPath} />
}

function AccountIdentity({ user }: { user: AccountSessionUser }) {
  return (
    <span className="block space-y-0.5 break-words">
      <span className="block font-medium text-foreground">{user.name || `${PUBLIC_PRODUCT_IDENTITY.name} account`}</span>
      {user.email && <span className="block">{user.email}</span>}
    </span>
  )
}

async function OverviewTab({ userId, sessionUser, returnPath }: { userId: string; sessionUser: AccountSessionUser; returnPath: string }) {
  const data = await getAccountSurfaceData("overview", userId, sessionUser)

  return (
    <div className="space-y-5">

      <Card id="account-summary" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserRound className="h-5 w-5 text-brand-orange" aria-hidden="true" />
            Account summary
          </CardTitle>
          <CardDescription><AccountIdentity user={sessionUser} /></CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-3">
            <StatusTile label="Progress items" value={String(data.counts.progressCount)} />
            <StatusTile label="Achievements" value={String(data.counts.achievementCount)} />
            <StatusTile label="Templates" value={String(data.counts.templateCount)} />
            <StatusTile label="Security" value={sessionUser.twoFactorEnabled ? "2FA enabled" : "2FA available"} />
            <StatusTile label="Clinical sync" value="Local-first only" />
            <StatusTile label="Membership benefits" value={data.hasActiveMembershipBenefits ? "Active" : "Free access"} />
          </div>
        </CardContent>
      </Card>

      <Card id="quick-actions" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle>Quick actions</CardTitle>
          <CardDescription>Shortcuts to the account areas that usually need attention first.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <AccountActionLink
            href={getAccountTabHref("security", returnPath)}
            icon={<Shield className="h-4 w-4" aria-hidden="true" />}
            title="Review security"
            description={sessionUser.twoFactorEnabled ? "2FA is enabled. Review sign-in methods or backup codes." : "Add 2FA and confirm sign-in methods."}
          />
          <AccountActionLink
            href={getAccountTabHref("membership", returnPath)}
            icon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
            title="Manage membership and billing"
            description="Review pricing options, subscription status, and billing portal access."
          />
          <AccountActionLink
            href={getAccountTabHref("sync", returnPath)}
            icon={<FileCheck2 className="h-4 w-4" aria-hidden="true" />}
            title="Sync preferences"
            description="Save safe local settings to your account while clinical data stays local-first."
          />
          <AccountActionLink
            href={getAccountTabHref("credentials", returnPath)}
            icon={<BadgeCheck className="h-4 w-4" aria-hidden="true" />}
            title="Verify credentials"
            description="Submit license or student enrollment details for role access."
          />
          <AccountActionLink
            href="/onboarding"
            icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
            title="Guided account setup"
            description="Optional help with your preferences and shortcuts. You can also edit your profile and settings directly."
          />
          {sessionUser.capabilities?.canManageAnatomyContent ? (
            <AccountActionLink
              href="/admin/anatomy"
              icon={<Database className="h-4 w-4" aria-hidden="true" />}
              title="Open anatomy browser"
              description="Search and inspect the protected anatomy foundation database."
            />
          ) : null}
          <div className={cn(settingsInsetClassName, "p-4")}>
            <p className="text-sm font-medium">Session</p>
            <p className="mt-1 text-sm text-muted-foreground">End this browser session and return to the public home page.</p>
            <div className="mt-4">
              <SignOutButton />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

async function SecurityTab({
  userId,
  sessionUser,
  googleReauthReturnHint,
}: {
  userId: string
  sessionUser: AccountSessionUser
  googleReauthReturnHint: TwoFactorGoogleReauthPurpose | null
}) {
  const data = await getAccountSurfaceData("security", userId, sessionUser)

  return (
    <div className="space-y-5">
      <div id="security-settings">
        <SecurityPanel
          twoFactorEnabled={Boolean(sessionUser.twoFactorEnabled)}
          hasPasswordCredential={data.hasPasswordCredential}
          googleLinked={data.googleLinked}
          googleReauthReturnHint={googleReauthReturnHint}
        />
      </div>
    </div>
  )
}

/** Converts OAuth return state into display-only action context. */
function twoFactorGoogleReauthReturnHint(value: unknown): TwoFactorGoogleReauthPurpose | null {
  if (value === "two-factor-enroll") return "ENROLL_TWO_FACTOR"
  if (value === "two-factor-disable") return "DISABLE_TWO_FACTOR"
  if (value === "two-factor-backup-codes") return "REGENERATE_TWO_FACTOR_BACKUP_CODES"
  return null
}

async function ProfileTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("profile", userId, sessionUser)
  const profile = data.profile

  return (
    <div className="space-y-5">
      <Card id="profile-defaults" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle>Profile defaults</CardTitle>
          <CardDescription><AccountIdentity user={sessionUser} /></CardDescription>
          <CardDescription>
            These fields can pre-fill your own profile and documentation defaults. Do not enter client-identifying information here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Layout gaps ignore hidden Server Action metadata before hydration. */}
          <PendingSubmissionForm action={saveProfileAction} className="grid gap-5">
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="display_name">Display name</Label>
                <Input id="display_name" name="display_name" defaultValue={profile?.displayName ?? ""} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="therapist_name">Therapist name</Label>
                <Input id="therapist_name" name="therapist_name" defaultValue={profile?.therapistName ?? ""} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="therapist_location">Practice location</Label>
              <Input id="therapist_location" name="therapist_location" defaultValue={profile?.therapistLocation ?? ""} />
            </div>
            <div className="grid gap-5 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="license_number">License number</Label>
                <Input id="license_number" name="license_number" defaultValue={profile?.licenseNumber ?? ""} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="license_organization">Licensing organization</Label>
                <Input id="license_organization" name="license_organization" defaultValue={profile?.licenseOrganization ?? ""} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="npi_number">NPI number</Label>
                <Input id="npi_number" name="npi_number" defaultValue={profile?.npiNumber ?? ""} />
              </div>
            </div>
            <PendingSubmitButton className="justify-self-start" type="submit" idleLabel="Save profile" pendingLabel="Saving profile…" />
          </PendingSubmissionForm>
        </CardContent>
      </Card>
    </div>
  )
}

async function CredentialsTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("credentials", userId, sessionUser)
  const roleRows = data.roleAssignments
  const credentialVerifications = data.credentialVerifications
  const therapistAgreement = getLegalDocumentByKey("therapist-agreement")
  const therapistAgreementId = legalDocumentAcceptanceId(therapistAgreement)

  return (
    <div className="space-y-5">
      <Card id="role-verification" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BadgeCheck className="h-5 w-5 text-brand-orange" aria-hidden="true" />
            Role verification
          </CardTitle>
          <CardDescription>
            Ohio massage licenses can verify automatically. Student enrollment and other jurisdictions stay pending until {PUBLIC_PRODUCT_IDENTITY.name} can review the credential.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 md:grid-cols-2">
            {roleRows.map((roleRow) => (
              <StatusTile key={roleRow.role} label={formatRole(roleRow.role)} value={formatStatus(roleRow.status)} />
            ))}
          </div>

          {credentialVerifications.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Recent verification requests</h3>
              <div className="space-y-2">
                {credentialVerifications.map((verification) => {
                  const reasonLabel = verificationReasonLabel(verification.verificationPayload)
                  const proofSummary = verificationProofSummary(verification.verificationPayload)

                  return (
                    <div key={verification.id} className={cn(settingsInsetClassName, "p-3")}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">{formatCredentialKind(verification.kind)}</p>
                        <span className="rounded-sm border border-brand-orange/40 px-2 py-1 text-xs text-brand-orange">
                          {formatStatus(verification.status as VerificationStatus)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {[verification.jurisdictionCode, verification.issuingAuthority, verification.credentialNumber]
                          .filter(Boolean)
                          .join(" · ") || "Pending review"}
                      </p>
                      {reasonLabel ? <p className="mt-2 text-xs text-muted-foreground">Result: {reasonLabel}</p> : null}
                      {proofSummary ? <p className="mt-1 text-xs text-muted-foreground">{proofSummary}</p> : null}
                    </div>
                  )
                })}
              </div>
            </div>
          ) : null}

          <PendingSubmissionForm action={requestCredentialVerificationAction} className="grid gap-4 border-t border-border/80 pt-5 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="credential_kind">Credential type</Label>
              <select
                id="credential_kind"
                name="credential_kind"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                defaultValue="MASSAGE_LICENSE"
              >
                <option value="MASSAGE_LICENSE">Massage license</option>
                <option value="STUDENT_ENROLLMENT">Student enrollment</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="jurisdiction_code">State or jurisdiction</Label>
              <select
                id="jurisdiction_code"
                name="jurisdiction_code"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                defaultValue="OH"
              >
                {US_MASSAGE_JURISDICTIONS.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="credential_number">License or enrollment identifier</Label>
              <Input id="credential_number" name="credential_number" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="issuing_authority">Issuing school, board, or agency</Label>
              <Input id="issuing_authority" name="issuing_authority" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="legal_first_name">Legal first name</Label>
              <Input id="legal_first_name" name="legal_first_name" autoComplete="given-name" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="legal_middle_name">Legal middle name or initial</Label>
              <Input id="legal_middle_name" name="legal_middle_name" autoComplete="additional-name" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="legal_last_name">Legal last name</Label>
              <Input id="legal_last_name" name="legal_last_name" autoComplete="family-name" required />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="evidence_description">Evidence notes</Label>
              <Input
                id="evidence_description"
                name="evidence_description"
                placeholder="Example: enrollment letter dated 2026-05-01, or Ohio eLicense lookup available"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="student_start_date" className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-brand-orange" aria-hidden="true" />
                Student first day of class
              </Label>
              <Input id="student_start_date" name="student_start_date" type="date" />
            </div>
            <p className="text-xs text-muted-foreground md:col-span-2">
              Ohio massage license requests run an automatic eLicense check. Other jurisdictions and student enrollment remain pending for review.
            </p>
            <input type="hidden" name="acceptedLegalDocuments" value={therapistAgreementId} />
            <label className="flex gap-3 rounded-md border border-border/80 bg-background/70 p-3 text-sm text-muted-foreground md:col-span-2">
              <input type="checkbox" name="therapistAgreementAccepted" value="true" className="mt-1" required />
              <span>
                I agree to the{" "}
                <Link href={therapistAgreement.route} className="text-brand-orange underline-offset-4 hover:underline">
                  {therapistAgreement.label}
                </Link>{" "}
                before requesting professional or practice access.
              </span>
            </label>
            <div className="md:col-span-2">
              <PendingSubmitButton type="submit" variant="outline" idleLabel="Request verification" pendingLabel="Submitting verification…" />
            </div>
          </PendingSubmissionForm>
        </CardContent>
      </Card>
    </div>
  )
}

/** Renders the signed-in account's safe, support-facing change history. */
async function ActivityTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("activity", userId, sessionUser)

  return (
    <div className="space-y-5">
      <Card id="account-activity" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle>Account activity</CardTitle>
          <CardDescription>Changes made to your account and the support updates that explain them.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">No account activity yet.</p>
          ) : (
            <ol className="space-y-3">
              {data.activity.map((entry) => (
                <li key={entry.id} className={`${settingsInsetClassName} space-y-1 p-3`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="font-medium">{entry.title}</p>
                    <time dateTime={entry.occurredAt} className="text-xs text-muted-foreground">
                      {new Date(entry.occurredAt).toLocaleString()}
                    </time>
                  </div>
                  <p className="text-sm text-muted-foreground">{entry.explanation}</p>
                  {entry.effectiveValue ? <p className="text-sm">{entry.effectiveValue}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

async function MembershipTab({ userId, sessionUser, returnPath }: { userId: string; sessionUser: AccountSessionUser; returnPath?: string }) {
  const data = await getAccountSurfaceData("membership", userId, sessionUser)
  const membershipSummary = data.membershipSummary
  const subscriptions = membershipSummary.subscriptions.filter(({ membershipLevel }) => membershipLevel !== BACKGROUND_SUBSCRIPTION_LEVEL)
  const showBackgroundBillingLink = Boolean(backgroundSubscriptionConfig().checkout)
    || subscriptions.length !== membershipSummary.subscriptions.length
  // Benefit tiles use individual entitlement keys, never displayed plan names
  // or permanent background ownership, which remains a separate access source.
  const canUsePremiumBackgrounds = membershipSummary.entitlements.features.includes(FEATURE_KEYS.premiumBackgrounds)
  const subscriptionPricingMode = resolveMembershipPricingMode({
    signedIn: true,
    subscriptions,
    sponsorshipClaimed: membershipSummary.sponsorshipClaimed,
  })
  // A stored billing profile keeps invoices and payment management reachable
  // even when terminal subscription history returns pricing to Checkout mode.
  const canOpenBillingPortal = Boolean(membershipSummary.stripeCustomer)
  const temporaryFeatureLabels: Record<string, string> = {
    premium_backgrounds: "Premium backgrounds",
    therapist_documentation_tools: "Therapist documentation tools",
    calendar_basic_scheduling: "Basic calendar scheduling",
    calendar_full_scheduling: "Full calendar scheduling",
    external_calendar_sync: "External calendar sync",
  }
  // The uncached membership loader already applies the request-time active
  // predicate. This surface retains each overlapping expiration independently.
  const temporaryAccess = Array.isArray(membershipSummary.entitlements.featureAccess)
    ? membershipSummary.entitlements.featureAccess.flatMap((feature) => {
      const label = temporaryFeatureLabels[feature.featureKey]
      if (!label || !Array.isArray(feature.sources)) return []
      return feature.sources.flatMap<{ featureKey: string; label: string; expiresAt: string | null }>((source) => {
        if (source.source === "complimentary") return [{ featureKey: feature.featureKey, label, expiresAt: null }]
        if (source.source !== "temporary" || typeof source.expiresAt !== "string") return []
        const expiresAt = new Date(source.expiresAt)
        if (!Number.isFinite(expiresAt.getTime())) return []
        return [{ featureKey: feature.featureKey, label, expiresAt: source.expiresAt }]
      })
    }).sort((left, right) => left.label.localeCompare(right.label) || (left.expiresAt ?? "").localeCompare(right.expiresAt ?? ""))
    : []

  return (
    <div className="space-y-7 md:space-y-8">
      <section id="membership" aria-labelledby="membership-heading">
        <h2 id="membership-heading" className="text-base font-semibold">Membership</h2>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          Free Chimer color controls apply to every background you can access. Active Supporter membership includes every premium background, online client scheduling, and practice invitations for owners. You can set up your practice whenever you need client scheduling.
        </p>
        <dl className="divide-y divide-border border-y border-border text-sm">
          {[
            ["Current level", formatMembershipLevel(membershipSummary.entitlements.level)],
            ["Billing profile", membershipSummary.stripeCustomer ? "Connected" : "Not started"],
            ["Premium backgrounds", canUsePremiumBackgrounds ? "Included" : "Access required"],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 py-3.5">
              <dt className="font-medium">{label}</dt>
              <dd className="text-muted-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-muted-foreground">
          Every Supporter amount includes the same current benefits. Premium backgrounds remain available while membership is active. Backgrounds bought for $1 or claimed with a credit remain permanently available to the account.
        </p>
        {showBackgroundBillingLink ? (
          <Button asChild variant="outline" className="mt-3 h-auto min-h-9 whitespace-normal text-left">
            <Link href={getAccountTabHref("orders-invoices", returnPath)}>Background subscriptions and purchases</Link>
          </Button>
        ) : null}
      </section>

      {temporaryAccess.length > 0 ? (
        <section
          id="temporary-feature-access"
          aria-labelledby="temporary-feature-access-heading"
          data-account-temporary-access="active"
        >
          <h2 id="temporary-feature-access-heading" className="text-base font-semibold">
            {temporaryAccess.some((access) => access.expiresAt === null) ? "Support-provided feature access" : "Temporary feature access"}
          </h2>
          <p className="mb-3 mt-1 text-sm text-muted-foreground">
            Dated access ends automatically. This list shows distinct access sources.
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {temporaryAccess.map((access) => (
              <li
                key={`${access.featureKey}:${access.expiresAt}`}
                data-temporary-feature-key={access.featureKey}
                data-temporary-expires-at={access.expiresAt ?? undefined}
                className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 py-3.5 text-sm"
              >
                <p className="font-medium">{access.label}</p>
                <p className="text-muted-foreground">
                  {access.expiresAt === null ? "Complimentary access with no expiry" : (<>Expires <time dateTime={access.expiresAt}>{access.expiresAt.slice(0, 10)} {access.expiresAt.slice(11, 16)} UTC</time></>)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <SupporterInterestsPanel />

      <div id="membership-pricing">
        <MembershipPricingCards
          catalog={data.pricingCatalog}
          activeMembershipLevel={membershipSummary.entitlements.paidLevel}
          mode={subscriptionPricingMode}
          portalActionAvailable={canOpenBillingPortal}
          supporterCheckoutOpen={getPublicLaunchControls().supporterCheckoutOpen}
        />
      </div>

      <section id="subscription-status" aria-labelledby="subscription-status-heading">
        <h2 id="subscription-status-heading" className="mb-2 text-base font-semibold">Subscription status</h2>
        <div className="divide-y divide-border border-y border-border">
          {subscriptions.length > 0 ? (
            <ul className="divide-y divide-border">
              {subscriptions.slice(0, 3).map((subscription) => (
                <li key={subscription.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{formatMembershipLevel(subscription.membershipLevel)}</p>
                    <p className="mt-1 break-words text-muted-foreground">
                      {subscription.currentPeriodEnd ? `Renews through ${formatAccountDate(subscription.currentPeriodEnd)}` : "Current period unavailable"}
                      {subscription.couponId ? ` · Coupon ${subscription.couponId}` : ""}
                    </p>
                  </div>
                  <span className="rounded-sm border border-primary/35 bg-primary/10 px-2 py-1 text-xs text-foreground">
                    {subscription.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {(sponsorshipEnabled() || membershipSummary.sponsorshipClaimed) && (
            <div className="py-3.5">
              <Button asChild variant="outline"><Link href="/calendar/sponsorship">View Supporter sponsorship</Link></Button>
            </div>
          )}
          <div id="billing-portal" className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 [&:not(:empty)]:py-3.5">
            {canOpenBillingPortal ? (
              <>
                <span className="text-sm font-medium">Billing account</span>
                <form action="/api/billing/portal" method="post">
                  <input
                    type="hidden"
                    name="destination"
                    value={BILLING_PORTAL_DESTINATIONS.MANAGE}
                  />
                  <Button type="submit" variant="outline">
                    Manage billing account
                  </Button>
                </form>
              </>
            ) : null}
            {!canOpenBillingPortal && subscriptions.length === 0 && !membershipSummary.sponsorshipClaimed ? (
              <p className="text-sm text-muted-foreground">
                You do not have a paid subscription yet.
              </p>
            ) : null}
            {!canOpenBillingPortal && subscriptions.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                Billing management is temporarily unavailable. Contact support if you need help with an existing membership.
              </p>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  )
}

async function BackgroundCommerceTab({
  userId,
  sessionUser,
  billingNotice,
}: {
  userId: string
  sessionUser: AccountSessionUser
  billingNotice?: string
}) {
  const [commerceData, membershipData] = await Promise.all([
    getAccountSurfaceData("orders-invoices", userId, sessionUser),
    getAccountSurfaceData("membership", userId, sessionUser),
  ])
  const subscriberIncludesPremium = membershipData.membershipSummary.entitlements.features.includes(
    FEATURE_KEYS.premiumBackgrounds,
  )

  return (
    <div className="space-y-5">
      <BackgroundSubscriptionPanel
        summary={membershipData.membershipSummary}
        verified={Boolean(sessionUser.emailVerified)}
        notice={billingNotice}
      />
      <BackgroundCommercePanel
        data={commerceData.backgroundCommerce}
        subscriberIncludesPremium={subscriberIncludesPremium}
      />
    </div>
  )
}

async function SyncTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("sync", userId, sessionUser)

  return (
    <div className="space-y-5">
      <div id="preference-sync">
        <PreferenceSync hasCloudPreferences={Boolean(data.preferences)} />
      </div>

      <section id="clinical-sync" aria-labelledby="clinical-sync-heading">
        <h2 id="clinical-sync-heading" className="mb-2 text-base font-semibold">Clinical data</h2>
        <div className="rounded-lg border border-border bg-muted/40 px-4">
          <SettingsRow
            label={
              <span className="flex items-center gap-2">
                <ShieldAlert className="size-4 shrink-0 text-primary" aria-hidden="true" />
                {data.clinicalSyncReadiness.enabled ? "Clinical sync is gated" : "Clinical sync is not hosted yet"}
              </span>
            }
            description={
              <>Notes, intake forms, journals, and range-of-motion data stay on the user&apos;s device. Hosted sync requires BAAs, risk review, audit controls, and sustainable funding.</>
            }
          >
            <Button asChild variant="outline">
              <Link href="/roadmap">Support the clinical sync roadmap</Link>
            </Button>
          </SettingsRow>
        </div>
      </section>
    </div>
  )
}

function ToolsTab({ sessionUser }: { sessionUser: AccountSessionUser }) {
  const canManageAnatomy = Boolean(sessionUser.capabilities?.canManageAnatomyContent)

  return (
    <div className="space-y-7 md:space-y-8">
      <section aria-labelledby="account-tools-heading">
        <h2 id="account-tools-heading" className="mb-2 text-base font-semibold">Anatomy content</h2>
        <div className="divide-y divide-border border-y border-border">
          <SettingsRow
            id="anatomy-feedback"
            label="Content feedback"
            description="Flag anatomy content that needs correction or review."
          >
            <Button asChild variant="outline">
              <Link href="/anatomy/corrections">Flag anatomy content</Link>
            </Button>
          </SettingsRow>

          {canManageAnatomy ? (
            <SettingsRow
              id="anatomy-browser-access"
              label="Anatomy browser"
              description="Access is limited to full Admins and users with the Anatomy Editor role."
            >
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href="/admin/anatomy">Open anatomy browser</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/admin/anatomy?quick=scapula-attachments">Scapula attachments</Link>
                </Button>
              </div>
            </SettingsRow>
          ) : null}
        </div>
      </section>

      <section id="account-session" aria-labelledby="account-session-heading">
        <h2 id="account-session-heading" className="mb-2 text-base font-semibold">Browser session</h2>
        <div className="border-y border-border">
          <SettingsRow label="Current session" description="Sign out of this browser session.">
            <SignOutButton />
          </SettingsRow>
        </div>
      </section>
    </div>
  )
}

function SignedOutAccountPrompt({
  title,
  description = "Accounts sync preferences, progress, templates, profile defaults, security controls, and billing access. Local-only app settings remain available without signing in.",
  secondaryHref,
  secondaryLabel,
}: {
  title: string
  description?: string
  secondaryHref?: string
  secondaryLabel?: string
}) {
  return (
    <SettingsSurface title={title} description={description}>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/login">Sign in</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/register">Create account</Link>
        </Button>
        {secondaryHref && secondaryLabel ? (
          <Button asChild variant="ghost">
            <Link href={secondaryHref}>{secondaryLabel}</Link>
          </Button>
        ) : null}
      </div>
    </SettingsSurface>
  )
}

function AccountActionLink({
  href,
  icon,
  title,
  description,
}: {
  href: string
  icon: React.ReactNode
  title: string
  description: string
}) {
  return (
    <SettingsActionLink href={href} icon={icon} title={title} description={description} />
  )
}

function AccountNotice({
  billing,
  checkout,
  credential,
  legal,
  portal,
  profile,
  returnKind,
}: AccountNoticeInput) {
  const notice = accountNotice({ billing, checkout, credential, legal, portal, profile, returnKind })

  if (!notice) {
    return null
  }

  return (
    <AppNotice title={notice.title} description={notice.description} tone={notice.tone} />
  )
}

/** Maps redirect state to fixed public copy without exposing private billing details. */
function accountNotice({
  billing,
  checkout,
  credential,
  legal,
  portal,
  profile,
  returnKind,
}: AccountNoticeInput) {
  if (returnKind) {
    return {
      title: "Sign in to check your membership update",
      description: "Membership and billing status is private to your account. Sign in below to review the latest status.",
      tone: "default" as const,
    }
  }

  if (checkout === "cancelled") {
    return {
      title: "Checkout cancelled",
      description: "No membership changes were made. Free access remains available.",
      tone: "default" as const,
    }
  }

  if (portal === "customer-not-found") {
    return {
      title: "Billing portal unavailable",
      description: "This account does not have a paid subscription to manage yet.",
      tone: "default" as const,
    }
  }

  if (portal === "sponsorship-scheduled") {
    return {
      title: "Supporter payer change in progress",
      description: "Open Supporter sponsorship to see the scheduled renewal and current coverage.",
      tone: "default" as const,
    }
  }

  // Focused subscription updates can fail independently of customer-wide billing management.
  if (portal === "subscription-not-found") {
    return {
      title: "Subscription change unavailable",
      description: "We could not find a current subscription to change. Open your billing account or contact support if you still need help.",
      tone: "default" as const,
    }
  }

  if (portal === "error") {
    return {
      title: "Billing portal unavailable",
      description: "We could not open billing management right now. Please try again or contact support if this continues.",
      tone: "destructive" as const,
    }
  }

  if (legal === "therapist-agreement-required") {
    return {
      title: "Therapist Agreement required",
      description: "Accept the Therapist Agreement before requesting professional or practice access.",
      tone: "destructive" as const,
    }
  }

  if (profile === "saved") {
    return {
      title: "Profile saved",
      description: "Your account profile was saved.",
      tone: "default" as const,
    }
  }

  if (profile === "save-failed") {
    return {
      title: "Profile could not be saved",
      description: "Something went wrong. Please try again.",
      tone: "destructive" as const,
    }
  }

  if (credential === "submitted") {
    return {
      title: "Verification submitted",
      description: "Your verification request was submitted.",
      tone: "default" as const,
    }
  }

  if (credential === "submit-failed") {
    return {
      title: "Verification could not be submitted",
      description: "Something went wrong. Please try again.",
      tone: "destructive" as const,
    }
  }

  if (billing) {
    return {
      title: "Checkout unavailable",
      description: billingMessage(billing),
      tone: "destructive" as const,
    }
  }

  return null
}

function billingMessage(code: string) {
  if (code === "checkout-paused") return SUPPORTER_CHECKOUT_PAUSED_MESSAGE
  if (code === "unsupported-plan") return "That membership option is not available yet."
  if (code === "price-not-configured") return "That membership option is not available yet."
  if (code === "sponsored-coverage") return "This account has a Supporter sponsorship in progress or active."
  if (code === "existing-subscription") return "Use Change support amount or billing period to update your current membership."
  if (code === "billing-terms-required") return "Accept the membership billing and refund terms before starting checkout."
  if (code === "account-not-found") return "The signed-in account could not be found."
  // Origin validation rejected the form, so retry only after reloading a trusted AtmoShaper page.
  if (code === "invalid-request") return `Reload this page from ${PUBLIC_PRODUCT_IDENTITY.name} and try checkout again.`
  if (code === "checkout-error") return "We could not open checkout right now. Please try again or contact support if this continues."
  return "We could not open checkout right now."
}

function StatusTile({ label, value, href }: { label: string; value: string; href?: string }) {
  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          settingsInsetClassName,
          "block p-3 transition hover:border-primary/60 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        <p className="text-xs uppercase tracking-normal text-muted-foreground">{label}</p>
        <p className="mt-1 break-words text-sm font-medium">{value}</p>
      </Link>
    )
  }

  return <SettingsStatusTile label={label} value={value} />
}

function formatRole(role: AccountRole) {
  return role
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function formatMembershipLevel(level: string) {
  if (level === "PRACTICE") {
    return "Team/Practice"
  }

  return level
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function formatStatus(status: VerificationStatus) {
  return status.charAt(0) + status.slice(1).toLowerCase()
}

function formatCredentialKind(kind: string) {
  return kind
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function verificationReasonLabel(value: unknown) {
  const payload = jsonRecord(value)
  const reasonCode = payload.reasonCode

  return typeof reasonCode === "string" ? formatReasonCode(reasonCode) : null
}

function verificationProofSummary(value: unknown) {
  const payload = jsonRecord(value)
  const proof = jsonRecord(payload.proof)
  const sourceName = typeof proof.sourceName === "string" ? proof.sourceName : "Verifier"
  const status = typeof proof.status === "string" ? proof.status : null
  const expirationDate = typeof proof.expirationDate === "string" ? proof.expirationDate : null
  const boardAction = typeof proof.boardAction === "string" ? proof.boardAction : null
  const pieces = [
    status ? `${sourceName} status: ${status}` : null,
    expirationDate ? `Expires: ${expirationDate}` : null,
    boardAction ? `Board action: ${boardAction}` : null,
  ].filter(Boolean)

  return pieces.length > 0 ? pieces.join(" · ") : null
}

function formatReasonCode(reasonCode: string) {
  return reasonCode
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function jsonRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
