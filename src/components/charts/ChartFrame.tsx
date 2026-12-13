import type { ReactNode } from "react"
import { ChartNoAxesCombined, CircleAlert, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { EmptyState } from "@/components/common/EmptyState"
import { Skeleton } from "@/components/common/Skeleton"

type ChartFrameProps = {
  title: string
  subtitle?: string
  legend?: ReactNode
  actions?: ReactNode
  loading?: boolean
  empty?: boolean
  error?: string | null
  onRetry?: () => void
  retrying?: boolean
  emptyAction?: ReactNode
  children: ReactNode
}

export function ChartFrame({
  title,
  subtitle,
  legend,
  actions,
  loading = false,
  empty = false,
  error = null,
  onRetry,
  retrying = false,
  emptyAction,
  children,
}: ChartFrameProps) {
  return (
    <Card className="gap-0 overflow-visible rounded-lg border border-border py-0 ring-0" aria-busy={loading}>
      <CardHeader className="gap-2 border-b px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <CardTitle className="text-lg">{title}</CardTitle>
          {subtitle ? <CardDescription className="mt-1">{subtitle}</CardDescription> : null}
        </div>
        {actions ? <CardAction className="max-w-full">{actions}</CardAction> : null}
        {legend ? <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">{legend}</div> : null}
      </CardHeader>
      <CardContent className="min-w-0 p-4 sm:p-6">
        {loading ? (
          <div className="flex h-80 flex-col justify-end gap-3" role="status" aria-live="polite">
            <span className="sr-only">正在加载图表数据</span>
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : error ? (
          <EmptyState
            icon={CircleAlert}
            tone="error"
            title="图表数据不可用"
            description={error}
            action={onRetry ? (
              <Button variant="outline" onClick={onRetry} disabled={retrying} aria-busy={retrying}>
                <RotateCcw aria-hidden="true" />
                {retrying ? "正在重试…" : "重新加载"}
              </Button>
            ) : undefined}
          />
        ) : empty ? (
          <EmptyState
            icon={ChartNoAxesCombined}
            title="暂无可绘制数据"
            description="当前筛选条件下没有数据。调整时间范围或清除筛选后再查看。"
            action={emptyAction}
          />
        ) : children}
      </CardContent>
    </Card>
  )
}
