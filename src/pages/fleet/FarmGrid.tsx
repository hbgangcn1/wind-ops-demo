import { useId } from "react"
import { ArrowUpRight } from "lucide-react"
import { Link } from "react-router-dom"
import { StatusBadge } from "@/components/common"
import type { OperationalStatus } from "@/components/common"
import type { FleetSummary } from "@/data/repository"
import type { EventRecord } from "@/domain/types"
import { cn } from "cn"

type FarmGridProps = {
  turbines: FleetSummary["farmGrid"]
  events: EventRecord[]
  demoMode: boolean
}

function operationalStatus(turbineId: string, events: EventRecord[]): OperationalStatus {
  const classifications = new Set(
    events.filter((event) => event.turbineId === turbineId).map((event) => event.classification),
  )

  if (classifications.has("confirmed_anomaly")) return "confirmed_anomaly"
  if (classifications.has("data_quality")) return "data_quality"
  if (classifications.has("external_constraint")) return "external_constraint"
  if (classifications.has("maintenance")) return "maintenance"
  return "normal"
}

export function FarmGrid({ turbines, events, demoMode }: FarmGridProps) {
  const titleId = useId()

  return (
    <section className="min-w-0" aria-labelledby={titleId}>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id={titleId} className="m-0 text-xl font-semibold">机组状态</h2>
          <p className="mb-0 mt-1 text-sm text-muted-foreground">
            健康分由规则结果计算；功率为合成 SCADA 最新点。
          </p>
        </div>
        <p className="m-0 text-xs font-medium text-muted-foreground">示意布局，非地理坐标</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {turbines.map((turbine) => {
          const status = operationalStatus(turbine.turbineId, events)
          const diagnosisPath = `/diagnosis/${turbine.turbineId.toLowerCase()}${demoMode ? "?demo=1" : ""}`

          return (
            <Link
              key={turbine.turbineId}
              to={diagnosisPath}
              className="group min-w-0 rounded-lg border border-border bg-card p-4 transition-colors duration-150 hover:border-primary/60 hover:bg-secondary/70 active:bg-secondary"
              data-testid="turbine-card"
              data-turbine-id={turbine.turbineId}
              aria-label={`查看 ${turbine.turbineId} 诊断`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-semibold">{turbine.turbineId}</span>
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
              </div>
              <div className="mt-3">
                <StatusBadge status={status} />
              </div>
              <dl className="mb-0 mt-4 flex flex-col gap-3">
                <div className="flex items-end justify-between gap-2">
                  <dt className="text-xs text-muted-foreground">规则健康分</dt>
                  <dd className={cn(
                    "m-0 text-xl font-semibold",
                    turbine.healthScore < 80
                      ? "text-destructive"
                      : turbine.healthScore < 100
                        ? "text-warning"
                        : "text-foreground",
                  )}>
                    {turbine.healthScore}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">当前功率</dt>
                  <dd className="mb-0 mt-1 text-sm font-medium">
                    {Math.round(turbine.currentPower).toLocaleString("zh-CN")} <span className="text-xs font-normal text-muted-foreground">kW</span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                  <dt className="text-xs text-muted-foreground">归并事件</dt>
                  <dd className="m-0 text-sm font-medium">{turbine.eventCount} 个</dd>
                </div>
              </dl>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
