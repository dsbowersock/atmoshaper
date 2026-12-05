import nodemailer from "nodemailer-v9"
import { getSiteUrl } from "./auth-env.ts"
import { buildVerificationEmailUrl } from "./auth-registration.js"
import { consumeOperationalRateLimit } from "./operational-rate-limit.ts"
import { PUBLIC_PRODUCT_IDENTITY } from "./public-product-identity.js"

type MailResult = {
  delivered: boolean
  devLink?: string
  notAttempted?: true
}

type MailAttemptClass = "PUBLIC_AUTH" | "SECURITY" | "PRACTICE_INVITATION" | "PRACTICE_HANDOFF" | "PRACTICE_IMPORT" | "WAITLIST_OPENING" | "APPOINTMENT_NOTICE"

const ACCOUNT_CHANGE_EMAIL_SUBJECT_MAX_LENGTH = 200
const ACCOUNT_CHANGE_EMAIL_MESSAGE_MAX_LENGTH = 5_000
const SMTP_DNS_TIMEOUT_MS = 5_000
const SMTP_CONNECTION_TIMEOUT_MS = 10_000
const SMTP_GREETING_TIMEOUT_MS = 10_000
const SMTP_SOCKET_TIMEOUT_MS = 20_000
const EXISTING_ACCOUNT_NOTICE_SUBJECT = `${PUBLIC_PRODUCT_IDENTITY.name} account sign-in request`
const EXISTING_ACCOUNT_NOTICE_MESSAGE =
  `A password registration request was received for this ${PUBLIC_PRODUCT_IDENTITY.name} account. Sign in with your existing password, or use account recovery if you need to reset it. If you did not make this request, no action is needed.`

/**
 * Enforced wall-clock deadline for one account-change SMTP attempt. Admin
 * database transactions finish before SMTP starts; this independent mail
 * deadline is intentionally larger than their short transaction timeout.
 */
export const ACCOUNT_CHANGE_EMAIL_DELIVERY_BUDGET_MS = SMTP_DNS_TIMEOUT_MS
  + SMTP_CONNECTION_TIMEOUT_MS
  + SMTP_GREETING_TIMEOUT_MS
  + SMTP_SOCKET_TIMEOUT_MS

function hasSmtpConfig() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM && (!process.env.SMTP_USER || process.env.SMTP_PASSWORD))
}

function isMailAttemptClass(value: unknown): value is MailAttemptClass {
  return value === "PUBLIC_AUTH" || value === "SECURITY" || value === "PRACTICE_INVITATION" || value === "PRACTICE_HANDOFF" || value === "PRACTICE_IMPORT" || value === "WAITLIST_OPENING" || value === "APPOINTMENT_NOTICE"
}

/**
 * Delivers a fixed-field text message without exposing Nodemailer's raw message
 * or attachment-loading options to callers. This boundary is intentional while
 * Auth.js does not enable its optional email provider, so AtmoShaper loads the
 * patched Nodemailer 9 runtime through an alias without falsifying that peer.
 */
