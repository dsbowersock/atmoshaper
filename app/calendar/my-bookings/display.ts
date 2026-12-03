export function clientBookingDate(value: string | Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone,
  }).format(new Date(value))
}

export function clientBookingStatus(status: string) {
  switch (status) {
    case "REQUESTED": return "Awaiting approval or booking setup"
    case "CONFIRMED": return "Confirmed by the practice"
    case "CANCELLED": return "Cancelled"
    case "COMPLETED": return "Completed"
    case "NO_SHOW": return "Missed appointment"
    default: return "Appointment"
  }
}
