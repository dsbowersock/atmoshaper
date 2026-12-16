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
import { accountPageGroups, accountPageTabs, formatAccountDate, selectAccountTab } from "@/lib/account-page"
import { normalizeSessionRoleAssignments } from "@/lib/account-role-assignments"
import { getAccountSurfaceData, sessionHasActiveMembershipBenefits } from "@/lib/account-surface-data"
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
  SettingsStatusTile,
  SettingsSurface,
  settingsInsetClassName,
  settingsSurfaceClassName,
} from "@/components/account/settings-surfaces"
import { MembershipPricingCards } from "@/components/membership/pricing-cards"
import { AppNotice, AppPageShell } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader } from "@/components/ui/loader"
import { TabsContent } from "@/components/ui/tabs"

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
    tab?: string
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

type AccountPageTab = {
  id: string
  label: string
  description: string
}

const typedAccountPageTabs = accountPageTabs as AccountPageTab[]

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
  const showMobileIndexFirst = !params?.tab && !params?.billing && !params?.checkout && !params?.credential && !params?.legal && !params?.portal && !params?.profile

  if (!session?.user?.id) {
    return (
      <AccountShell>
        <AccountNotice {...returnState.notice} returnKind={returnState.kind} />
        <AccountSettingsShell
          defaultValue={defaultTab}
          groups={accountPageGroups}
          itemStatuses={signedOutAccountItemStatuses}
          showMobileIndexFirst={showMobileIndexFirst}
          user={{
            name: "Guest",
            email: "Local settings available",
            image: null,
          }}
        >
          <TabsContent value="overview" className="flex flex-col gap-5">
            <TabPanelIntro tabId="overview" />
            <SignedOutAccountPrompt title="Sign in to sync your account" />
          </TabsContent>

          <TabsContent value="profile" className="flex flex-col gap-5">
            <TabPanelIntro tabId="profile" />
            <SignedOutAccountPrompt title="Sign in to manage profile defaults" />
          </TabsContent>

          <TabsContent value="security" className="flex flex-col gap-5">
            <TabPanelIntro tabId="security" />
            <SignedOutAccountPrompt title="Sign in to manage security" />
          </TabsContent>

          <TabsContent value="credentials" className="flex flex-col gap-5">
            <TabPanelIntro tabId="credentials" />
            <SignedOutAccountPrompt title="Sign in to verify credentials" />
          </TabsContent>

          <TabsContent value="activity" className="flex flex-col gap-5">
            <TabPanelIntro tabId="activity" />
            <SignedOutAccountPrompt title="Sign in to review account activity" />
          </TabsContent>

          <TabsContent value="app-settings" className="flex flex-col gap-5">
            <TabPanelIntro tabId="app-settings" />
            <AccountAppSettingsPanel />
          </TabsContent>

          <TabsContent value="therapist-defaults" className="flex flex-col gap-5">
            <TabPanelIntro tabId="therapist-defaults" />
            <LocalTherapistDefaultsPanel />
          </TabsContent>

          <TabsContent value="sync" className="flex flex-col gap-5">
            <TabPanelIntro tabId="sync" />
            <SignedOutAccountPrompt title="Sign in to sync account data" />
          </TabsContent>

          <TabsContent value="membership" className="flex flex-col gap-5">
            <TabPanelIntro tabId="membership" />
            <SignedOutAccountPrompt
              title="Sign in to manage membership and billing"
              description="Pricing can be viewed publicly, but checkout, subscription status, and billing portal access require an account."
              secondaryHref="/pricing"
              secondaryLabel="View pricing"
            />
          </TabsContent>

          <TabsContent value="orders-invoices" className="flex flex-col gap-5">
            <TabPanelIntro tabId="orders-invoices" />
            <SignedOutAccountPrompt title="Sign in to review orders and purchases" />
          </TabsContent>

          <TabsContent value="tools" className="flex flex-col gap-5">
            <TabPanelIntro tabId="tools" />
            <SignedOutAccountPrompt title="Sign in to use account tools" />
          </TabsContent>
        </AccountSettingsShell>
      </AccountShell>
    )
  }

  const roleRows = normalizeSessionRoleAssignments(session.user as AccountSessionUser) as Array<{ role: AccountRole; status: VerificationStatus }>
  const roleLabels = roleRows.map((roleRow) => roleRow.role).sort()
  const canManageAnatomy = Boolean(session.user.capabilities?.canManageAnatomyContent)
  // Account status uses the aggregate feature-key claim; a permanently owned
  // background does not imply that membership benefits are currently active.
  const hasActiveMembershipBenefits = sessionHasActiveMembershipBenefits(session.user as AccountSessionUser)
  const accountDisplayName = session.user.name || session.user.email || `${PUBLIC_PRODUCT_IDENTITY.name} account`
  const roleSummary = roleLabels.length > 0 ? roleLabels.map(formatRole).join(", ") : "User"
  const accountItemStatuses = {
    overview: "Summary",
    profile: "Defaults",
    security: session.user.twoFactorEnabled ? "2FA enabled" : "2FA available",
    credentials: roleSummary,
    activity: "Account history",
    sync: "Local-first",
    accessibility: "Coming later",
    notifications: "Coming later",
    "app-settings": "Theme and layout",
    "therapist-defaults": "Local defaults",
    "practice-profile": "Coming later",
    people: "Coming later",
    "calendar-availability": "Open calendar",
    tools: canManageAnatomy ? "Anatomy browser" : "Feedback",
    membership: hasActiveMembershipBenefits ? "Paid features active" : "Billing",
    "orders-invoices": "Purchases",
  }
  const accountSummaryLinks = [
    {
      id: "security",
      label: "Security",
      value: session.user.twoFactorEnabled ? "2FA enabled" : "2FA available",
    },
    {
      id: "membership",
      label: "Membership",
      value: hasActiveMembershipBenefits ? "Benefits active" : "Review plans",
    },
    {
      id: "credentials",
      label: "Roles",
      value: roleSummary,
    },
    {
      id: "sync",
      label: "Data",
      value: "Local-first only",
    },
  ]

  return (
    <AccountShell>
      <AccountNotice {...returnState.notice} />
      {returnState.kind ? <MembershipReturnStatus kind={returnState.kind} /> : null}

      <AccountSettingsShell
        defaultValue={defaultTab}
        groups={accountPageGroups}
        itemStatuses={accountItemStatuses}
        showMobileIndexFirst={showMobileIndexFirst}
        summaryLinks={accountSummaryLinks}
        user={{
          name: accountDisplayName,
          email: session.user.email ?? "Signed in",
          image: session.user.image,
        }}
      >
        <Suspense fallback={<AccountTabLoading tabId={defaultTab} />}>
          <ActiveAccountTab tabId={defaultTab} userId={session.user.id} sessionUser={session.user as AccountSessionUser} googleReauthReturnHint={googleReauthReturnHint} backgroundBilling={params?.backgroundBilling} />
        </Suspense>
      </AccountSettingsShell>
    </AccountShell>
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

function AccountTabLoading({ tabId }: { tabId: string }) {
  return (
    <TabsContent value={tabId} className="space-y-5">
      <TabPanelIntro tabId={tabId} />
      <SettingsSurface title="Loading account section" description="Preparing this account section.">
        <div className="flex min-h-20 items-center justify-center">
          <Loader label="Loading account section" />
        </div>
      </SettingsSurface>
    </TabsContent>
  )
}

async function ActiveAccountTab({
  tabId,
  userId,
  sessionUser,
  googleReauthReturnHint,
  backgroundBilling,
}: {
  tabId: string
  userId: string
  sessionUser: AccountSessionUser
  googleReauthReturnHint: TwoFactorGoogleReauthPurpose | null
  backgroundBilling?: string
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
    return (
      <TabsContent value="app-settings" className="flex flex-col gap-5">
        <TabPanelIntro tabId="app-settings" />
        <AccountAppSettingsPanel />
      </TabsContent>
    )
  }

  if (tabId === "therapist-defaults") {
    return (
      <TabsContent value="therapist-defaults" className="flex flex-col gap-5">
        <TabPanelIntro tabId="therapist-defaults" />
        <LocalTherapistDefaultsPanel />
      </TabsContent>
    )
  }

  if (tabId === "sync") {
    return <SyncTab userId={userId} sessionUser={sessionUser} />
  }

  if (tabId === "membership") {
    return <MembershipTab userId={userId} sessionUser={sessionUser} />
  }

  if (tabId === "orders-invoices") {
    return <BackgroundCommerceTab userId={userId} sessionUser={sessionUser} billingNotice={backgroundBilling} />
  }

  if (tabId === "tools") {
    return <ToolsTab sessionUser={sessionUser} />
  }

  return <OverviewTab userId={userId} sessionUser={sessionUser} />
}

async function OverviewTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("overview", userId, sessionUser)

  return (
    <TabsContent value="overview" className="space-y-5">
      <TabPanelIntro tabId="overview" />

      <Card id="account-summary" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserRound className="h-5 w-5 text-brand-orange" aria-hidden="true" />
            Account summary
          </CardTitle>
          <CardDescription>Current account status across learning, templates, security, and feature access.</CardDescription>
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
            href="/account?tab=security"
            icon={<Shield className="h-4 w-4" aria-hidden="true" />}
            title="Review security"
            description={sessionUser.twoFactorEnabled ? "2FA is enabled. Review sign-in methods or backup codes." : "Add 2FA and confirm sign-in methods."}
          />
          <AccountActionLink
            href="/account?tab=membership"
            icon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
            title="Manage membership and billing"
            description="Review pricing options, subscription status, and billing portal access."
          />
          <AccountActionLink
            href="/account?tab=sync"
            icon={<FileCheck2 className="h-4 w-4" aria-hidden="true" />}
            title="Sync preferences"
            description="Save safe local settings to your account while clinical data stays local-first."
          />
          <AccountActionLink
            href="/account?tab=credentials"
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
    </TabsContent>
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
    <TabsContent value="security" className="space-y-5">
      <TabPanelIntro tabId="security" />
      <div id="security-settings">
        <SecurityPanel
          twoFactorEnabled={Boolean(sessionUser.twoFactorEnabled)}
          hasPasswordCredential={data.hasPasswordCredential}
          googleLinked={data.googleLinked}
          googleReauthReturnHint={googleReauthReturnHint}
        />
      </div>
    </TabsContent>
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
    <TabsContent value="profile" className="space-y-5">
      <TabPanelIntro tabId="profile" />
      <Card id="profile-defaults" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle>Profile defaults</CardTitle>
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
    </TabsContent>
  )
}

