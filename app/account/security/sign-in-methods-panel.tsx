"use client"

import { useEffect, useState } from "react"
import { signIn, signOut } from "next-auth/react"
import { useRouter } from "next/navigation"

import { AsyncActionButton } from "@/components/forms/async-action-button"
import { SettingsCompactRow, settingsInsetClassName } from "@/components/account/settings-surfaces"
import { AppInset } from "@/components/ui/app-surface"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { PendingSecurityAction, SignInMethodAvailability } from "@/app/account/security/security-panel"

type MethodActionState = "idle" | "proving" | "saving" | "redirecting" | "success" | "error"
type MethodResponse = { code?: string; message?: string; googleLinked?: boolean; hasPasswordCredential?: boolean }

const SIGN_IN_METHODS_CHANGED_CALLBACK = "/login?security=sign-in-methods-changed"

/** Uses only the current route's parsed response copy; transport failures keep a generic message. */
function safeMethodResponseMessage(result: MethodResponse, fallback: string) {
  return typeof result.message === "string" && result.message.trim().length > 0
    ? result.message
    : fallback
}

/** Owns recoverable client states while server routes retain every proof and mutation rule. */
export function SignInMethodsPanel({
  hasPasswordCredential,
  googleLinked,
  pendingAction,
  beginAction,
  finishAction,
  onMethodAvailabilityChange,
}: {
  hasPasswordCredential: boolean
  googleLinked: boolean
  pendingAction: PendingSecurityAction
  beginAction: (action: Exclude<PendingSecurityAction, null>) => boolean
  finishAction: (action: Exclude<PendingSecurityAction, null>) => void
  onMethodAvailabilityChange: (update: Partial<SignInMethodAvailability>) => void
}) {
  const router = useRouter()
  const passwordAvailable = hasPasswordCredential
  const googleAccountLinked = googleLinked
  const [addPassword, setAddPassword] = useState("")
  const [addPasswordConfirmed, setAddPasswordConfirmed] = useState(false)
  const [changeCurrentPassword, setChangeCurrentPassword] = useState("")
  const [changeNewPassword, setChangeNewPassword] = useState("")
  const [changeTwoFactorCode, setChangeTwoFactorCode] = useState("")
  const [changePasswordConfirmed, setChangePasswordConfirmed] = useState(false)
  const [unlinkPassword, setUnlinkPassword] = useState("")
  const [unlinkTwoFactorCode, setUnlinkTwoFactorCode] = useState("")
  const [unlinkGoogleConfirmed, setUnlinkGoogleConfirmed] = useState(false)
  const [disablePasswordConfirmed, setDisablePasswordConfirmed] = useState(false)
  const [reauthComplete, setReauthComplete] = useState(false)
  const [actionState, setActionState] = useState<MethodActionState>("idle")
  const [message, setMessage] = useState("")
  const busy = pendingAction !== null

  useEffect(() => {
    setReauthComplete(new URLSearchParams(window.location.search).get("reauth") === "complete")
  }, [])

  function begin(pending: Exclude<PendingSecurityAction, null>, action: MethodActionState, status: string) {
    if (!beginAction(pending)) return false
    setActionState(action)
    setMessage(status)
    return true
  }

  function applyMethodResponse(result: MethodResponse) {
    // Preserve the current method availability when a mutation omits both explicit availability fields.
    if (
      typeof result.googleLinked !== "boolean"
      && typeof result.hasPasswordCredential !== "boolean"
    ) return
    onMethodAvailabilityChange({
      ...(typeof result.googleLinked === "boolean" ? { googleLinked: result.googleLinked } : {}),
      ...(typeof result.hasPasswordCredential === "boolean"
        ? { hasPasswordCredential: result.hasPasswordCredential }
        : {}),
    })
  }

  /** Removes only the one-use Google proof hint while retaining the rest of the Account URL. */
  function clearReauthMarker() {
    setReauthComplete(false)
    const url = new URL(window.location.href)
    if (!url.searchParams.has("reauth")) return
    url.searchParams.delete("reauth")
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false })
  }

  /** Keeps the action pending while Auth.js or a same-origin fallback leaves the invalid session. */
  async function signOutAfterMethodChange(message: string) {
    setActionState("redirecting")
    setMessage(`${message} Sign in again to continue.`)
    const initialHref = window.location.href
    try {
      await signOut({ redirectTo: SIGN_IN_METHODS_CHANGED_CALLBACK })
    } catch {
      // The server mutation already revoked this session; the login route is
      // the only safe recovery surface even when the client sign-out fails.
    }
    if (window.location.href === initialHref) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Leave the revoked session's document even when Auth.js navigation fails.
      window.location.href = SIGN_IN_METHODS_CHANGED_CALLBACK
    }
    return true
  }

  async function startGoogleProof(purpose: "SIGN_IN_OR_LINK" | "ADD_PASSWORD" | "REMOVE_PASSWORD") {
    if (!begin("google-proof", "proving", "Preparing secure Google confirmation…")) return
    let documentNavigationStarted = false
    try {
      const response = await fetch("/api/auth/google/intent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(purpose === "SIGN_IN_OR_LINK"
          ? { purpose, callbackUrl: "/account?tab=security" }
          : { purpose }),
      })
      const result = await response.json().catch(() => ({})) as { ok?: boolean; callbackUrl?: string }
      if (!response.ok || !result.ok || !result.callbackUrl) throw new Error("Google confirmation could not be started. Try again.")
      setActionState("redirecting")
      setMessage("Redirecting to Google confirmation…")
      const initialHref = window.location.href
      await signIn("google", { redirectTo: result.callbackUrl })
      documentNavigationStarted = window.location.href !== initialHref
      if (!documentNavigationStarted) throw new Error("Google navigation did not start")
    } catch {
      setActionState("error")
      setMessage("Something went wrong. Please try again.")
    } finally {
      if (!documentNavigationStarted) finishAction("google-proof")
    }
  }

  async function savePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!begin("password", "saving", passwordAvailable ? "Changing password…" : "Adding password sign-in…")) return
    const mode = passwordAvailable ? "CHANGE" : "ADD"
    let documentNavigationStarted = false
    try {
      const response = await fetch("/api/account/security/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mode === "CHANGE"
          ? { mode, currentPassword: changeCurrentPassword, newPassword: changeNewPassword, twoFactorCode: changeTwoFactorCode, confirmed: changePasswordConfirmed }
          : { mode, newPassword: addPassword, confirmed: addPasswordConfirmed }),
      })
      const result = await response.json().catch(() => ({})) as MethodResponse
      if (!response.ok) {
        if (mode === "ADD" && result.code === "PROOF_EXPIRED") clearReauthMarker()
        setActionState("error")
        setMessage(safeMethodResponseMessage(result, "The password change could not be saved. Try again."))
        return
      }
      if (mode === "CHANGE") {
        setChangePasswordConfirmed(false)
        documentNavigationStarted = await signOutAfterMethodChange(result.message ?? "Password sign-in was saved.")
      } else {
        applyMethodResponse(result)
        setActionState("success")
        setMessage(result.message ?? "Password sign-in was saved.")
        setAddPasswordConfirmed(false)
        clearReauthMarker()
      }
    } catch {
      setActionState("error")
      setMessage("Something went wrong. Please try again.")
    } finally {
      if (!documentNavigationStarted) finishAction("password")
      if (mode === "CHANGE") {
        setChangeCurrentPassword("")
        setChangeNewPassword("")
        setChangeTwoFactorCode("")
      } else {
        setAddPassword("")
      }
    }
  }

  async function unlinkGoogle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!begin("unlink-google", "saving", "Removing Google sign-in…")) return
    let documentNavigationStarted = false
    try {
      const response = await fetch("/api/account/security/google/unlink", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: unlinkPassword, twoFactorCode: unlinkTwoFactorCode, confirmed: unlinkGoogleConfirmed }),
      })
      const result = await response.json().catch(() => ({})) as MethodResponse
      if (!response.ok) {
        setActionState("error")
        setMessage(safeMethodResponseMessage(result, "Google sign-in could not be removed. Try again."))
        return
      }
      setUnlinkGoogleConfirmed(false)
      documentNavigationStarted = await signOutAfterMethodChange(result.message ?? "Google sign-in was removed.")
    } catch {
      setActionState("error")
      setMessage("Something went wrong. Please try again.")
    } finally {
      if (!documentNavigationStarted) finishAction("unlink-google")
      setUnlinkPassword("")
      setUnlinkTwoFactorCode("")
    }
  }

  async function disablePassword() {
    if (!begin("disable-password", "saving", "Disabling password sign-in…")) return
    let documentNavigationStarted = false
    try {
      const response = await fetch("/api/account/security/password/disable", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmed: disablePasswordConfirmed }),
      })
      const result = await response.json().catch(() => ({})) as MethodResponse
      if (!response.ok) {
        if (result.code === "PROOF_EXPIRED") clearReauthMarker()
        setActionState("error")
        setMessage(safeMethodResponseMessage(result, "Password sign-in could not be disabled. Try again."))
        return
      }
      setDisablePasswordConfirmed(false)
      documentNavigationStarted = await signOutAfterMethodChange(result.message ?? "Password sign-in was disabled.")
    } catch {
      setActionState("error")
      setMessage("Something went wrong. Please try again.")
    } finally {
      if (!documentNavigationStarted) finishAction("disable-password")
    }
  }

  const canAddPassword = !passwordAvailable && googleAccountLinked && reauthComplete
  const canDisablePassword = passwordAvailable && googleAccountLinked && reauthComplete

  return (
    <section aria-labelledby="security-methods-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="security-methods-heading" className="text-base font-semibold">Sign-in methods</h2>
        <p className="text-sm text-muted-foreground">Keep at least one verified way to sign in. A method is removed only after direct confirmation.</p>
      </div>
      <div className="divide-y divide-border border-y border-border">
        <SettingsCompactRow
          title="Email/password"
          trailing={<span className="text-sm text-muted-foreground">{passwordAvailable ? "Enabled" : "Not enabled"}</span>}
          className="px-0"
        />
        <SettingsCompactRow
          title="Google"
          labelId="security-google-method"
          trailing={<span className="text-sm text-muted-foreground">{googleAccountLinked ? "Linked" : "Not linked"}</span>}
          className="px-0"
        />
      </div>

      {!googleAccountLinked ? (
        <AsyncActionButton type="button" variant="outline" disabled={busy} pending={pendingAction === "google-proof"} idleLabel="Link Google sign-in" pendingLabel="Saving sign-in method…" onClick={() => startGoogleProof("SIGN_IN_OR_LINK")} />
      ) : null}

      {!passwordAvailable && googleAccountLinked && !reauthComplete ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Confirm your linked Google account before adding a password.</p>
          <AsyncActionButton type="button" variant="outline" disabled={busy} pending={pendingAction === "google-proof"} idleLabel="Add password" pendingLabel="Saving sign-in method…" onClick={() => startGoogleProof("ADD_PASSWORD")} />
        </div>
      ) : null}

      {passwordAvailable ? (
        <form className={`${settingsInsetClassName} space-y-3 p-4`} onSubmit={savePassword} aria-busy={busy} aria-labelledby="change-password-heading">
          <h3 id="change-password-heading" className="text-sm font-semibold">Change password</h3>
          <div className="max-w-lg space-y-2">
            <Label htmlFor="changeCurrentPassword">Current password</Label>
            <Input id="changeCurrentPassword" type="password" autoComplete="current-password" value={changeCurrentPassword} onChange={(event) => setChangeCurrentPassword(event.target.value)} required disabled={busy} />
          </div>
          <div className="max-w-lg space-y-2">
            <Label htmlFor="changeNewPassword">New password</Label>
            <Input id="changeNewPassword" type="password" autoComplete="new-password" minLength={12} value={changeNewPassword} onChange={(event) => setChangeNewPassword(event.target.value)} required disabled={busy} />
          </div>
          <div className="max-w-lg space-y-2">
            <Label htmlFor="changeTwoFactorCode">Authenticator or backup code (if enabled)</Label>
            <Input id="changeTwoFactorCode" autoComplete="one-time-code" value={changeTwoFactorCode} onChange={(event) => setChangeTwoFactorCode(event.target.value)} disabled={busy} />
          </div>
          <label className="flex gap-3 text-sm text-muted-foreground">
            <input type="checkbox" checked={changePasswordConfirmed} onChange={(event) => setChangePasswordConfirmed(event.target.checked)} disabled={busy} />
            <span>Confirm this password sign-in change.</span>
          </label>
          <AsyncActionButton type="submit" variant="outline" disabled={busy || !changePasswordConfirmed} pending={pendingAction === "password"} idleLabel="Update password" pendingLabel="Saving sign-in method…" />
        </form>
      ) : null}

      {canAddPassword ? (
        <form className={`${settingsInsetClassName} space-y-3 p-4`} onSubmit={savePassword} aria-busy={busy} aria-labelledby="add-password-heading">
          <h3 id="add-password-heading" className="text-sm font-semibold">Add password sign-in</h3>
          <div className="max-w-lg space-y-2">
            <Label htmlFor="addPassword">Create password</Label>
            <Input id="addPassword" type="password" autoComplete="new-password" minLength={12} value={addPassword} onChange={(event) => setAddPassword(event.target.value)} required disabled={busy} />
          </div>
          <label className="flex gap-3 text-sm text-muted-foreground">
            <input type="checkbox" checked={addPasswordConfirmed} onChange={(event) => setAddPasswordConfirmed(event.target.checked)} disabled={busy} />
            <span>Confirm this password sign-in change.</span>
          </label>
          <AsyncActionButton type="submit" variant="outline" disabled={busy || !addPasswordConfirmed} pending={pendingAction === "password"} idleLabel="Add password sign-in" pendingLabel="Saving sign-in method…" />
        </form>
      ) : null}

      {googleAccountLinked && passwordAvailable ? (
        <form className={`${settingsInsetClassName} space-y-3 p-4`} onSubmit={unlinkGoogle} aria-busy={busy} aria-labelledby="unlink-google-heading">
          <h3 id="unlink-google-heading" className="text-sm font-semibold">Remove Google sign-in</h3>
          <div className="max-w-lg space-y-2">
            <Label htmlFor="unlinkPassword">Password to remove Google</Label>
            <Input id="unlinkPassword" type="password" autoComplete="current-password" value={unlinkPassword} onChange={(event) => setUnlinkPassword(event.target.value)} required disabled={busy} />
          </div>
          <div className="max-w-lg space-y-2">
            <Label htmlFor="unlinkTwoFactorCode">Authenticator or backup code to remove Google (if enabled)</Label>
            <Input id="unlinkTwoFactorCode" autoComplete="one-time-code" value={unlinkTwoFactorCode} onChange={(event) => setUnlinkTwoFactorCode(event.target.value)} disabled={busy} />
          </div>
          <label className="flex gap-3 text-sm text-muted-foreground">
            <input type="checkbox" aria-label="Confirm remove Google sign-in" checked={unlinkGoogleConfirmed} onChange={(event) => setUnlinkGoogleConfirmed(event.target.checked)} disabled={busy} />
            <span>Confirm that Google sign-in should be removed.</span>
          </label>
          <AsyncActionButton type="submit" variant="outline" disabled={busy || !unlinkGoogleConfirmed} pending={pendingAction === "unlink-google"} idleLabel="Unlink Google" pendingLabel="Saving sign-in method…" />
        </form>
      ) : googleAccountLinked ? (
        <p className="text-sm text-muted-foreground">Add a password before removing Google so you keep at least one sign-in method.</p>
      ) : null}

      {passwordAvailable && googleAccountLinked && !reauthComplete ? (
        <AsyncActionButton type="button" variant="outline" disabled={busy} pending={pendingAction === "google-proof"} idleLabel="Confirm Google to disable password" pendingLabel="Saving sign-in method…" onClick={() => startGoogleProof("REMOVE_PASSWORD")} />
      ) : null}
      {canDisablePassword ? (
        <section className={`${settingsInsetClassName} space-y-3 p-4`} aria-busy={busy} aria-labelledby="disable-password-heading">
          <h3 id="disable-password-heading" className="text-sm font-semibold">Disable password sign-in</h3>
          <label className="flex gap-3 text-sm text-muted-foreground">
            <input type="checkbox" aria-label="Confirm disable password sign-in" checked={disablePasswordConfirmed} onChange={(event) => setDisablePasswordConfirmed(event.target.checked)} disabled={busy} />
            <span>Confirm that password sign-in should be disabled.</span>
          </label>
          <AsyncActionButton type="button" variant="outline" disabled={busy || !disablePasswordConfirmed} pending={pendingAction === "disable-password"} idleLabel="Disable password sign-in" pendingLabel="Saving sign-in method…" onClick={disablePassword} />
        </section>
      ) : null}

      {message ? (
        <AppInset className="p-3 text-sm">
          <p role={actionState === "error" ? "alert" : busy ? undefined : "status"} aria-live={actionState === "error" ? "assertive" : busy ? undefined : "polite"}>{message}</p>
        </AppInset>
      ) : null}
    </section>
  )
}
