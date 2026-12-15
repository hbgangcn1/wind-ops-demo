import { useEffect, useState } from "react"
import { ArrowLeft, ArrowRight, CircleAlert, RotateCcw } from "lucide-react"
import { Link, useLocation, useParams } from "react-router-dom"
import { toast } from "sonner"
import { EmptyState, SectionCard, Skeleton } from "@/components/common"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import { Toaster } from "@/components/ui/sonner"
import type { TurbineDiagnosisData } from "@/data/repository"
import { buildEvidenceStats } from "@/scenario/evidence"
import { useScenario } from "@/state/scenario"
import { DifferentialDiagnosis } from "./DifferentialDiagnosis"
import { EvidenceTimeline } from "./EvidenceTimeline"
import { LlmExplanation } from "./LlmExplanation"
import { RuleEvaluation } from "./RuleEvaluation"
import { SignalChart } from "./SignalChart"
import { SimilarCases } from "./SimilarCases"
import { TurbineHeader } from "./TurbineHeader"
import { WhatsWouldChangeMyMind } from "./WhatsWouldChangeMyMind"
import { isTurbineId, resolveDiagnosisSurface } from "./diagnosis-content"

function DiagnosisLoading({ turbineId }: { turbineId: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">正在加载 {turbineId} 诊断证据</span>
      <PageHeader
        title={`${turbineId} 单机诊断`}
        description="正在加载信号、事件、基线与工单索引。"
      />
      <Skeleton className="h-40 w-full" />
      <SectionCard title="信号对照">
        <div className="flex h-80 flex-col justify-end gap-3">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </SectionCard>
      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        <Skeleton className="h-80 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    </div>
  )
}

