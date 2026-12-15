import { useEffect, useMemo, useState } from "react"
import { ArrowRight, CircleAlert, RotateCcw } from "lucide-react"
import { Link, useLocation } from "react-router-dom"
import { EmptyState, SectionCard, Skeleton } from "@/components/common"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import { useScenario } from "@/state/scenario"
import { buildOverviewViewModel } from "@/scenario/overview-view"
import type { OverviewViewModel } from "@/scenario/overview-view"
import type { FleetOverviewData } from "@/data/repository"
import { AlarmTrend } from "./AlarmTrend"
import { ConvergenceFunnel } from "./ConvergenceFunnel"
import type { FunnelStage } from "./ConvergenceFunnel"
import { DataQualityBanner } from "./DataQualityBanner"
import { FarmGrid } from "./FarmGrid"
import { KpiStrip } from "./KpiStrip"
import { NotTodayList } from "./NotTodayList"
import { PriorityQueue } from "./PriorityQueue"

function FleetLoading() {
  return (
    <>
      <KpiStrip kpis={null} loading />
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
  const { mode, loaders } = useScenario()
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

    loaders.loadFleetOverview(controller.signal)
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
  }, [loaders, retryIndex])

  // One narrative bundle per scenario: every mode-dependent string on this
  // page comes from the view model, never from a component branch.
  const overview = useMemo<OverviewViewModel | null>(
    () => (data === null ? null : buildOverviewViewModel({ mode, data })),
    [data, mode],
  )

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div data-testid="fleet-thesis">
        <PageHeader
          title="全场总览"
          description={overview?.header.description ?? "正在加载全场收敛结果。"}
        />
      </div>

      {demoMode && overview?.demoStep ? (
        <aside
          className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/10 p-4 sm:flex-row sm:items-center sm:justify-between"
          aria-label="演示路径"
          data-testid="demo-step"
          data-step="1"
        >
          <div>
            <strong className="text-sm font-semibold text-primary">{overview.demoStep.title}</strong>
            <p className="mb-0 mt-1 text-sm text-secondary-foreground">{overview.demoStep.description}</p>
          </div>
          <Link to={overview.demoStep.to} className={buttonVariants({ variant: "outline" })}>
            {overview.demoStep.cta}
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

      {!loading && !error && data && overview ? (
        <>
          <KpiStrip kpis={overview.kpis} />

          <div className="grid min-w-0 items-start gap-6 xl:grid-cols-5">
            <div className="min-w-0 xl:col-span-3">
              <PriorityQueue
                queue={overview.queue}
                events={data.events}
                workOrders={data.workOrders}
                activeStage={activeStage}
                onClearFilter={() => setActiveStage("events")}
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
          <DataQualityBanner banner={overview.dataQualityBanner} />

          <div className="grid min-w-0 items-start gap-6 xl:grid-cols-2">
            <AlarmTrend events={data.events} trend={overview.alarmTrend} />
            <NotTodayList list={overview.notTodayList} />
          </div>
        </>
      ) : null}
    </div>
  )
}
