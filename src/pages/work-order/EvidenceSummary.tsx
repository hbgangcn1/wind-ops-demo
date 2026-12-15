import { ArrowUpRight, FileText } from "lucide-react"
import { Link } from "react-router-dom"
import { SectionCard } from "@/components/common"
import { buttonVariants } from "@/components/ui/button"
import { formatRuleSummary } from "@/pages/diagnosis/diagnosis-content"
import type { EventRecord, WorkOrder } from "@/domain/types"

function formatUtc(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`
}

type EvidenceSummaryProps = {
  draft: WorkOrder
  event?: EventRecord
  demoMode: boolean
}

export function EvidenceSummary({ draft, event, demoMode }: EvidenceSummaryProps) {
  const diagnosisPath = `/diagnosis/${draft.turbineId.toLowerCase()}${demoMode ? "?demo=1" : ""}`

  return (
    <SectionCard
      title="证据摘要"
      description="工单只承接已归并事件；故障假设仍可在诊断页复核。"
      className="min-w-0"
      actions={(
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-warning/40 bg-warning/5 px-2 py-1 text-xs font-semibold text-warning">
          <FileText className="size-3.5" aria-hidden="true" />
          {draft.aiDraftLabel}
        </span>
      )}
    >
      <p className="m-0 max-w-[75ch] text-sm leading-7 text-secondary-foreground" data-testid="evidence-summary">
        {draft.evidenceSummary}
      </p>
      {event ? (
        <dl className="m-0 mt-4 grid gap-4 border-y border-border py-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">关联事件</dt>
            <dd className="m-0 mt-1 font-mono text-sm font-semibold text-foreground">{event.eventId}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">规则依据</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-foreground">{event.rule_id}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">归并原始报警</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-foreground">{event.raw_alarm_ids.length} 条</dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="text-xs font-medium text-muted-foreground">判定条件</dt>
            <dd className="m-0 mt-1 max-w-[75ch] text-sm leading-6 text-secondary-foreground">{formatRuleSummary(event)}</dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="text-xs font-medium text-muted-foreground">事件窗口</dt>
            <dd className="m-0 mt-1 text-sm leading-6 text-secondary-foreground">
              <time dateTime={event.startTime}>{formatUtc(event.startTime)}</time>
              <span> 至 </span>
              <time dateTime={event.endTime}>{formatUtc(event.endTime)}</time>
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mb-0 mt-4 border-y border-border py-4 text-sm text-warning" role="status">
          未找到关联事件；请返回诊断页核对，不要据此执行工单。
        </p>
      )}
      <Link to={diagnosisPath} className={`${buttonVariants({ variant: "outline" })} mt-4`}>
        查看 {draft.turbineId} 完整证据链
        <ArrowUpRight aria-hidden="true" />
      </Link>
    </SectionCard>
  )
}
