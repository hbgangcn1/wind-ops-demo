import { useEffect, useState } from "react"
import { ArrowRight, CircleAlert, RotateCcw } from "lucide-react"
import { Link, useLocation } from "react-router-dom"
import { EmptyState, SectionCard, Skeleton } from "@/components/common"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import { loadFleetOverview } from "@/data/repository"
import type { FleetOverviewData } from "@/data/repository"
import { AlarmTrend } from "./AlarmTrend"
import { ConvergenceFunnel } from "./ConvergenceFunnel"
import type { FunnelStage } from "./ConvergenceFunnel"
import { DataQualityBanner } from "./DataQualityBanner"
import { FarmGrid } from "./FarmGrid"
import { KpiStrip } from "./KpiStrip"
import { NotTodayList } from "./NotTodayList"
import { PriorityQueue } from "./PriorityQueue"

const priorityOrder = ["WT-03", "WT-07", "WT-09", "WT-05"] as const

const lostEnergyByTurbine: Readonly<Record<string, number>> = {
  "WT-03": 0.8,
  "WT-07": 0.7,
  "WT-09": 0.5,
  "WT-05": 0.3,
}

function FleetLoading() {
  return (
    <>
      <KpiStrip
        availability={0}
        confirmedAnomalies={0}
        estimatedLostEnergyMWh={0}
        workOrderCount={0}
        hasSensorInspection={false}
        loading
      />
      <div className="grid min-w-0 gap-6 xl:grid-cols-5" role="status">
        <span className="sr-only">正在加载全场总览</span>
        <SectionCard title="今日优先队列" className="min-w-0 xl:col-span-3">
          <div className="flex flex-col gap-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </SectionCard>
        <SectionCard title="告警收敛" className="min-w-0 xl:col-span-2">
          <Skeleton className="h-72 w-full" />
        </SectionCard>
      </div>
    </>
  )
}

export function FleetOverviewPage() {
  const { search } = useLocation()
  const demoMode = new URLSearchParams(search).get("demo") === "1"
  const [data, setData] = useState<FleetOverviewData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryIndex, setRetryIndex] = useState(0)
  const [activeStage, setActiveStage] = useState<FunnelStage>("confirmed")

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(null)
    setData(null)

    loadFleetOverview(controller.signal)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((caught: unknown) => {
        if (!active || (caught instanceof DOMException && caught.name === "AbortError")) return
        setError(caught instanceof Error ? caught.message : "发生未知数据错误。")
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [retryIndex])

  const confirmedWorkOrderIds = new Set(
    data?.events
      .filter((event) => event.classification === "confirmed_anomaly")
      .map((event) => event.work_order_id)
      .filter((workOrderId): workOrderId is string => workOrderId !== null) ?? [],
  )
  const confirmedWorkOrderCount = data?.workOrders.filter(
    (order) => confirmedWorkOrderIds.has(order.workOrderId),
  ).length ?? 0
  const hasSensorInspection = data?.workOrders.some(
    (order) => order.turbineId === "WT-02" && order.priority === "P3",
  ) ?? false
  const todayLostEnergy = priorityOrder.reduce(
    (total, turbineId) => total + lostEnergyByTurbine[turbineId],
    0,
  )

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div data-testid="fleet-thesis">
        <PageHeader
          title="全场总览"
          description="218 条原始报警已收敛为 4 个确认异常。先看 WT-03、WT-07、WT-09；传感器、通信、限功率与计划维护不当作设备故障。"
        />
      </div>

      {demoMode ? (
        <aside
          className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/10 p-4 sm:flex-row sm:items-center sm:justify-between"
          aria-label="演示路径"
          data-testid="demo-step"
          data-step="1"
        >
          <div>
            <strong className="text-sm font-semibold text-primary">1/3 全场收敛</strong>
            <p className="mb-0 mt-1 text-sm text-secondary-foreground">先从 218 条报警找到今天真正需要处理的 4 台机组。</p>
          </div>
          <Link to="/diagnosis/wt-03?demo=1" className={buttonVariants({ variant: "outline" })}>
            下一步：证据链
            <ArrowRight aria-hidden="true" />
          </Link>
        </aside>
      ) : null}

      {loading ? <FleetLoading /> : null}

      {!loading && error ? (
        <EmptyState
          tone="error"
          icon={CircleAlert}
          title="全场总览暂时不可用"
          description={`${error} 请检查静态数据文件是否完整，然后重试。`}
          action={(
            <Button variant="outline" onClick={() => setRetryIndex((index) => index + 1)}>
              <RotateCcw aria-hidden="true" />
              重新加载
            </Button>
          )}
        />
      ) : null}

      {!loading && !error && data ? (
        <>
          <KpiStrip
            availability={data.summary.availability}
            confirmedAnomalies={data.summary.confirmedAnomalies}
            estimatedLostEnergyMWh={todayLostEnergy}
            workOrderCount={confirmedWorkOrderCount}
            hasSensorInspection={hasSensorInspection}
          />

          <div className="grid min-w-0 items-start gap-6 xl:grid-cols-5">
            <div className="min-w-0 xl:col-span-3">
              <PriorityQueue
                events={data.events}
                workOrders={data.workOrders}
                activeStage={activeStage}
                onClearFilter={() => setActiveStage("events")}
                priorityOrder={priorityOrder}
                lostEnergyByTurbine={lostEnergyByTurbine}
                demoMode={demoMode}
              />
            </div>
            <div className="min-w-0 xl:col-span-2">
              <ConvergenceFunnel
                funnel={data.summary.convergenceFunnel}
                activeStage={activeStage}
                onStageChange={setActiveStage}
              />
            </div>
          </div>

          <FarmGrid turbines={data.summary.farmGrid} events={data.events} demoMode={demoMode} />
          <DataQualityBanner items={data.summary.dataQualityBanner} />

          <div className="grid min-w-0 items-start gap-6 xl:grid-cols-2">
            <AlarmTrend events={data.events} />
            <NotTodayList />
          </div>
        </>
      ) : null}
    </div>
  )
}
