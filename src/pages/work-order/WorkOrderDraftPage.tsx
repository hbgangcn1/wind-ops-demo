import { useEffect, useState } from "react"
import { ArrowLeft, CircleAlert, Info, RotateCcw } from "lucide-react"
import { Link, useLocation, useParams } from "react-router-dom"
import { toast } from "sonner"
import { EmptyState, SectionCard, Skeleton, StatusBadge } from "@/components/common"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import { Toaster } from "@/components/ui/sonner"
import { loadDemoScript, loadEvents, loadWorkOrders } from "@/data/repository"
import type { DemoScript } from "@/data/repository"
import type { EventRecord, WorkOrder } from "@/domain/types"
import { AcceptRejectBar } from "./AcceptRejectBar"
import { EvidenceSummary } from "./EvidenceSummary"
import { FeedbackDialog } from "./FeedbackDialog"
import { PartsAndTools } from "./PartsAndTools"
import { SafetyChecklist } from "./SafetyChecklist"
import { WorkOrderForm } from "./WorkOrderForm"
import type { EditableField, EditableWorkOrder, FeedbackValue, SaveState } from "./types"
import "./work-order.css"

function resolveWorkOrder(orders: WorkOrder[], routeId: string) {
  const normalizedRouteId = routeId.trim().toLowerCase()
  const directMatch = orders.find((order) => order.workOrderId.toLowerCase() === normalizedRouteId)
  if (directMatch) return directMatch

  const shortIdMatch = normalizedRouteId.match(/^(?:wo-)?(?:wt-)?(\d{1,2})$/)
  if (!shortIdMatch) return undefined

  const turbineId = `WT-${shortIdMatch[1].padStart(2, "0")}`
  const turbineOrders = orders.filter((order) => order.turbineId === turbineId)
  return turbineOrders.find((order) => order.priority !== "P3") ?? turbineOrders[0]
}

function LocalNotice() {
  return (
    <aside className="work-order-notice flex items-start gap-3 rounded-lg border border-info/40 bg-info/5 p-4" aria-label="本地演示说明">
      <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
      <div className="min-w-0">
        <strong className="text-sm font-semibold text-foreground">本地演示状态，刷新重置；不派发、不落库</strong>
        <p className="mb-0 mt-1 text-xs leading-5 text-muted-foreground">
          所有编辑、接受、驳回与反馈只保存在当前 React 页面状态中。
        </p>
      </div>
    </aside>
  )
}

function WorkOrderLoading({ routeId }: { routeId: string }) {
  return (
    <div className="work-order-page flex min-w-0 flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">正在加载 {routeId} 工单草稿</span>
      <PageHeader title="工单建议" description="正在加载静态工单与关联事件。" />
      <LocalNotice />
      <Skeleton className="h-24 w-full" />
      <SectionCard title="检查与执行单">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </SectionCard>
    </div>
  )
}

