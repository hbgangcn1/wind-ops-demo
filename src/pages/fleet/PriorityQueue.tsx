import { ArrowUpRight, ChevronRight, ListFilter } from "lucide-react"
import { Link } from "react-router-dom"
import {
  EmptyState,
  SectionCard,
  SeverityBadge,
  StatusBadge,
} from "@/components/common"
import type { Severity } from "@/components/common"
import { Button } from "@/components/ui/button"
import type { EventRecord, WorkOrder } from "@/domain/types"
import type { OverviewQueueView } from "@/scenario/overview-view"
import { cn } from "cn"
import type { FunnelStage } from "./ConvergenceFunnel"

type QueueItem = {
  key: string
  eventId: string
  rawAlarmId: string | null
  turbineId: string
  classification: EventRecord["classification"]
  reason: string
  rawAlarmCount: number
  lostEnergyMWh: number | null
  severity: Severity | null
}

type PriorityQueueProps = {
  queue: OverviewQueueView
  events: EventRecord[]
  workOrders: WorkOrder[]
  activeStage: FunnelStage
  onClearFilter: () => void
  demoMode: boolean
}

function severityFor(priority: WorkOrder["priority"] | undefined): Severity | null {
  if (priority === "P1") return "high"
  if (priority === "P2") return "medium"
  if (priority === "P3") return "low"
  return null
}

export function PriorityQueue({
  queue,
  events,
  workOrders,
  activeStage,
  onClearFilter,
  demoMode,
}: PriorityQueueProps) {
  const primaryAction = queue.primaryAction

  const sortedEvents = [...events].sort((left, right) => {
    const leftRank = queue.priorityOrder.indexOf(left.turbineId)
    const rightRank = queue.priorityOrder.indexOf(right.turbineId)
    const normalizedLeft = leftRank === -1 ? queue.priorityOrder.length : leftRank
    const normalizedRight = rightRank === -1 ? queue.priorityOrder.length : rightRank
    return normalizedLeft - normalizedRight || left.eventId.localeCompare(right.eventId)
  })

  const filteredEvents = sortedEvents.filter((event) => {
    if (activeStage === "confirmed") return event.classification === "confirmed_anomaly"
    if (activeStage === "nonBenign") return event.classification !== "dismissed_benign"
    return true
  })

  const items = filteredEvents.flatMap<QueueItem>((event): QueueItem[] => {
    const workOrder = workOrders.find((order) => order.workOrderId === event.work_order_id)
    const common = {
      eventId: event.eventId,
      turbineId: event.turbineId,
      classification: event.classification,
      reason: event.description,
      rawAlarmCount: event.raw_alarm_ids.length,
      severity: severityFor(workOrder?.priority),
    }

    if (activeStage === "raw") {
      return event.raw_alarm_ids.map((rawAlarmId) => ({
        ...common,
        key: rawAlarmId,
        rawAlarmId,
        lostEnergyMWh: null,
      }))
    }

    return [{
      ...common,
      key: event.eventId,
      rawAlarmId: null,
      lostEnergyMWh: event.classification === "confirmed_anomaly"
        ? queue.lostEnergyByTurbine[event.turbineId] ?? null
        : null,
    }]
  })

  // The first item of the primary turbine carries the page-level CTA.
  const primaryIndex =
    primaryAction === null
      ? -1
      : items.findIndex((item) => item.turbineId === primaryAction.turbineId)

  return (
    <SectionCard
      title="今日优先队列"
      description={queue.stageDescriptions[activeStage]}
      className="min-w-0"
      actions={activeStage !== "events" ? (
        <Button variant="ghost" size="sm" onClick={onClearFilter}>
          <ListFilter aria-hidden="true" />
          清除筛选
        </Button>
      ) : undefined}
    >
      <div className="mb-3 flex items-center justify-between gap-4 text-xs text-muted-foreground">
        <span>当前队列</span>
        <span><strong className="font-semibold text-foreground" data-testid="queue-count">{items.length}</strong> 条</span>
      </div>
      {items.length === 0 ? (
        <EmptyState
          compact
          title="当前阶段没有队列项"
          description={queue.emptyDescription}
          action={<Button variant="outline" onClick={onClearFilter}>查看全部事件</Button>}
        />
      ) : (
        <ol
          className={cn(
            "m-0 flex list-none flex-col p-0",
            activeStage !== "confirmed" && "max-h-96 overflow-y-auto pr-2",
          )}
          data-testid="priority-queue"
          data-stage={activeStage}
        >
          {items.map((item, index) => {
            const isPrimary = primaryAction !== null && index === primaryIndex
            const diagnosisPath = `/diagnosis/${item.turbineId.toLowerCase()}${demoMode ? "?demo=1" : ""}`

            return (
              <li
                key={item.key}
                className="border-t border-border first:border-t-0"
                data-testid="queue-item"
                data-turbine-id={item.turbineId}
              >
                <Link
                  to={diagnosisPath}
                  className="group flex flex-col gap-3 rounded-md px-2 py-3 transition-colors duration-150 hover:bg-secondary/70 active:bg-secondary sm:flex-row sm:items-center sm:justify-between"
                  data-testid={isPrimary ? "primary-action" : undefined}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold">{item.turbineId}</span>
                      <StatusBadge status={item.classification} />
                      {item.severity && activeStage !== "raw" ? (
                        <SeverityBadge severity={item.severity} label={workOrders.find((order) => order.turbineId === item.turbineId && order.priority !== "P3")?.priority ?? undefined} />
                      ) : null}
                    </div>
                    <p className="mb-0 mt-2 text-sm text-secondary-foreground">
                      {item.rawAlarmId
                        ? `${item.rawAlarmId} · 归属 ${item.eventId} · ${item.reason}`
                        : item.reason}
                    </p>
                    {!item.rawAlarmId ? (
                      <p className="mb-0 mt-1 text-xs text-muted-foreground">
                        {item.eventId} · 归并 {item.rawAlarmCount} 条原始报警
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-3">
                    {item.lostEnergyMWh !== null ? (
                      <span className="text-sm font-medium text-warning">
                        今日损失 {item.lostEnergyMWh.toFixed(1)} MWh
                      </span>
                    ) : null}
                    {isPrimary && primaryAction !== null ? (
                      <span className="inline-flex min-h-9 items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
                        {primaryAction.text}
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-sm text-primary">
                        查看诊断
                        <ChevronRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </SectionCard>
  )
}