export function TurbineDiagnosisPage() {
  const params = useParams()
  const normalizedId = params.turbineId?.toUpperCase() ?? ""
  const turbineId = isTurbineId(normalizedId) ? normalizedId : null
  const { search } = useLocation()
  const demoMode = new URLSearchParams(search).get("demo") === "1"
  const { mode, loaders } = useScenario()
  const [data, setData] = useState<TurbineDiagnosisData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryIndex, setRetryIndex] = useState(0)
  const [falsePositive, setFalsePositive] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setFalsePositive(false)
    setData(null)
    setError(null)

    if (!turbineId) {
      setLoading(false)
      return () => {
        active = false
        controller.abort()
      }
    }

    setLoading(true)
    loaders.loadTurbineDiagnosis(turbineId, controller.signal)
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
  }, [loaders, retryIndex, turbineId])

  if (!turbineId) {
    return (
      <EmptyState
        tone="error"
        icon={CircleAlert}
        title="机组编号不可用"
        description="请输入 WT-01 至 WT-10，例如 /diagnosis/wt-03。"
        action={<Link to="/fleet" className={buttonVariants({ variant: "outline" })}>返回全场总览</Link>}
      />
    )
  }

  if (loading) {
    return <DiagnosisLoading turbineId={turbineId} />
  }

  if (error || !data) {
    const errorSurface = resolveDiagnosisSurface({ mode, turbineId, event: null })
    return (
      <div className="flex min-w-0 flex-col gap-6">
        <PageHeader title={`${turbineId} 单机诊断`} description={errorSurface.content.headline} />
        <SectionCard title="当前结论边界">
          <p className="m-0 max-w-[75ch] text-sm leading-7 text-secondary-foreground">{errorSurface.content.summary}</p>
        </SectionCard>
        <EmptyState
          tone="error"
          icon={CircleAlert}
          title="诊断数据暂时不可用"
          description={`${error ?? "静态数据为空。"} 请检查 events、SCADA、baselines 与 work-orders 文件后重试。`}
          action={(
            <Button variant="outline" onClick={() => setRetryIndex((index) => index + 1)}>
              <RotateCcw aria-hidden="true" />
              重新加载
            </Button>
          )}
        />
      </div>
    )
  }

  const turbineEvents = data.events.filter((event) => event.turbineId === turbineId)
  const primaryEvent = turbineEvents.find((event) => event.classification !== "dismissed_benign") ?? turbineEvents[0]

  if (!primaryEvent) {
    return (
      <EmptyState
        title="本机没有归并事件"
        description="没有事件时不生成故障推断；请返回全场总览核对数据。"
        action={<Link to="/fleet" className={buttonVariants({ variant: "outline" })}>返回全场总览</Link>}
      />
    )
  }

  const currentWorkOrderId = primaryEvent.work_order_id
    ?? data.workOrders.find((order) => order.turbineId === turbineId && order.priority === "P3")?.workOrderId
    ?? null
  // Preset keeps the shipped short alias (smoke: /work-order/wo-03);
  // generated orders link by their full lowercased id.
  const workOrderPath = currentWorkOrderId
    ? mode === "preset" && turbineId === "WT-03"
      ? "/work-order/wo-03"
      : `/work-order/${currentWorkOrderId.toLowerCase()}`
    : null

  const stats = buildEvidenceStats({
    event: primaryEvent,
    series: data.scada,
    baseline: data.baseline,
    alarms: data.alarms,
    calendar: data.calendar,
  })
  const surface = resolveDiagnosisSurface({ mode, turbineId, event: primaryEvent, stats })
  const content = surface.content

  function toggleFalsePositive() {
    const next = !falsePositive
    setFalsePositive(next)
    if (next) {
      toast.success(`${turbineId} 已在本地标记为误报`, {
        description: "规则结果保持不变；刷新页面后重置。",
      })
    } else {
      toast.info(`${turbineId} 的本地误报标记已撤销`)
    }
  }

  return (
    <div
      className="flex min-w-0 flex-col gap-6"
      data-testid="diagnosis-page"
      data-turbine-id={turbineId}
      data-false-positive={falsePositive}
    >
      <TurbineHeader
        turbineId={turbineId}
        event={primaryEvent}
        content={content}
        workOrderPath={workOrderPath}
        falsePositive={falsePositive}
        demoMode={demoMode}
        onToggleFalsePositive={toggleFalsePositive}
      />

      {demoMode ? (
        <aside
          className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/10 p-4 sm:flex-row sm:items-center sm:justify-between"
          aria-label="演示路径"
          data-testid="demo-step"
          data-step="2"
        >
          <div>
            <strong className="text-sm font-semibold text-primary">2/3 证据链</strong>
            <p className="mb-0 mt-1 text-sm text-secondary-foreground">检查信号、规则、替代解释和改判条件，再由人决定是否生成工单。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/?demo=1" className={buttonVariants({ variant: "outline" })}>
              <ArrowLeft aria-hidden="true" />
              上一步
            </Link>
            <Link to="/work-order/wo-03?demo=1" className={buttonVariants({ variant: "outline" })}>
              下一步：工单闭环
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </aside>
      ) : null}

      <SignalChart
        series={data.scada}
        event={primaryEvent}
        baseline={data.baseline}
        calendar={data.calendar.filter((entry) => entry.turbineId === turbineId)}
        onRetry={() => setRetryIndex((index) => index + 1)}
      />

      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-5">
        <div className="min-w-0 xl:col-span-3">
          <EvidenceTimeline
            series={data.scada}
            event={primaryEvent}
            alarms={data.alarms}
            baseline={data.baseline}
            calendar={data.calendar.filter((entry) => entry.turbineId === turbineId)}
          />
        </div>
        <div className="min-w-0 xl:col-span-2">
          <RuleEvaluation events={turbineEvents} primaryEvent={primaryEvent} />
        </div>
      </div>

      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-5">
        <div className="min-w-0 xl:col-span-3">
          <DifferentialDiagnosis
            candidates={content.candidates}
            emptyTitle={content.headline}
            emptyDescription={content.emptyDifferential ?? "当前没有更多候选；请先完成页面给出的下一步。"}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">
          <LlmExplanation
            explanation={content.explanation}
            manualCitations={content.manualCitations}
            workOrderId={currentWorkOrderId}
            label={surface.explanationLabel}
            boundaryCaption={surface.boundaryCaption}
          />
          <WhatsWouldChangeMyMind falsifiers={content.falsifiers} />
        </div>
      </div>

      <SimilarCases
        workOrders={data.workOrders}
        currentWorkOrderId={currentWorkOrderId}
        actionNote={content.actionNote}
        demoMode={demoMode}
        description={surface.similarCasesDescription}
      />

      <Toaster />
    </div>
  )
}
