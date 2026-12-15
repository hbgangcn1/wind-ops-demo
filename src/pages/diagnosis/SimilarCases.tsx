import { ArrowUpRight, Wrench } from "lucide-react"
import { Link } from "react-router-dom"
import { EmptyState, SectionCard } from "@/components/common"
import type { WorkOrder } from "@/domain/types"

type SimilarCasesProps = {
  workOrders: WorkOrder[]
  currentWorkOrderId: string | null
  actionNote?: string
  demoMode: boolean
  /** Section description: preset cites work-orders.json； generated cites the active scenario. */
  description: string
}

export function SimilarCases({
  workOrders,
  currentWorkOrderId,
  actionNote,
  demoMode,
  description,
}: SimilarCasesProps) {
  const current = workOrders.find((order) => order.workOrderId === currentWorkOrderId)
  const cases = current
    ? [
        current,
        ...workOrders
          .filter((order) => order.workOrderId !== current.workOrderId && order.priority === current.priority)
          .slice(0, 2),
      ]
    : []

  return (
    <SectionCard
      title="相似案例"
      description={description}
      className="min-w-0"
    >
      <div id="similar-cases" className="scroll-mt-24">
        {cases.length === 0 ? (
          <EmptyState
            compact
            icon={Wrench}
            title="没有可引用的本机工单"
            description="当前分流不生成设备故障工单；请先完成页面给出的数据、调度或维护动作。"
          />
        ) : (
          <div className="grid min-w-0 gap-x-6 md:grid-cols-2 xl:grid-cols-3">
            {cases.map((order) => (
              <article
                key={order.workOrderId}
                className="min-w-0 border-t border-border py-4 first:border-t-0 md:first:border-t xl:first:border-t-0"
                data-testid="similar-case"
                data-work-order-id={order.workOrderId}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm font-semibold">{order.workOrderId}</strong>
                  <span className="rounded-md border border-border bg-secondary px-2 py-1 text-xs text-secondary-foreground">
                    {order.workOrderId === currentWorkOrderId ? `本机 · ${order.priority}` : `同优先级 · ${order.priority}`}
                  </span>
                </div>
                <h3 className="mb-0 mt-3 text-base font-semibold">{order.turbineId} · {order.component}</h3>
                <p className="mb-0 mt-1 text-sm text-muted-foreground">{order.symptom}</p>
                <p className="mb-0 mt-3 text-xs leading-5 text-secondary-foreground">{order.evidenceSummary}</p>
                {order.workOrderId === currentWorkOrderId && actionNote ? (
                  <p className="mb-0 mt-3 text-xs font-medium leading-5 text-foreground">{actionNote}</p>
                ) : null}
                <Link
                  to={`/diagnosis/${order.turbineId.toLowerCase()}${demoMode ? "?demo=1" : ""}`}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  查看 {order.turbineId} 证据
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </SectionCard>
  )
}
