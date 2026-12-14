import {
  CircleCheck,
  Database,
  FilePlus2,
  Flag,
  PlugZap,
  TriangleAlert,
  Undo2,
  Wrench,
} from "lucide-react"
import { Link } from "react-router-dom"
import { StatusBadge } from "@/components/common"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import type { EventRecord } from "@/domain/types"
import { cn } from "cn"
import type { CaseContent, CaseTone } from "./diagnosis-content"
import { formatTimestamp } from "./diagnosis-utils"

const toneStyles: Record<CaseTone, string> = {
  anomaly: "border-destructive/40 bg-destructive/5",
  quality: "border-info/40 bg-info/5",
  constraint: "border-warning/40 bg-warning/5",
  maintenance: "border-info/40 bg-info/5",
  normal: "border-primary/40 bg-primary/5",
}

const toneIcons = {
  anomaly: TriangleAlert,
  quality: Database,
  constraint: PlugZap,
  maintenance: Wrench,
  normal: CircleCheck,
}

const toneText = {
  anomaly: "text-destructive",
  quality: "text-info",
  constraint: "text-warning",
  maintenance: "text-info",
  normal: "text-primary",
}

type TurbineHeaderProps = {
  turbineId: string
  event: EventRecord
  content: CaseContent
  workOrderPath: string | null
  falsePositive: boolean
  demoMode: boolean
  onToggleFalsePositive: () => void
}

export function TurbineHeader({
  turbineId,
  event,
  content,
  workOrderPath,
  falsePositive,
  demoMode,
  onToggleFalsePositive,
}: TurbineHeaderProps) {
  const Icon = toneIcons[content.tone]
  const statusLabel = event.classification === "dismissed_benign"
    ? "设备正常 · 良性报警已排除"
    : undefined
  const workOrderTo = `${workOrderPath ?? ""}${demoMode ? "?demo=1" : ""}`

  return (
    <>
      <PageHeader
        title={`${turbineId} 单机诊断`}
        description="沿信号、基线、规则、替代解释与改判条件检查事件；每个结论都保留人工复核边界。"
        actions={(
          <>
            {workOrderPath ? (
              <Link to={workOrderTo} className={buttonVariants()} data-testid="primary-action">
                <FilePlus2 aria-hidden="true" />
                生成工单建议
              </Link>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={onToggleFalsePositive}
              data-testid="false-positive-action"
              aria-pressed={falsePositive}
            >
              {falsePositive ? <Undo2 aria-hidden="true" /> : <Flag aria-hidden="true" />}
              {falsePositive ? "撤销误报标记" : "标记为误报"}
            </Button>
          </>
        )}
      />

      <section
        className={cn("rounded-lg border p-4 sm:p-6", toneStyles[content.tone])}
        aria-label="诊断结论"
        data-testid="case-verdict"
        data-tone={content.tone}
      >
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <Icon className={cn("mt-0.5 size-5 shrink-0", toneText[content.tone])} aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="m-0 text-xl font-semibold text-foreground">{content.headline}</h2>
              <p className="mb-0 mt-2 max-w-[75ch] text-sm leading-6 text-secondary-foreground">{content.summary}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <StatusBadge status={event.classification} label={statusLabel} />
            <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-1 text-xs font-semibold text-foreground">
              {event.rule_id}
            </span>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3 text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
          <span>{event.eventId} · {event.raw_alarm_ids.length} 条原始报警</span>
          <time dateTime={event.startTime}>{formatTimestamp(event.startTime)}</time>
          <span aria-hidden="true">至</span>
          <time dateTime={event.endTime}>{formatTimestamp(event.endTime)}</time>
        </div>
        {content.actionNote ? (
          <p className="mb-0 mt-3 text-sm font-medium text-foreground">{content.actionNote}</p>
        ) : null}
        {falsePositive ? (
          <p className="mb-0 mt-3 text-sm font-medium text-primary" role="status" data-testid="false-positive-state">
            本地误报标记已记录；规则结果保持不变，刷新后重置。
          </p>
        ) : null}
      </section>
    </>
  )
}
