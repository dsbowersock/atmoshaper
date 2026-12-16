"use client"

import { useActionState, useId, useState } from "react"
import { useFormStatus } from "react-dom"
import { Button } from "@/components/ui/button"
import { ADMIN_REASON_CODES } from "@/lib/admin/operation-contract"
import {
  ADMIN_GRANTABLE_FEATURE_KEYS,
  ADMIN_TEMPORARY_ACCESS_FEATURE_LABELS,
  canGrantPermanentAccess,
  TEMPORARY_ACCESS_MAX_DAYS,
  TEMPORARY_ACCESS_MIN_DAYS,
  formatTemporaryAccessUtc,
  isGrantableFeature,
  type AdminGrantableFeatureKey,
} from "@/lib/admin/temporary-access-contract"
import {
  grantTemporaryAccessAction,
  revokeTemporaryAccessAction,
  type TemporaryAccessActionState,
} from "./temporary-access-actions"
import { usePendingActionRenderNudge } from "./use-pending-action-render-nudge"

const INITIAL_ACTION_STATE: TemporaryAccessActionState = { status: "idle", message: "" }
const GRANT_CONFIRMATION = "CONFIRM_TEMPORARY_ACCESS_GRANT"
const REVOCATION_CONFIRMATION = "CONFIRM_TEMPORARY_ACCESS_REVOCATION"
const DAY_MS = 24 * 60 * 60 * 1_000
const DURATION_PRESETS = [7, 30, 90] as const
const FEATURE_OPTIONS = ADMIN_GRANTABLE_FEATURE_KEYS.map((key) => ({
  key,
  label: ADMIN_TEMPORARY_ACCESS_FEATURE_LABELS[key],
}))
const REASON_LABELS: Record<(typeof ADMIN_REASON_CODES)[number], string> = {
  USER_REQUEST: "User request",
  LOGIN_SUPPORT: "Login support",
  ACCESS_REMEDIATION: "Access remediation",
  BILLING_GOODWILL: "Billing goodwill",
  BACKGROUND_CREDIT_GOODWILL: "Background credit goodwill",
  ROLE_ASSIGNMENT: "Role assignment",
  ROLE_REVOCATION: "Role revocation",
  SECURITY_RECOVERY: "Security recovery",
  ADMIN_CORRECTION: "Admin correction",
  OTHER: "Other",
}

export type TemporaryGrantPresentation = {
  grantId: string
  featureKey: AdminGrantableFeatureKey
  startsAt: string
  expiresAt: string | null
  revokeOperationId: string
}