async function sendMail(
  mailClass: MailAttemptClass,
  to: string | { name: string; address: string },
  subject: string,
  text: string,
  actorId?: string,
  beforeDispatch?: () => Promise<boolean>,
): Promise<MailResult> {
  // Durable practice mail claims can be retried only with proof that SMTP never began.
  const unavailable: MailResult = mailClass === "PRACTICE_HANDOFF" || mailClass === "PRACTICE_IMPORT" || mailClass === "WAITLIST_OPENING" || mailClass === "APPOINTMENT_NOTICE"
    ? { delivered: false, notAttempted: true }
    : { delivered: false }
  if (!isMailAttemptClass(mailClass)) {
    return unavailable
  }
  if (!hasSmtpConfig()) {
    return unavailable
  }

  const practiceOperation = {
    PRACTICE_INVITATION: "EMAIL_PRACTICE_INVITATION",
    PRACTICE_HANDOFF: "EMAIL_PRACTICE_HANDOFF",
    PRACTICE_IMPORT: "EMAIL_PRACTICE_IMPORT",
  } as const
  const operation = mailClass === "SECURITY" || mailClass === "PUBLIC_AUTH" || mailClass === "WAITLIST_OPENING" || mailClass === "APPOINTMENT_NOTICE"
    ? null : practiceOperation[mailClass]
  if (operation && !actorId) return unavailable
  const decision = await consumeOperationalRateLimit(mailClass === "WAITLIST_OPENING" || mailClass === "APPOINTMENT_NOTICE"
    ? { operation: mailClass === "WAITLIST_OPENING" ? "EMAIL_WAITLIST_OPENING" : "EMAIL_APPOINTMENT_NOTICE", practiceId: actorId ?? "" }
    : operation ? { operation, actorId: actorId! }
    : { operation: mailClass === "PUBLIC_AUTH" ? "EMAIL_PUBLIC_AUTH" : "EMAIL_SECURITY" })
  if (!decision.allowed) {
    // Expected limiter denials are intentionally silent at this shared mail boundary:
    // attacker-triggered denials must not amplify into unbounded logging/Sentry cost.
    // Future aggregate or sampled caller telemetry may include only allowlisted mail class/policy and reason;
    // never recipient, subject, or decision details.
    return unavailable
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT ?? 587) === 465,
    disableFileAccess: true,
    disableUrlAccess: true,
    dnsTimeout: SMTP_DNS_TIMEOUT_MS,
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    auth: process.env.SMTP_USER
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD,
        }
      : undefined,
  })

  // Run the import's durable fence after all readiness checks and immediately before SMTP.
  if (beforeDispatch && !await beforeDispatch()) return unavailable
  let deliveryTimer: ReturnType<typeof setTimeout> | undefined
  try {
    const delivery = transporter.sendMail({
      from: process.env.SMTP_FROM,
      to,
      subject,
      text,
    })
    const deadline = new Promise<never>((_resolve, reject) => {
      deliveryTimer = setTimeout(() => {
        try {
          transporter.close()
        } catch {
          // Closing is defensive; the generic delivery failure still wins.
        }
        reject(new Error("SMTP delivery deadline exceeded."))
      }, ACCOUNT_CHANGE_EMAIL_DELIVERY_BUDGET_MS)
    })
    // Promise.race attaches rejection handlers to delivery, so a late provider
    // rejection after the deadline cannot become an unhandled rejection.
    await Promise.race([delivery, deadline])
  } catch {
    // Mail providers can include recipient or transport details in their errors.
    // Callers only need the durable delivery result, never provider diagnostics.
    console.error("SMTP delivery failed")
    return { delivered: false } satisfies MailResult
  } finally {
    if (deliveryTimer !== undefined) clearTimeout(deliveryTimer)
  }

  return { delivered: true } satisfies MailResult
}

/**
 * Sends the bounded, plain-text account-change notification already persisted
 * by the admin-operation service. This is intentionally not a general mail
 * API: no HTML, attachments, provider options, or provider error details cross
 * the account-operation boundary.
 */
export async function sendAccountChangeEmail(to: string, subject: string, message: string): Promise<MailResult> {
  if (!isSafeAccountChangeMailField(to, 320) || !isSafeAccountChangeMailField(subject, ACCOUNT_CHANGE_EMAIL_SUBJECT_MAX_LENGTH)
    || !isSafeAccountChangeMailField(message, ACCOUNT_CHANGE_EMAIL_MESSAGE_MAX_LENGTH, true)) {
    return { delivered: false }
  }

  return sendMail("SECURITY", to, subject, message)
}

/** Sends fixed enumeration-safe copy for a password request on an existing account. */
export async function sendExistingAccountRegistrationNotice(email: string): Promise<MailResult> {
  if (!isSafeAccountChangeMailField(email, 320)) {
    return { delivered: false }
  }

  return sendMail(
    "PUBLIC_AUTH",
    email,
    EXISTING_ACCOUNT_NOTICE_SUBJECT,
    EXISTING_ACCOUNT_NOTICE_MESSAGE,
  )
}

/** Sends the fixed practice invitation mail without allowing caller-controlled headers or message text. */
export function sendPracticeInvitationEmail(email: string, url: string, actorId: string) {
  return sendMail(
    "PRACTICE_INVITATION",
    { name: "", address: email },
    `Practice invitation from ${PUBLIC_PRODUCT_IDENTITY.name}`,
    `You were invited to join a practice on ${PUBLIC_PRODUCT_IDENTITY.name}. Sign in with this verified email address and accept before the link expires.\n\n${url}\n\nIf you were not expecting this invitation, you can ignore this email.`,
    actorId,
  )
}

