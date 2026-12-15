import { useEffect, useState } from "react"
import { CircleAlert, ClipboardCheck, RotateCcw } from "lucide-react"
import { EmptyState, SectionCard, Skeleton } from "@/components/common"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import type { DataCardData } from "@/data/repository"
import type { EventRecord, WorkOrder } from "@/domain/types"
import { useScenario } from "@/state/scenario"
import { DataCard } from "./DataCard"
import { FaultInjectionTable } from "./FaultInjectionTable"
import { Limitations } from "./Limitations"
import { RealPilotChecklist } from "./RealPilotChecklist"
import { RuleCatalog } from "./RuleCatalog"
import { PRESET_DISPOSITIONS, dataCardProvenanceNote } from "./model-card-content"

const sectionLinks = [
  { href: "#data-origin", label: "数据来源" },
  { href: "#baseline-policy", label: "基线与报警" },
  { href: "#convergence", label: "收敛结果" },
  { href: "#injections", label: "注入场景" },
  { href: "#rules", label: "规则目录" },
  { href: "#limitations", label: "局限" },
]

const loadingSections = [
  "合成数据与覆盖范围",
  "基线与原始报警策略",
  "报警收敛与事件分类",
  "健康分与工单策略",
  "故障注入与非故障场景",
  "规则目录与不可检测边界",
  "局限与声明",
  "真实试点清单",
] as const

function DataModelCardLoading() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">正在加载数据与模型卡</span>
      {loadingSections.map((title) => (
        <SectionCard key={title} title={title}>
          <Skeleton className="h-32 w-full" />
        </SectionCard>
      ))}
    </div>
  )
}

export function DataModelCardPage() {
  const { mode, loaders } = useScenario()
  const [data, setData] = useState<DataCardData | null>(null)
  const [events, setEvents] = useState<EventRecord[]>([])
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryIndex, setRetryIndex] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(null)
    setData(null)
    setEvents([])
    setWorkOrders([])

    Promise.all([
      loaders.loadDataCard(controller.signal),
      loaders.loadEvents(controller.signal),
      loaders.loadWorkOrders(controller.signal),
    ])
      .then(([loadedCard, loadedEvents, loadedOrders]) => {
        if (!active) return
        setData(loadedCard)
        setEvents(loadedEvents)
        setWorkOrders(loadedOrders)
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

  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="data-model-page">
      <PageHeader
        title="数据与模型卡"
        description="公开合成数据、注入场景、确定性规则和不可检测边界，说明这份 demo 能证明什么、不能证明什么。"
        actions={(
          <a href="#real-pilot" className={buttonVariants({ variant: "default" })}>
            <ClipboardCheck aria-hidden="true" />
            查看真实试点清单
          </a>
        )}
      />

      {!loading && !error && data ? (
        <nav className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-4 py-3 text-sm" aria-label="本页章节">
          {sectionLinks.map((link) => (
            <a key={link.href} href={link.href} className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              {link.label}
            </a>
          ))}
        </nav>
      ) : null}

      {loading ? <DataModelCardLoading /> : null}

      {!loading && error ? (
        <EmptyState
          tone="error"
          icon={CircleAlert}
          title="数据卡暂时不可用"
          description={`${error} 请检查 data-card.json 后重试。`}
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
          <DataCard
            data={data}
            events={events}
            workOrders={workOrders}
            provenanceNote={dataCardProvenanceNote(mode)}
          />
          <FaultInjectionTable
            injections={data.injections}
            events={events}
            fallbackDispositions={mode === "preset" ? PRESET_DISPOSITIONS : undefined}
          />
          <RuleCatalog />
          <Limitations limitations={data.limitations} noAccuracyClaims={data.noAccuracyClaims} />
          <RealPilotChecklist />
        </>
      ) : null}
    </div>
  )
}
