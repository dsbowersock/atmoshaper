/** Match names without changing the saved display name or resource identity. */
export function resourceNameKey(name: string) {
  return name.trim().toLowerCase()
}