/** Fixed text carries no service name, time, or client information outside the app. */
export function sendAppointmentHandoffEmail(email: string, url: string, actorId: string): Promise<MailResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return Promise.resolve({ delivered: false, notAttempted: true })
  return sendMail(
    "PRACTICE_HANDOFF",
    { name: "", address: email },
    `Appointment update from ${PUBLIC_PRODUCT_IDENTITY.name}`,
    `There is an update to an appointment you booked. Review it here: ${url}\n\nIf you were not expecting this email, you can ignore it.`,
    actorId,
  )
}

/** Generic copy keeps imported appointment details out of email. */
export function sendCalendarImportEmail(email: string, actorId: string, beforeDispatch: () => Promise<boolean>): Promise<MailResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return Promise.resolve({ delivered: false, notAttempted: true })
  return sendMail(
    "PRACTICE_IMPORT",
    { name: "", address: email },
    `Appointment notice from ${PUBLIC_PRODUCT_IDENTITY.name}`,
    `A practice moved its appointment schedule to ${PUBLIC_PRODUCT_IDENTITY.name}. For details about your existing booking, contact the practice directly. If you were not expecting this notice, you can ignore it.`,
    actorId,
    beforeDispatch,
  )
}

/** Opening notices share the practice email budget and omit appointment and recipient details. */
export function sendWaitlistOpeningEmail(email: string, url: string, practiceId: string, expiresAt?: Date, guest = false, leaveUrl?: string): Promise<MailResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return Promise.resolve({ delivered: false, notAttempted: true })
  }
  const opening = expiresAt && guest
    ? "An appointment opening is reserved for you. Open this link and verify your email to review it."
    : expiresAt
      ? `An appointment opening is reserved for your account until ${expiresAt.toUTCString()}. Sign in to review and accept it.`
      : "A time that fits your waitlist request has opened. View the opening and book if it is still available."
  const paragraphs = [opening, url]
  if (leaveUrl) paragraphs.push(`Leave the waitlist: ${leaveUrl}`)
  return sendMail(
    "WAITLIST_OPENING",
    { name: "", address: email },
    `An appointment opening from ${PUBLIC_PRODUCT_IDENTITY.name}`,
    paragraphs.join("\n\n"),
    practiceId,
  )
}

/** A withdrawal uses the same release gate and budget as the original email. */
export function sendWaitlistWithdrawalEmail(email: string, practiceId: string, leaveUrl?: string): Promise<MailResult> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return Promise.resolve({ delivered: false, notAttempted: true })
  }
  const paragraphs = ["The appointment opening is no longer available. Your waitlist entry remains active."]
  if (leaveUrl) paragraphs.push(`Leave the waitlist: ${leaveUrl}`)
  return sendMail(
    "WAITLIST_OPENING",
    { name: "", address: email },
    `Waitlist update from ${PUBLIC_PRODUCT_IDENTITY.name}`,
    paragraphs.join("\n\n"),
    practiceId,
  )
}

/** Send the browser-bound code without adding appointment or practice details to the email. */
export function sendWaitlistGuestVerificationEmail(email: string, code: string, practiceId: string): Promise<MailResult> {
  return sendMail(
    "WAITLIST_OPENING",
    { name: "", address: email },
    "Verify your appointment waitlist opening",
    "Enter this verification code in the browser where you requested it.\n\n" + code
      + "\n\nIf you did not request a code, you can ignore this email.",
    practiceId,
  )
}

/** Reports SMTP configuration without contacting the provider. */
export function isPracticeInvitationMailConfigured() {
  return hasSmtpConfig()
}

function isSafeAccountChangeMailField(value: string, maxLength: number, allowLineBreaks = false): boolean {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength && (allowLineBreaks || !/[\r\n]/.test(value))
}

/**
 * Builds the verification URL for a token and optional post-login callback.
 *
 * @param token Opaque email-verification token placed in the verification URL.
 * @param callbackUrl Optional app-local destination to resume after sign-in.
 * @returns An absolute AtmoShaper verification URL. Unsafe callback values are
 * replaced by the account flow's safe fallback destination.
 */
export function buildVerificationEmailLink(token: string, callbackUrl?: string) {
  return buildVerificationEmailUrl(getSiteUrl(), token, callbackUrl)
}

/**
 * Sends an account-verification email with an optional post-login destination.
 *
 * @param email Recipient email address.
 * @param token Opaque verification token.
 * @param callbackUrl Optional app-local destination; verification-link
 * generation sanitizes unsafe values to the account flow's fallback.
 */
