import { Clock3, PackageCheck, Wrench } from "lucide-react"
import { SectionCard } from "@/components/common"
import type { WorkOrder } from "@/domain/types"

type PartsAndToolsProps = {
  draft: WorkOrder
}

export function PartsAndTools({ draft }: PartsAndToolsProps) {
  return (
    <SectionCard
      title="工具与备件"
      description="出发前按现场条件复核；清单不构成采购或领用记录。"
      className="min-w-0"
    >
      <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Clock3 className="size-4 shrink-0 text-info" aria-hidden="true" />
          预计停机
        </div>
        <strong className="text-base font-semibold text-foreground" data-testid="estimated-downtime">
          {draft.estimatedDowntime}
        </strong>
      </div>
      <section className="mt-4" aria-labelledby="tools-title">
        <h3 id="tools-title" className="m-0 flex items-center gap-2 text-sm font-semibold text-foreground">
          <Wrench className="size-4 text-primary" aria-hidden="true" />
          工具
        </h3>
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0" data-testid="tools-list">
          {draft.tools.map((tool) => (
            <li key={tool} className="flex items-center gap-2 text-sm leading-6 text-secondary-foreground">
              <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true" />
              {tool}
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-5 border-t border-border pt-4" aria-labelledby="parts-title">
        <h3 id="parts-title" className="m-0 flex items-center gap-2 text-sm font-semibold text-foreground">
          <PackageCheck className="size-4 text-primary" aria-hidden="true" />
          备件
        </h3>
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0" data-testid="parts-list">
          {draft.spareParts.map((part) => (
            <li key={part} className="flex items-center gap-2 text-sm leading-6 text-secondary-foreground">
              <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true" />
              {part}
            </li>
          ))}
        </ul>
      </section>
    </SectionCard>
  )
}
