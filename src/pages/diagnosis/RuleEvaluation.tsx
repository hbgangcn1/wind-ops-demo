import { CircleCheck, ShieldCheck } from "lucide-react"
import { SectionCard } from "@/components/common"
import type { EventRecord } from "@/domain/types"
import { formatRuleSummary, ruleGuards, rulePredicates } from "./diagnosis-content"

const resultCopy: Record<EventRecord["classification"], string> = {
  confirmed_anomaly: "通过 · 确认异常",
  data_quality: "通过 · 数据质量",
  external_constraint: "通过 · 外部约束",
  maintenance: "通过 · 计划维护",
  dismissed_benign: "通过 · 良性排除",
}

type RuleEvaluationProps = {
  events: EventRecord[]
  primaryEvent: EventRecord
}

export function RuleEvaluation({ events, primaryEvent }: RuleEvaluationProps) {
  const orderedEvents = [
    primaryEvent,
    ...events.filter((event) => event.eventId !== primaryEvent.eventId),
  ]

  return (
    <SectionCard
      title="规则评估"
      description="谓词逐字保留规则规范的阈值、持续性与守卫；结果来自派生事件，不由解释文本决定。"
      className="min-w-0"
    >
      <div className="min-w-0">
        {orderedEvents.map((event, index) => (
          <article
            key={event.eventId}
            className="border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0"
            data-testid="rule-evaluation"
            data-rule-id={event.rule_id}
            data-result={event.classification}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-base font-semibold">{event.rule_id}</strong>
                <span className="text-xs text-muted-foreground">{event.eventId}</span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2 py-1 text-xs font-semibold text-primary">
                <CircleCheck className="size-3.5" aria-hidden="true" />
                {resultCopy[event.classification]}
              </span>
            </div>
            <p className="mb-0 mt-3 text-sm font-medium text-foreground">{formatRuleSummary(event)}</p>
            <p className="mb-0 mt-2 text-sm leading-6 text-secondary-foreground">{rulePredicates[event.rule_id] ?? "谓词未登记，需回到规则规范复核。"}</p>
            <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0" aria-label={`${event.rule_id} 守卫与处置`}>
              {(ruleGuards[event.rule_id] ?? []).map((guard) => (
                <li key={guard} className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-info" aria-hidden="true" />
                  {guard}
                </li>
              ))}
            </ul>
            {index === 0 && orderedEvents.length > 1 ? (
              <p className="mb-0 mt-3 text-xs text-muted-foreground">以下为本机其他归并事件，不与主事件合并判断。</p>
            ) : null}
          </article>
        ))}
      </div>
    </SectionCard>
  )
}