export async function sendVerificationEmail(email: string, token: string, callbackUrl?: string) {
  const link = buildVerificationEmailLink(token, callbackUrl)
  const result = await sendMail(
    "PUBLIC_AUTH",
    email,
    `Verify your ${PUBLIC_PRODUCT_IDENTITY.name} email`,
    `Verify your ${PUBLIC_PRODUCT_IDENTITY.name} account by opening this link:\n\n${link}\n\nThis link expires in 24 hours.`,
  )

  return process.env.NODE_ENV === "production" ? result : { ...result, devLink: link }
}

export async function sendPasswordResetEmail(email: string, token: string) {
  const link = `${getSiteUrl()}/reset-password?token=${encodeURIComponent(token)}`
  const result = await sendMail(
    "PUBLIC_AUTH",
    email,
    `Reset your ${PUBLIC_PRODUCT_IDENTITY.name} password`,
    `Reset your ${PUBLIC_PRODUCT_IDENTITY.name} password by opening this link:\n\n${link}\n\nThis link expires in 60 minutes.`,
  )

  return process.env.NODE_ENV === "production" ? result : { ...result, devLink: link }
}

/** Builds one of two fixed setup messages from authoritative linked-method state. */
export function passwordSetupEmailCopy(link: string, googleLinked: boolean) {
  const subject = `Add password sign-in to your ${PUBLIC_PRODUCT_IDENTITY.name} account`
  const sharedEnding = "This link expires in 60 minutes. If you did not request this, ignore this email and nothing will change."
  const text = googleLinked
    ? `A password registration request was received for the same ${PUBLIC_PRODUCT_IDENTITY.name} account you already use with Google.\n\nComplete this secure link to add email and password sign-in to that same account:\n\n${link}\n\nThis does not create a duplicate account and does not disconnect Google sign-in. ${sharedEnding}`
    : `A password registration request was received for an existing ${PUBLIC_PRODUCT_IDENTITY.name} account.\n\nComplete this secure link to add email and password sign-in to that same account:\n\n${link}\n\nThis does not create a duplicate account. Existing sign-in methods remain connected. ${sharedEnding}`
  return { subject, text }
}

/**
 * Sends fixed same-account setup copy selected only from authoritative linked
 * Google state. The reset-token route remains the credential mutation owner.
 */
export async function sendPasswordSetupEmail(email: string, token: string, googleLinked: boolean) {
  const link = `${getSiteUrl()}/reset-password?token=${encodeURIComponent(token)}`
  const copy = passwordSetupEmailCopy(link, googleLinked)
  const result = await sendMail("PUBLIC_AUTH", email, copy.subject, copy.text)

  return process.env.NODE_ENV === "production" ? result : { ...result, devLink: link }
}

/** Use identical generic copy across transports. Booking details stay behind the scoped link. */
export function appointmentNoticeText(kind: "CONFIRMATION" | "REMINDER" | "COUPLES_UPDATE", managementUrl: string) {
  const intro = kind === "CONFIRMATION" ? "Your booking is confirmed." : "This is a reminder about your booking."
  return `${intro}\n\nOpen your booking or change your message preferences: ${managementUrl}`
}

/** Recovery mail proves possession of the saved inbox without including booking details. */
export function sendGuestBookingRecoveryEmail(email: string, url: string, practiceId: string, beforeDispatch: () => Promise<boolean>) {
  return sendMail("APPOINTMENT_NOTICE", { name: "", address: email },
    `${PUBLIC_PRODUCT_IDENTITY.name} booking link`,
    `Open your booking within 30 minutes: ${url}\n\nIf you did not request a link, you can ignore this email.`, practiceId, beforeDispatch)
}

export function sendAppointmentNoticeEmail(
  email: string, kind: "CONFIRMATION" | "REMINDER" | "COUPLES_UPDATE", url: string, practiceId: string, attendanceOnly = false,
) {
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Promise.resolve({ delivered: false, notAttempted: true as const })
  }
  const subject = kind === "COUPLES_UPDATE" ? "Appointment update" : kind === "CONFIRMATION" ? "Booking confirmation" : "Booking reminder"
  const attendanceMessage = kind === "COUPLES_UPDATE" ? "The practice updated your appointment."
    : kind === "CONFIRMATION" ? "Your visit is confirmed." : "This is a reminder about your visit."
  return sendMail("APPOINTMENT_NOTICE", { name: "", address: email },
    `${PUBLIC_PRODUCT_IDENTITY.name} ${subject.toLowerCase()}`,
    attendanceOnly ? `${attendanceMessage}\n\nOpen your attendance details: ${url}` : appointmentNoticeText(kind, url), practiceId)
}
