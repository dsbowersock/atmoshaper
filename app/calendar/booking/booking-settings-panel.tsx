import type { ReactNode } from "react"
import styles from "./booking-settings.module.css"

/** Groups settings in the same frame regardless of how each form saves. */
export function BookingSettingsPanel({ title, description, icon, children }: {
  title: string
  description?: string
  icon?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <h3 className="flex items-center gap-2 break-words text-base font-semibold [overflow-wrap:anywhere]">
          {icon}
          <span className="min-w-0">{title}</span>
        </h3>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </header>
      {children != null && <div className={styles.panelBody}>{children}</div>}
    </section>
  )
}
