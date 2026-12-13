import { Metric } from "@/components/common"

type KpiStripProps = {
  availability: number
  confirmedAnomalies: number
  estimatedLostEnergyMWh: number
  workOrderCount: number
  hasSensorInspection: boolean
  loading?: boolean
}

export function KpiStrip({
  availability,
  confirmedAnomalies,
  estimatedLostEnergyMWh,
  workOrderCount,
  hasSensorInspection,
  loading = false,
}: KpiStripProps) {
  return (
    <section aria-label="全场关键指标" className="min-w-0">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="全场可利用率"
          value={availability.toFixed(1)}
          unit="%"
          description="当前 10 台机组的合成运行统计"
          tone="success"
          loading={loading}
        />
        <Metric
          label="确认异常"
          value={confirmedAnomalies}
          unit="台"
          description="规则与证据同时确认，不含良性报警"
          tone="danger"
          loading={loading}
        />
        <Metric
          label="今日估计损失电量"
          value={estimatedLostEnergyMWh.toFixed(1)}
          unit="MWh"
          description="仅汇总今日 4 个确认异常"
          tone="warning"
          loading={loading}
        />
        <Metric
          label="确认异常工单"
          value={workOrderCount}
          unit="张"
          description="每个确认异常对应一张工单"
          loading={loading}
        />
      </div>
      {!loading && hasSensorInspection ? (
        <p className="mb-0 mt-3 text-xs text-muted-foreground">
          另有 WT-02 的 P3 传感器检查行动；它属于数据质量处置，不计入上述 4 张确认异常工单。
        </p>
      ) : null}
    </section>
  )
}
