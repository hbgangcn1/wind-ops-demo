import { CircleMinus, CirclePlus } from "lucide-react"
import { EmptyState, SectionCard } from "@/components/common"
import type { Alternative } from "@/domain/types"
import { cn } from "cn"

const strengthStyles: Record<Alternative["strength"], string> = {
  高: "border-destructive/40 bg-destructive/5 text-destructive",
  中: "border-warning/40 bg-warning/5 text-warning",
  低: "border-border bg-secondary text-muted-foreground",
}

type DifferentialDiagnosisProps = {
  candidates: Alternative[]
  emptyTitle: string
  emptyDescription: string
}

export function DifferentialDiagnosis({
  candidates,
  emptyTitle,
  emptyDescription,
}: DifferentialDiagnosisProps) {
  return (
    <SectionCard
      title="鉴别诊断"
      description="证据强度使用高/中/低；支持与反驳同时呈现，候选不是自动处置结论。"
      className="min-w-0"
    >
      {candidates.length === 0 ? (
        <EmptyState compact title={emptyTitle} description={emptyDescription} />
      ) : (
        <div data-testid="differential-diagnosis">
          {candidates.map((candidate) => (
            <article
              key={candidate.candidate}
              className="border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0"
              data-testid="diagnosis-candidate"
              data-strength={candidate.strength}
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <h3 className="m-0 min-w-0 text-base font-semibold text-foreground">{candidate.candidate}</h3>
                <span className={cn("shrink-0 rounded-md border px-2 py-1 text-xs font-semibold", strengthStyles[candidate.strength])}>
                  证据 {candidate.strength}
                </span>
              </div>
              <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
                <div className="min-w-0">
                  <h4 className="m-0 text-xs font-semibold text-foreground">支持证据</h4>
                  <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                    {candidate.supporting.map((evidence) => (
                      <li key={evidence} className="flex items-start gap-2 text-sm leading-6 text-secondary-foreground">
                        <CirclePlus className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                        {evidence}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="min-w-0">
                  <h4 className="m-0 text-xs font-semibold text-foreground">反驳与缺口</h4>
                  <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                    {candidate.contradicting.map((evidence) => (
                      <li key={evidence} className="flex items-start gap-2 text-sm leading-6 text-secondary-foreground">
                        <CircleMinus className="mt-1 size-4 shrink-0 text-warning" aria-hidden="true" />
                        {evidence}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </SectionCard>
  )
}
