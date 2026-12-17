import { redirect } from "next/navigation"
import { getSettingsEntryHref } from "@/lib/account-page"

export default function SettingsPage() {
  redirect(getSettingsEntryHref())
}
