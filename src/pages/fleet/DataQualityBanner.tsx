import { useId } from "react"
import { Database } from "lucide-react"
import { DataQualityBadge } from "@/components/common"
import type { DataQualityStatus } from "@/components/common"
import type { FleetSummary } from "@/data/repository"

type DataQualityBannerProps = {
  items: FleetSummary["dataQualityBanner"]
}

const qualityContent: Readonly<Record<string, {
  status: DataQualityStatus
  label: string
  action: string
}>> = {
  "WT-02": {
    status: "frozen_sensor",
    label: "风向传感器冻结",
    action: "P3 传感器检查 · 不计入确认异常工单",
  },
  "WT-06": {
    status: "communication_gap",
    label: "通信中断",
    action: "先恢复遥测 · 没有数据，不做故障推断",
  },
  "WT-08": {
    status: "curtailment",
    label: "电网限功率",
    action: "外部约束 · 不生成设备故障工单",
  },
  "WT-01": {
    status: "maintenance",
    label: "计划维护",
    action: "按计划执行 · 不生成设备故障工单",
  },
}

const displayOrder = ["WT-02", "WT-06", "WT-08", "WT-01"]

export function DataQualityBanner({ items }: DataQualityBannerProps) {
  const titleId = useId()

  return (
    <section
      className="rounded-lg border border-info/40 bg-info/5 p-4"
      aria-labelledby={titleId}
      data-testid="data-quality-banner"
    >
      <div className="flex items-start gap-3">
        <Database className="mt-0.5 size-5 shrink-0 text-info" aria-hidden="true" />
        <div>
          <h2 id={titleId} className="m-0 text-base font-semibold">数据质量与运行约束</h2>
          <p className="mb-0 mt-1 text-sm text-muted-foreground">
            4 项已分流，不计入设备故障；每一项仍有明确下一步。
          </p>
        </div>
      </div>
      <ul className="m-0 mt-4 grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-4">
        {displayOrder.map((turbineId) => {
          const item = items.find((candidate) => candidate.turbineId === turbineId)
          const content = qualityContent[turbineId]
          if (!item || !content) return null

          return (
            <li key={turbineId} className="min-w-0 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm font-semibold">{turbineId}</strong>
                <DataQualityBadge status={content.status} label={content.label} />
              </div>
              <p className="mb-0 mt-2 text-xs text-muted-foreground">{content.action}</p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
