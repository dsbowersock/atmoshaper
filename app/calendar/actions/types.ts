export type AppointmentActionState = {
  status: "idle" | "outside-availability" | "preview" | "error"
  message: string
  overrideKey?: string
  preview?: {
    token: string
    timezone: string
    occurrences: { position: number; date: string; startsAt?: string; endsAt?: string; conflict: string }[]
  }
}
