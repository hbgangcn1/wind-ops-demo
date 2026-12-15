import { Metric } from "@/components/common"
import type { OverviewKpisView } from "@/scenario/overview-view"

type KpiStripProps = {
  kpis: OverviewKpisView | null
  loading?: boolean
}

export function KpiStrip({ kpis, loading = false }: KpiStripProps) {
  const availability = kpis?.availability ?? null
  const confirmedAnomalies = kpis?.confirmedAnomalies ?? null
  const lostEnergy = kpis?.lostEnergy ?? null
  const confirmedWorkOrders = kpis?.confirmedWorkOrders ?? null

  return (
    <section aria-label="全场关键指标" className="min-w-0">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="全场可利用率"
          value={availability === null ? null : availability.value.toFixed(1)}
          unit="%"
          description={availability?.description}
          tone="success"
          loading={loading}
        />
        <Metric
          label="确认异常"
          value={confirmedAnomalies === null ? null : confirmedAnomalies.value}
          unit="台"
          description={confirmedAnomalies?.description}
          tone="danger"
          loading={loading}
        />
        <Metric
          label="今日估计损失电量"
          value={lostEnergy === null ? null : lostEnergy.value.toFixed(1)}
          unit="MWh"
          description={lostEnergy?.description}
          tone="warning"
          loading={loading}
        />
        <Metric
          label="确认异常工单"
          value={confirmedWorkOrders === null ? null : confirmedWorkOrders.value}
          unit="张"
          description={confirmedWorkOrders?.description}
          loading={loading}
        />
      </div>
      {!loading && kpis?.p3Note ? (
        <p className="mb-0 mt-3 text-xs text-muted-foreground">
          {kpis.p3Note}
        </p>
      ) : null}
    </section>
  )
}
