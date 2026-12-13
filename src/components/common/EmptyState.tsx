import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { Inbox } from "lucide-react"
import { cn } from "cn"

type EmptyStateProps = {
  title: string
  description: string
  icon?: LucideIcon
  action?: ReactNode
  tone?: "default" | "error"
  compact?: boolean
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  tone = "default",
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-center justify-center border border-dashed border-border bg-card px-4 text-center",
        compact ? "gap-2 py-6" : "min-h-64 gap-3 py-8",
      )}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon
        className={cn("size-6", tone === "error" ? "text-destructive" : "text-muted-foreground")}
        aria-hidden="true"
      />
      <div className="max-w-[65ch]">
        <h3 className="m-0 text-base font-semibold text-foreground">{title}</h3>
        <p className="mb-0 mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action ? <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  )
}
