import type { FormEvent, ReactNode } from "react"
import { FileText } from "lucide-react"
import { Link } from "react-router-dom"
import { SectionCard, StatusBadge } from "@/components/common"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { WorkOrder } from "@/domain/types"
import type { EditableField, EditableWorkOrder } from "./types"

function toDateTimeLocal(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 16)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-2 text-sm font-medium text-foreground">
      <span>{label}</span>
      {children}
    </label>
  )
}

type WorkOrderFormProps = {
  draft: EditableWorkOrder
  onFieldChange: <FieldName extends EditableField>(
    field: FieldName,
    value: EditableWorkOrder[FieldName],
  ) => void
  onSave: () => void
}

export function WorkOrderForm({ draft, onFieldChange, onSave }: WorkOrderFormProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave()
  }

  return (
    <SectionCard
      title="检查与执行单"
      description="先核对证据与检查顺序，再调整当前草稿中的执行信息。"
      className="min-w-0"
      actions={(
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-warning/40 bg-warning/5 px-2 py-1 text-xs font-semibold text-warning">
          <FileText className="size-3.5" aria-hidden="true" />
          {draft.aiDraftLabel}
        </span>
      )}
    >
      <form id="work-order-form" onSubmit={handleSubmit} className="min-w-0">
        <dl className="m-0 grid grid-cols-1 gap-4 border-b border-border pb-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted-foreground">工单编号</dt>
            <dd className="m-0 mt-1 break-words font-mono text-sm font-semibold text-foreground" data-testid="work-order-id">
              {draft.workOrderId}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted-foreground">本地状态</dt>
            <dd className="m-0 mt-1"><StatusBadge status={draft.status} /></dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted-foreground">机组</dt>
            <dd className="m-0 mt-1 text-sm font-semibold">
              <Link
                to={`/diagnosis/${draft.turbineId.toLowerCase()}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                {draft.turbineId}
              </Link>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted-foreground">部件</dt>
            <dd className="m-0 mt-1 text-sm font-semibold text-foreground">{draft.component}</dd>
          </div>
          <div className="min-w-0 sm:col-span-2 lg:col-span-4">
            <dt className="text-xs font-medium text-muted-foreground">异常现象</dt>
            <dd className="m-0 mt-1 max-w-[75ch] text-sm leading-6 text-secondary-foreground" data-testid="work-order-symptom">
              {draft.symptom}
            </dd>
          </div>
        </dl>

        <div className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
          <Field label="优先级">
            <select
              value={draft.priority}
              onChange={(event) => onFieldChange("priority", event.target.value as WorkOrder["priority"])}
              className="h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
              aria-label="优先级"
              data-testid="priority-input"
            >
              <option value="P1">P1 · 优先处理</option>
              <option value="P2">P2 · 计划处理</option>
              <option value="P3">P3 · 择机检查</option>
            </select>
          </Field>
          <Field label="负责人">
            <Input
              value={draft.owner}
              onChange={(event) => onFieldChange("owner", event.target.value)}
              autoComplete="off"
              aria-label="负责人"
              data-testid="owner-input"
            />
          </Field>
          <Field label="要求完成时间">
            <Input
              type="datetime-local"
              value={toDateTimeLocal(draft.dueTime)}
              onChange={(event) => onFieldChange("dueTime", event.target.value)}
              aria-label="要求完成时间"
              data-testid="due-time-input"
            />
          </Field>
          <div className="flex items-end pb-1 text-xs leading-5 text-muted-foreground">
            负责人和时间仅用于当前草稿复核，不会通知或分配人员。
          </div>
          <div className="sm:col-span-2">
            <Field label="备注">
              <Textarea
                value={draft.notes}
                onChange={(event) => onFieldChange("notes", event.target.value)}
                rows={4}
                placeholder="补充复核说明或现场注意事项（仅当前页面）"
                aria-label="备注"
                data-testid="notes-input"
              />
            </Field>
          </div>
        </div>

        <section className="mt-6 border-t border-border pt-5" aria-labelledby="inspection-steps-title">
          <h3 id="inspection-steps-title" className="m-0 text-base font-semibold text-foreground">
            现场检查步骤
          </h3>
          <p className="mb-0 mt-1 text-sm text-muted-foreground">逐项记录实际结果；任何一步与预期不符时，返回诊断页复核。</p>
          <ol className="m-0 mt-4 flex list-none flex-col gap-3 p-0" data-testid="inspection-steps">
            {draft.inspectionSteps.map((step) => (
              <li key={step.step} className="grid min-w-0 gap-3 rounded-lg border border-border bg-background p-4 md:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)]">
                <span className="text-xs font-semibold text-primary">第 {step.step} 步</span>
                <div className="min-w-0">
                  <h4 className="m-0 text-xs font-medium text-muted-foreground">检查动作</h4>
                  <p className="mb-0 mt-1 text-sm font-semibold leading-6 text-foreground">{step.action}</p>
                </div>
                <div className="min-w-0">
                  <h4 className="m-0 text-xs font-medium text-muted-foreground">预期结果</h4>
                  <p className="mb-0 mt-1 text-sm leading-6 text-secondary-foreground">{step.expectedResult}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </form>
    </SectionCard>
  )
}
