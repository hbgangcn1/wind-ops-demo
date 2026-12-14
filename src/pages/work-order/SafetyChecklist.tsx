import { ShieldCheck, TriangleAlert } from "lucide-react"
import { SectionCard } from "@/components/common"
import type { WorkOrder } from "@/domain/types"

type SafetyChecklistProps = {
  draft: WorkOrder
}

export function SafetyChecklist({ draft }: SafetyChecklistProps) {
  return (
    <SectionCard
      title="安全注意"
      description="以下为草稿提示；现场规程与作业许可始终优先。"
      className="min-w-0"
      actions={<TriangleAlert className="size-5 text-warning" aria-hidden="true" />}
    >
      <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="safety-list">
        {draft.safetyNotes.map((note) => (
          <li key={note} className="flex items-start gap-3 rounded-lg border border-border bg-background p-3">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
            <span className="text-sm font-medium leading-6 text-secondary-foreground">{note}</span>
          </li>
        ))}
      </ul>
      <p className="mb-0 mt-4 text-xs leading-5 text-muted-foreground">
        开始作业前确认停机、隔离与复核要求；条件不满足时停止并上报。
      </p>
    </SectionCard>
  )
}
