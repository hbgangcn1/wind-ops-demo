import { CircleAlert } from "lucide-react"
import { cn } from "cn"
import { Skeleton } from "./Skeleton"

type MetricProps = {
  label: string
  value: string | number | null
  unit?: string
  description?: string
  loading?: boolean
  error?: string | null
  tone?: "default" | "success" | "warning" | "danger" | "info"
  className?: string
}

const valueTones = {
  default: "text-foreground",
  success: "text-primary",
  warning: "text-warning",
  danger: "text-destructive",
  info: "text-info",
}

export function Metric({
  label,
  value,
  unit,
  description,
  loading = false,
  error = null,
  tone = "default",
  className,
}: MetricProps) {
  const isEmpty = value === null || value === ""

  return (
    <div
      className={cn("min-w-0 rounded-lg border border-border bg-card p-4", className)}
      aria-busy={loading}
      aria-live="polite"
    >
      <p className="m-0 text-sm text-muted-foreground">{label}</p>
      {loading ? (
        <div className="mt-3" role="status">
          <span className="sr-only">正在加载{label}</span>
          <Skeleton className="h-8 w-24" />
          <Skeleton className="mt-2 h-4 w-32" />
        </div>
      ) : error ? (
        <div className="mt-3 flex items-start gap-2 text-destructive" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="m-0 text-sm font-medium">指标不可用</p>
            <p className="mb-0 mt-1 text-sm text-muted-foreground">{error}</p>
          </div>
        </div>
      ) : (
        <>
          <p className={cn("mb-0 mt-2 text-2xl font-semibold leading-tight", valueTones[tone])}>
            {isEmpty ? "—" : value}
            {!isEmpty && unit ? <span className="ml-1 text-sm font-normal text-muted-foreground">{unit}</span> : null}
          </p>
          <p className="mb-0 mt-2 text-xs text-muted-foreground">
            {isEmpty ? "暂无数据，不作推断。" : description}
          </p>
        </>
      )}
    </div>
  )
}