async function CredentialsTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("credentials", userId, sessionUser)
  const roleRows = data.roleAssignments
  const credentialVerifications = data.credentialVerifications
  const therapistAgreement = getLegalDocumentByKey("therapist-agreement")
  const therapistAgreementId = legalDocumentAcceptanceId(therapistAgreement)

  return (
    <TabsContent value="credentials" className="space-y-5">
      <TabPanelIntro tabId="credentials" />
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
    </TabsContent>
  )
}

/** Renders the signed-in account's safe, support-facing change history. */
async function ActivityTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("activity", userId, sessionUser)

  return (
    <TabsContent value="activity" className="space-y-5">
      <TabPanelIntro tabId="activity" />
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
    </TabsContent>
  )
}

async function MembershipTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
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
    <TabsContent value="membership" className="space-y-5">
      <TabPanelIntro tabId="membership" />
      <Card id="membership" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-brand-orange" aria-hidden="true" />
            Membership
          </CardTitle>
          <CardDescription>
            Free Chimer color controls apply to every background you can access. Active Supporter membership includes every premium background, online client scheduling, and practice invitations for owners. You can set up your practice whenever you need client scheduling.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <StatusTile label="Current level" value={formatMembershipLevel(membershipSummary.entitlements.level)} />
            <StatusTile label="Billing profile" value={membershipSummary.stripeCustomer ? "Connected" : "Not started"} />
            <StatusTile label="Premium backgrounds" value={canUsePremiumBackgrounds ? "Included" : "Access required"} />
          </div>

          {showBackgroundBillingLink ? (
            <Button asChild variant="outline">
              <Link href="/account?tab=orders-invoices">Background subscriptions and purchases</Link>
            </Button>
          ) : null}
          <div className="rounded-md border border-primary/50 bg-primary/10 p-3 shadow-sm shadow-primary/10">
            <p className="text-sm text-muted-foreground">
              Every Supporter amount includes the same current benefits. Premium backgrounds remain available while membership is active; backgrounds bought for $1 or claimed with a credit remain permanently available to the account.
            </p>
          </div>
        </CardContent>
      </Card>

      {temporaryAccess.length > 0 ? (
        <Card
          id="temporary-feature-access"
          data-account-temporary-access="active"
          className={settingsSurfaceClassName}
        >
          <CardHeader>
            <CardTitle>{temporaryAccess.some((access) => access.expiresAt === null) ? "Support-provided feature access" : "Temporary feature access"}</CardTitle>
            <CardDescription>
              Grants with an expiration date end automatically. Each active grant is listed separately.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {temporaryAccess.map((access) => (
                <li
                  key={`${access.featureKey}:${access.expiresAt}`}
                  data-temporary-feature-key={access.featureKey}
                  data-temporary-expires-at={access.expiresAt ?? undefined}
                  className={cn(settingsInsetClassName, "p-3 text-sm")}
                >
                  <p className="font-medium">{access.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {access.expiresAt === null ? "Complimentary access with no expiry" : (<>Expires <time dateTime={access.expiresAt}>{access.expiresAt.slice(0, 10)} {access.expiresAt.slice(11, 16)} UTC</time></>)}
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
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

      <Card id="subscription-status" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle>Subscription status</CardTitle>
          <CardDescription>Membership status, recent subscriptions, and billing management.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {subscriptions.length > 0 ? (
            <div className="space-y-2">
              {subscriptions.slice(0, 3).map((subscription) => (
                <div key={subscription.id} className={cn(settingsInsetClassName, "p-3 text-sm")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{formatMembershipLevel(subscription.membershipLevel)}</span>
                    <span className="rounded-sm border border-brand-orange/40 px-2 py-1 text-xs text-brand-orange">
                      {subscription.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {subscription.currentPeriodEnd ? `Renews through ${formatAccountDate(subscription.currentPeriodEnd)}` : "Current period unavailable"}
                    {subscription.couponId ? ` · Coupon ${subscription.couponId}` : ""}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {(sponsorshipEnabled() || membershipSummary.sponsorshipClaimed) && (
            <Button asChild variant="outline"><Link href="/calendar/sponsorship">View Supporter sponsorship</Link></Button>
          )}
          <div id="billing-portal" className="flex flex-col gap-3">
            {canOpenBillingPortal ? (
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
        </CardContent>
      </Card>
    </TabsContent>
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
    <TabsContent value="orders-invoices" className="space-y-5">
      <TabPanelIntro tabId="orders-invoices" />
      <BackgroundSubscriptionPanel
        summary={membershipData.membershipSummary}
        verified={Boolean(sessionUser.emailVerified)}
        notice={billingNotice}
      />
      <BackgroundCommercePanel
        data={commerceData.backgroundCommerce}
        subscriberIncludesPremium={subscriberIncludesPremium}
      />
    </TabsContent>
  )
}

async function SyncTab({ userId, sessionUser }: { userId: string; sessionUser: AccountSessionUser }) {
  const data = await getAccountSurfaceData("sync", userId, sessionUser)

  return (
    <TabsContent value="sync" className="space-y-5">
      <TabPanelIntro tabId="sync" />
      <div id="preference-sync">
        <PreferenceSync hasCloudPreferences={Boolean(data.preferences)} />
      </div>

      <Card id="clinical-sync" className={cn(settingsSurfaceClassName, "border-primary/50 bg-primary/10")}>
        <CardHeader className="flex flex-row items-start gap-3 space-y-0">
          <ShieldAlert className="mt-1 h-5 w-5 text-brand-orange" aria-hidden="true" />
          <div>
            <CardTitle>{data.clinicalSyncReadiness.enabled ? "Clinical sync is gated" : "Clinical sync is not hosted yet"}</CardTitle>
            <CardDescription>
              Notes, intake forms, journals, and range-of-motion data stay on the user&apos;s device. {PUBLIC_PRODUCT_IDENTITY.name} is structured for future compliant sync, but it will stay off until BAAs, risk review, audit controls, and sustainable funding are in place.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/roadmap">Support the clinical sync roadmap</Link>
          </Button>
        </CardContent>
      </Card>
    </TabsContent>
  )
}

function ToolsTab({ sessionUser }: { sessionUser: AccountSessionUser }) {
  const canManageAnatomy = Boolean(sessionUser.capabilities?.canManageAnatomyContent)

  return (
    <TabsContent value="tools" className="space-y-5">
      <TabPanelIntro tabId="tools" />
      <Card id="anatomy-feedback" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle>Content feedback</CardTitle>
          <CardDescription>Flag anatomy content that needs correction or review.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link href="/anatomy/corrections">Flag anatomy content</Link>
          </Button>
        </CardContent>
      </Card>

      {canManageAnatomy ? (
        <Card id="anatomy-browser-access" className={settingsSurfaceClassName}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-brand-orange" aria-hidden="true" />
              Anatomy browser
            </CardTitle>
            <CardDescription>
              Access is limited to full Admins and users with the Anatomy Editor role.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/admin/anatomy">Open anatomy browser</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/anatomy?quick=scapula-attachments">Scapula attachments</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card id="account-session" className={settingsSurfaceClassName}>
        <CardHeader>
          <CardTitle>Session</CardTitle>
          <CardDescription>Sign out of this browser session.</CardDescription>
        </CardHeader>
        <CardContent>
          <SignOutButton />
        </CardContent>
      </Card>
    </TabsContent>
  )
}

const signedOutAccountItemStatuses = {
  overview: "Sign in",
  profile: "Sign in",
  security: "Sign in",
  credentials: "Sign in",
  activity: "Sign in",
  "app-settings": "Available",
  "therapist-defaults": "Local only",
  sync: "Sign in",
  accessibility: "Coming later",
  notifications: "Coming later",
  membership: "Sign in",
  "orders-invoices": "Sign in",
  "practice-profile": "Coming later",
  people: "Coming later",
  "calendar-availability": "Open calendar",
  tools: "Sign in",
}

function AccountShell({ children }: { children: React.ReactNode }) {
  return (
    <AppPageShell title="Account">
        {children}
    </AppPageShell>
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

function TabPanelIntro({ tabId }: { tabId: string }) {
  const tab = typedAccountPageTabs.find((candidate) => candidate.id === tabId)

  if (!tab) {
    return null
  }

  return (
    <div className={cn(settingsInsetClassName, "p-4")}>
      <h2 className="text-base font-semibold">{tab.label}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{tab.description}</p>
    </div>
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
