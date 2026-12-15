import { ArrowDown } from "lucide-react"
import { SectionCard } from "@/components/common"
import type { FleetSummary } from "@/data/repository"
import type { FunnelStageId } from "@/scenario/overview-view"
import { cn } from "cn"

export type FunnelStage = FunnelStageId

type ConvergenceFunnelProps = {
  funnel: FleetSummary["convergenceFunnel"]
  activeStage: FunnelStage
  onStageChange: (stage: FunnelStage) => void
}

export function ConvergenceFunnel({
  funnel,
  activeStage,
  onStageChange,
}: ConvergenceFunnelProps) {
  const stages: ReadonlyArray<{
    id: FunnelStage
    label: string
    value: number
    note: string
  }> = [
    { id: "raw", label: "原始报警", value: funnel.rawAlarms, note: "逐条报警 ID" },
    { id: "events", label: "归并事件", value: funnel.events, note: "同机同类合并" },
    { id: "nonBenign", label: "非良性事件", value: funnel.nonBenign, note: "排除短暂波动" },
    { id: "confirmed", label: "确认异常", value: funnel.confirmed, note: "规则与证据确认" },
  ]

  return (
    <SectionCard
      title="告警收敛"
      description="选择一级，筛选左侧队列。"
      className="min-w-0"
    >
      <ol className="m-0 flex list-none flex-col p-0" aria-label="告警收敛阶段">
        {stages.map((stage, index) => {
          const selected = activeStage === stage.id
          return (
            <li key={stage.id} className="flex flex-col">
              <button
                type="button"
                className={cn(
                  "flex min-w-0 items-center justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-colors duration-150",
                  selected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-secondary-foreground hover:bg-secondary active:bg-accent",
                )}
                aria-pressed={selected}
                aria-label={`${stage.label} ${stage.value}，筛选优先队列`}
                data-testid={`funnel-${stage.id}`}
                onClick={() => onStageChange(stage.id)}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{stage.label}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{stage.note}</span>
                </span>
                <span className={cn("shrink-0 text-2xl font-semibold", selected && "text-primary")}>
                  {stage.value}
                </span>
              </button>
              {index < stages.length - 1 ? (
                <ArrowDown className="my-1 size-4 self-center text-muted-foreground" aria-hidden="true" />
              ) : null}
            </li>
          )
        })}
      </ol>
      <p className="mb-0 mt-4 text-xs text-muted-foreground" aria-live="polite">
        当前显示：{stages.find((stage) => stage.id === activeStage)?.label}
      </p>
    </SectionCard>
  )
}