export function WorkOrderDraftPage() {
  const params = useParams()
  const routeId = params.workOrderId ?? ""
  const { search } = useLocation()
  const demoMode = new URLSearchParams(search).get("demo") === "1"
  const [events, setEvents] = useState<EventRecord[]>([])
  const [draft, setDraft] = useState<EditableWorkOrder | null>(null)
  const [demoStep, setDemoStep] = useState<DemoScript["steps"][number] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryIndex, setRetryIndex] = useState(0)
  const [saveState, setSaveState] = useState<SaveState>("clean")
  const [feedback, setFeedback] = useState<FeedbackValue | null>(null)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [rejectionReason, setRejectionReason] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(null)
    setDraft(null)
    setEvents([])
    setDemoStep(null)
    setSaveState("clean")
    setFeedback(null)
    setFeedbackOpen(false)
    setRejectionReason("")

    Promise.all([
      loadWorkOrders(controller.signal),
      loadEvents(controller.signal),
      demoMode ? loadDemoScript(controller.signal) : Promise.resolve(null),
    ])
      .then(([orders, loadedEvents, demoScript]) => {
        if (!active) return
        const nextDemoStep = demoScript?.steps.find((step) => step.step === 3) ?? null
        if (demoMode && !nextDemoStep) throw new Error("演示脚本缺少第 3 步。")
        const sourceDraft = resolveWorkOrder(orders, routeId)
        setEvents(loadedEvents)
        setDemoStep(nextDemoStep)
        setDraft(sourceDraft ? { ...sourceDraft, notes: "" } : null)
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
  }, [demoMode, retryIndex, routeId])

  function updateField<FieldName extends EditableField>(
    field: FieldName,
    value: EditableWorkOrder[FieldName],
  ) {
    setDraft((current) => current ? { ...current, [field]: value } : current)
    setSaveState("edited")
  }

  function handleAccept() {
    setDraft((current) => current ? { ...current, status: "accepted" } : current)
    toast.success("已接受工单建议", {
      description: "仅更新当前页面状态；刷新后恢复为 JSON 草稿。",
    })
  }

  function handleSave() {
    setSaveState("saved")
    toast.success("修改已保存在当前页面", {
      description: "没有后端请求；刷新后恢复为 JSON 草稿。",
    })
  }

  function handleReject(reason: string) {
    setDraft((current) => current ? { ...current, status: "rejected" } : current)
    setRejectionReason(reason)
    toast.info("已在本地驳回工单建议", {
      description: "原因已记录在当前页面，刷新后重置。",
    })
  }

  function handleFeedback(value: FeedbackValue) {
    setFeedback(value)
    toast.info(`已记录本地反馈：${value}`, {
      description: "反馈仅用于当前演示页面，刷新后重置。",
    })
  }

  if (loading) return <WorkOrderLoading routeId={routeId} />

  if (error) {
    return (
      <div className="work-order-page flex min-w-0 flex-col gap-6">
        <PageHeader title="工单建议" description="静态工单数据暂时不可用。" />
        <LocalNotice />
        <EmptyState
          tone="error"
          icon={CircleAlert}
          title="无法加载工单草稿"
          description={`${error} 请检查 work-orders、events 与 demo-script 文件后重试。`}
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

  if (!draft) {
    return (
      <div className="work-order-page flex min-w-0 flex-col gap-6">
        <PageHeader title="工单建议" description="当前地址没有对应的静态工单草稿。" />
        <LocalNotice />
        <EmptyState
          icon={CircleAlert}
          title="没有可用工单草稿"
          description={`无法将 ${routeId || "空地址"} 映射到工单。可使用 /work-order/wo-03，或直接打开完整工单编号。`}
          action={<Link to="/work-order/wo-03" className={buttonVariants({ variant: "outline" })}>打开 WT-03 草稿</Link>}
        />
      </div>
    )
  }

  const event = events.find((candidate) => candidate.work_order_id === draft.workOrderId)

  return (
    <div
      className="work-order-page flex min-w-0 flex-col gap-6"
      data-testid="work-order-page"
      data-work-order-id={draft.workOrderId}
      data-turbine-id={draft.turbineId}
      data-status={draft.status}
      data-priority={draft.priority}
      data-owner={draft.owner}
      data-save-state={saveState}
      data-feedback={feedback ?? ""}
    >
      <PageHeader
        title={`${draft.turbineId} 工单建议`}
        description="把已复核的证据链转化为现场行动清单，由人接受、修改或驳回。"
        actions={<StatusBadge status={draft.status} />}
      />
      <LocalNotice />

      {demoMode && demoStep ? (
        <aside
          className="work-order-demo flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/10 p-4 sm:flex-row sm:items-center sm:justify-between"
          aria-label="演示路径"
          data-testid="demo-step"
          data-step={demoStep.step}
          data-demo-route={demoStep.route}
        >
          <div>
            <strong className="text-sm font-semibold text-primary">3/3 {demoStep.title}</strong>
            <p className="mb-0 mt-1 text-sm text-secondary-foreground">{demoStep.description}</p>
          </div>
          <Link to="/diagnosis/wt-03?demo=1" className={buttonVariants({ variant: "outline" })}>
            <ArrowLeft aria-hidden="true" />
            上一步：证据链
          </Link>
        </aside>
      ) : null}

      <AcceptRejectBar
        status={draft.status}
        saveState={saveState}
        feedback={feedback}
        rejectionReason={rejectionReason}
        onAccept={handleAccept}
        onReject={handleReject}
        onOpenFeedback={() => setFeedbackOpen(true)}
      />

      <WorkOrderForm draft={draft} onFieldChange={updateField} onSave={handleSave} />

      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <EvidenceSummary draft={draft} event={event} demoMode={demoMode} />
        <div className="flex min-w-0 flex-col gap-6">
          <PartsAndTools draft={draft} />
          <SafetyChecklist draft={draft} />
        </div>
      </div>

      <FeedbackDialog
        open={feedbackOpen}
        value={feedback}
        onOpenChange={setFeedbackOpen}
        onSubmit={handleFeedback}
      />
      <Toaster />
    </div>
  )
}
