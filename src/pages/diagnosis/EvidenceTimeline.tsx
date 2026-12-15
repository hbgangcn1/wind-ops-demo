import { useMemo } from "react"
import { EmptyState, SectionCard } from "@/components/common"
import type { BaselineSetZ, CalendarEntryZ, TurbineSeriesZ } from "@/data/schema"
import type { EventRecord, RawAlarm } from "@/domain/types"
import { buildEvidenceStats } from "@/scenario/evidence"
import type { EvidenceStat } from "@/scenario/evidence"
import { formatTimestamp } from "./diagnosis-utils"

type EvidenceTimelineProps = {
  series: TurbineSeriesZ
  event: EventRecord
  alarms: RawAlarm[]
  baseline: BaselineSetZ
  calendar: CalendarEntryZ[]
}

export function EvidenceTimeline({
  series,
  event,
  alarms,
  baseline,
  calendar,
}: EvidenceTimelineProps) {
  // Pure per-event evidence statistics (src/scenario/evidence.ts): every
  // value, day label and metric choice is derived from the active scenario's
  // data — no preset literal (312.4 / D9 / D17 / 18 / WT-10) anywhere.
  const stats = useMemo<EvidenceStat[]>(
    () => buildEvidenceStats({ event, series, baseline, alarms, calendar }),
    [alarms, baseline, calendar, event, series],
  )

  return (
    <SectionCard
      title="证据时间线"
      description="基线、观察值与偏差使用同一时间口径；方法列说明统计窗口及其不能替代的规则计算。"
      className="min-w-0"
      contentClassName="min-w-0"
      footer={<p className="m-0 text-xs text-muted-foreground">基线拟合：{formatTimestamp(baseline.fitWindow.startTime)} — {formatTimestamp(baseline.fitWindow.endTime)}</p>}
    >
      {stats.length === 0 ? (
        <EmptyState compact title="暂无可计算的证据统计" description="缺失数据不作替代推断；请先恢复采集。" />
      ) : (
        <div className="min-w-0" data-testid="evidence-timeline">
          <div className="hidden grid-cols-5 gap-3 border-b border-border pb-2 text-xs font-medium text-muted-foreground md:grid" aria-hidden="true">
            <span>指标</span><span>基线</span><span>观察值</span><span>偏差</span><span>方法</span>
          </div>
          <ol className="m-0 list-none p-0">
            {stats.map((item) => (
              <li
                key={item.id}
                className="grid min-w-0 grid-cols-2 gap-3 border-t border-border py-4 first:border-t-0 md:grid-cols-5 md:first:border-t"
                data-testid="evidence-stat"
                data-metric={item.metric}
                data-baseline={item.baseline}
                data-observed={item.observed}
                data-deviation={item.deviation}
              >
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">指标</span>
                  <strong className="block text-sm font-semibold text-foreground">{item.metric}</strong>
                  <time className="mt-1 block text-xs leading-5 text-muted-foreground">{item.timeLabel}</time>
                </div>
                <div className="min-w-0 text-sm">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">基线</span>
                  <span>{item.baseline.toFixed(item.digits)} <span className="text-xs text-muted-foreground">{item.unit}</span></span>
                </div>
                <div className="min-w-0 text-sm font-medium">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">观察值</span>
                  <span>{item.observed.toFixed(item.digits)} <span className="text-xs font-normal text-muted-foreground">{item.unit}</span></span>
                </div>
                <div className="min-w-0 text-sm font-medium">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">偏差</span>
                  <span>{item.deviation > 0 ? "+" : ""}{item.deviation.toFixed(item.digits)} <span className="text-xs font-normal text-muted-foreground">{item.unit}</span></span>
                </div>
                <div className="col-span-2 min-w-0 text-sm leading-6 text-muted-foreground md:col-span-1 md:text-xs">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">方法</span>
                  {item.method}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </SectionCard>
  )
}