/** Owns stable grant/revoke feedback while server refreshes replace consumed operation keys and snapshots. */
export function TemporaryAccessControls({
  userId,
  targetLabel,
  preparedAt,
  grantOperationId,
  expectedActiveGrantIds,
  grants,
  totalGrantCount,
  truncated,
  controlsAvailable,
}: {
  userId: string
  targetLabel: string
  preparedAt: string
  grantOperationId: string
  expectedActiveGrantIds: Record<AdminGrantableFeatureKey, string[]>
  grants: TemporaryGrantPresentation[]
  totalGrantCount: number
  truncated: boolean
  controlsAvailable: boolean
}) {
  const [grantState, grantAction, grantPending] = useActionState(
    grantTemporaryAccessAction.bind(null, userId),
    INITIAL_ACTION_STATE,
  )
  const [revokeState, revokeAction, revokePending] = useActionState(
    revokeTemporaryAccessAction.bind(null, userId),
    INITIAL_ACTION_STATE,
  )
  usePendingActionRenderNudge(grantPending || revokePending)

  return (
    <article className="min-w-0 space-y-5 rounded-md border bg-background/60 p-4">
      <div className="space-y-1">
        <h3 className="font-medium">Feature grants</h3>
        <p className="break-words text-sm"><span className="font-medium">Target:</span> {targetLabel}</p>
        <p className="text-xs text-muted-foreground">
          Grants with an end date expire automatically. Each grant is managed independently.
        </p>
      </div>

      {controlsAvailable ? (
        <GrantFields
          key={`${grantOperationId}:${preparedAt}`}
          userId={userId}
          preparedAt={preparedAt}
          operationId={grantOperationId}
          expectedActiveGrantIds={expectedActiveGrantIds}
          formAction={grantAction}
          isPending={grantPending}
        />
      ) : (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">
          Grant and revoke controls are unavailable until a complete active grant snapshot can be loaded. Refresh this account before trying again.
        </p>
      )}
      <ActionFeedback state={grantState} />

      <section className="space-y-3" aria-labelledby="active-temporary-grants-heading">
        <div>
          <h3 id="active-temporary-grants-heading" className="font-medium">Active feature grants</h3>
          <p className="text-xs text-muted-foreground">
            Showing {grants.length} of {totalGrantCount} active feature grants{truncated ? "; additional active grants are omitted from this bounded view." : "."}
          </p>
        </div>
        {grants.length === 0 ? (
          <p className="text-sm text-muted-foreground">No active feature grants.</p>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {grants.map((grant) => (
              <article
                key={grant.grantId}
                data-temporary-grant="active"
                data-temporary-starts-at={grant.startsAt}
                data-temporary-expires-at={grant.expiresAt ?? undefined}
                className="min-w-0 rounded-md border bg-background p-3 text-sm"
              >
                <h4 className="font-medium">{ADMIN_TEMPORARY_ACCESS_FEATURE_LABELS[grant.featureKey]}</h4>
                <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                  <DateEvidence label="Starts" value={grant.startsAt} evidence="starts" />
                  {grant.expiresAt === null ? <div><dt>Expires</dt><dd>No expiry</dd></div> : <DateEvidence label="Expires" value={grant.expiresAt} evidence="expires" />}
                </dl>
                {controlsAvailable ? (
                  <RevokeGrantForm
                    key={grant.revokeOperationId}
                    userId={userId}
                    grant={grant}
                    expectedActiveGrantIds={expectedActiveGrantIds[grant.featureKey]}
                    formAction={revokeAction}
                    revokePending={revokePending}
                  />
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
      <ActionFeedback state={revokeState} />
    </article>
  )
}

/** Owns one prepared-time preview and clears confirmation whenever feature or duration changes. */
function GrantFields({
  userId,
  preparedAt,
  operationId,
  expectedActiveGrantIds,
  formAction,
  isPending,
}: {
  userId: string
  preparedAt: string
  operationId: string
  expectedActiveGrantIds: Record<AdminGrantableFeatureKey, string[]>
  formAction: (payload: FormData) => void
  isPending: boolean
}) {
  const formId = useId()
  const [featureKey, setFeatureKey] = useState<AdminGrantableFeatureKey>("premium_backgrounds")
  const [durationDays, setDurationDays] = useState("7")
  const [reasonCode, setReasonCode] = useState("")
  const [internalNote, setInternalNote] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const permanent = durationDays === "permanent" && canGrantPermanentAccess(featureKey)
  const parsedDays = parseDays(durationDays)
  const startsAt = new Date(preparedAt)
  const expiresAt = parsedDays === null ? null : new Date(startsAt.getTime() + parsedDays * DAY_MS)
  const validPreview = Number.isFinite(startsAt.getTime()) && (permanent || (expiresAt !== null && Number.isFinite(expiresAt.getTime())))
  const canSubmit = validPreview && reasonReady(reasonCode, internalNote) && confirmed && !isPending
  const updateFeature = (value: string) => {
    if (isFeatureKey(value)) {
      setFeatureKey(value)
      if (permanent && !canGrantPermanentAccess(value)) setDurationDays("7")
    }
    setConfirmed(false)
  }
  const updateDuration = (value: string) => {
    setDurationDays(value)
    setConfirmed(false)
  }

  return (
    <form action={formAction} className="space-y-4">
      <StableFields userId={userId} operationId={operationId} />
      {expectedActiveGrantIds[featureKey].map((grantId) => (
        <input key={grantId} type="hidden" name="expectedActiveGrantIds" value={grantId} />
      ))}

      <div className="space-y-1">
        <label htmlFor={`${formId}-feature`} className="text-sm font-medium">Feature</label>
        <select
          id={`${formId}-feature`}
          name="featureKey"
          value={featureKey}
          onChange={(event) => updateFeature(event.target.value)}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          {FEATURE_OPTIONS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
        </select>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Duration</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Temporary access duration presets">
          {DURATION_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              variant={durationDays === String(preset) ? "default" : "outline"}
              size="sm"
              aria-pressed={durationDays === String(preset)}
              onClick={() => updateDuration(String(preset))}
            >
              {preset} days
            </Button>
          ))}
          {canGrantPermanentAccess(featureKey) ? (
            <Button type="button" size="sm" aria-pressed={permanent}
              variant={permanent ? "default" : "outline"}
              onClick={() => updateDuration("permanent")}>
              No expiry
            </Button>
          ) : null}
        </div>
        {permanent ? <input type="hidden" name="durationDays" value="permanent" /> : (
          <div className="space-y-1">
            <label htmlFor={`${formId}-duration`} className="text-sm font-medium">Custom duration</label>
            <input
              id={`${formId}-duration`}
              name="durationDays"
              type="number"
              min={TEMPORARY_ACCESS_MIN_DAYS}
              max={TEMPORARY_ACCESS_MAX_DAYS}
              step={1}
              value={durationDays}
              onChange={(event) => updateDuration(event.target.value)}
              required
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
        )}
      </div>

      <dl className="grid gap-2 rounded-md border p-3 text-sm sm:grid-cols-2" aria-live="polite">
        <DateEvidence label="Starts" value={validPreview ? startsAt.toISOString() : null} preview="starts" />
        {permanent ? <div><dt>Expires</dt><dd>No expiry</dd></div> : <DateEvidence label="Expires" value={validPreview && expiresAt ? expiresAt.toISOString() : null} preview="expires" />}
      </dl>

      <ReasonFields
        formId={formId}
        reasonCode={reasonCode}
        internalNote={internalNote}
        onReasonChange={setReasonCode}
        onNoteChange={setInternalNote}
      />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="confirmation"
          value={GRANT_CONFIRMATION}
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          required
          className="mt-1 size-4"
        />
        {permanent ? <span>I confirm complimentary premium background access with no expiry.</span> : <span>I confirm this exact temporary grant gives {ADMIN_TEMPORARY_ACCESS_FEATURE_LABELS[featureKey]} access for {parsedDays ?? "the selected number of"} day{parsedDays === 1 ? "" : "s"}.</span>}
      </label>
      <Button type="submit" disabled={!canSubmit}>
        {isPending ? "Granting access…" : permanent ? "Grant access with no expiry" : "Grant temporary access"}
      </Button>
    </form>
  )
}

/** Each visible grant owns a distinct server UUID while sharing the feature's full optimistic snapshot. */
function RevokeGrantForm({
  userId,
  grant,
  expectedActiveGrantIds,
  formAction,
  revokePending,
}: {
  userId: string
  grant: TemporaryGrantPresentation
  expectedActiveGrantIds: string[]
  formAction: (payload: FormData) => void
  revokePending: boolean
}) {
  const formId = useId()
  const [reasonCode, setReasonCode] = useState("")
  const [internalNote, setInternalNote] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const canSubmit = reasonReady(reasonCode, internalNote) && confirmed && !revokePending

  return (
    <form action={formAction} className="mt-4 space-y-3 border-t pt-3">
      <StableFields userId={userId} operationId={grant.revokeOperationId} />
      <input type="hidden" name="grantId" value={grant.grantId} />
      {expectedActiveGrantIds.map((grantId) => (
        <input key={grantId} type="hidden" name="expectedActiveGrantIds" value={grantId} />
      ))}
      <ReasonFields
        formId={formId}
        reasonCode={reasonCode}
        internalNote={internalNote}
        onReasonChange={setReasonCode}
        onNoteChange={setInternalNote}
      />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="confirmation"
          value={REVOCATION_CONFIRMATION}
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          required
          className="mt-1 size-4"
        />
        <span>
          {grant.expiresAt === null
            ? "I confirm this ends the selected complimentary grant. Other access sources may still apply."
            : "I confirm this append-only revocation ends only this temporary grant. Other membership or temporary sources may keep the feature available."}
        </span>
      </label>
      <RevokeSubmitButton revokePending={revokePending} canSubmit={canSubmit} permanent={grant.expiresAt === null} />
    </form>
  )
}

/** Shows pending copy only inside the submitted form while the shared state disables every sibling. */
function RevokeSubmitButton({ revokePending, canSubmit, permanent }: {
  revokePending: boolean
  canSubmit: boolean
  permanent: boolean
}) {
  const { pending } = useFormStatus()
  const grantLabel = permanent ? "complimentary grant" : "temporary grant"
  return (
    <Button type="submit" variant="destructive" disabled={revokePending || !canSubmit}>
      {pending ? `Revoking ${grantLabel}…` : `Revoke this ${grantLabel}`}
    </Button>
  )
}

function ReasonFields({
  formId,
  reasonCode,
  internalNote,
  onReasonChange,
  onNoteChange,
}: {
  formId: string
  reasonCode: string
  internalNote: string
  onReasonChange: (value: string) => void
  onNoteChange: (value: string) => void
}) {
  return (
    <>
      <div className="space-y-1">
        <label htmlFor={`${formId}-reason`} className="text-sm font-medium">Reason</label>
        <select
          id={`${formId}-reason`}
          name="reasonCode"
          value={reasonCode}
          onChange={(event) => onReasonChange(event.target.value)}
          required
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          <option value="">Select a reason</option>
          {ADMIN_REASON_CODES.map((reason) => <option key={reason} value={reason}>{REASON_LABELS[reason]}</option>)}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${formId}-note`} className="text-sm font-medium">
          Internal note <span className="font-normal text-muted-foreground">(required for Other)</span>
        </label>
        <textarea
          id={`${formId}-note`}
          name="internalNote"
          value={internalNote}
          onChange={(event) => onNoteChange(event.target.value)}
          required={reasonCode === "OTHER"}
          maxLength={500}
          rows={3}
          className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      </div>
    </>
  )
}

function StableFields({ userId, operationId }: { userId: string; operationId: string }) {
  return (
    <>
      <input type="hidden" name="targetUserId" value={userId} />
      <input type="hidden" name="operationId" value={operationId} />
    </>
  )
}

function DateEvidence({
  label,
  value,
  preview,
  evidence,
}: {
  label: string
  value: string | null
  preview?: "starts" | "expires"
  evidence?: "starts" | "expires"
}) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd>{value ? <time data-temporary-preview={preview} data-temporary-evidence={evidence} dateTime={value}>{formatDateTime(value)}</time> : "Unavailable"}</dd>
    </div>
  )
}

function ActionFeedback({ state }: { state: TemporaryAccessActionState }) {
  return (
    <>
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={`text-sm ${state.status === "success" ? "text-emerald-700 dark:text-emerald-300" : state.status === "warning" ? "text-amber-700 dark:text-amber-300" : "sr-only"}`}
      >
        {state.status === "success" || state.status === "warning" ? state.message : ""}
      </p>
      <p
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className={`text-sm text-destructive ${state.status === "error" ? "" : "sr-only"}`}
      >
        {state.status === "error" ? state.message : ""}
      </p>
    </>
  )
}

function parseDays(value: string) {
  if (!/^[1-9]\d*$/.test(value)) return null
  const days = Number(value)
  return Number.isSafeInteger(days) && days >= TEMPORARY_ACCESS_MIN_DAYS && days <= TEMPORARY_ACCESS_MAX_DAYS ? days : null
}

function isFeatureKey(value: string): value is AdminGrantableFeatureKey {
  return isGrantableFeature(value)
}

function reasonReady(reasonCode: string, internalNote: string) {
  return Boolean(reasonCode) && (reasonCode !== "OTHER" || Boolean(internalNote.trim()))
}

function formatDateTime(value: string) {
  return formatTemporaryAccessUtc(value)
}
