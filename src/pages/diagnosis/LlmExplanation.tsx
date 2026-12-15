import { BookOpen, FileText, Link2 } from "lucide-react"
import { SectionCard } from "@/components/common"
import {
  PRESET_BOUNDARY_CAPTION,
  PRESET_EXPLANATION_LABEL,
} from "./diagnosis-content"

type LlmExplanationProps = {
  explanation: string
  manualCitations: string[]
  workOrderId: string | null
  /** Honesty chip: preset keeps AI 草稿； generated passes 规则模板生成，需人工确认. */
  label?: string
  /** Boundary caption under the explanation body. */
  boundaryCaption?: string
}

export function LlmExplanation({
  explanation,
  manualCitations,
  workOrderId,
  label = PRESET_EXPLANATION_LABEL,
  boundaryCaption = PRESET_BOUNDARY_CAPTION,
}: LlmExplanationProps) {
  return (
    <SectionCard
      title="解释草稿"
      description="预生成文本；页面运行时没有模型调用。"
      className="min-w-0"
      actions={(
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-warning/40 bg-warning/5 px-2 py-1 text-xs font-semibold text-warning">
          <FileText className="size-3.5" aria-hidden="true" />
          {label}
        </span>
      )}
    >
      <p className="m-0 max-w-[75ch] text-sm leading-7 text-secondary-foreground">{explanation}</p>
      <p className="mb-0 mt-4 border-t border-border pt-3 text-xs font-medium leading-5 text-muted-foreground" data-testid="llm-boundary">
        {boundaryCaption}
      </p>
      <div className="mt-4">
        <h3 className="m-0 text-xs font-semibold text-foreground">引用依据</h3>
        <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0" aria-label="解释引用">
          {manualCitations.map((citation) => (
            <li key={citation}>
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-xs text-secondary-foreground">
                <BookOpen className="size-3.5 shrink-0 text-info" aria-hidden="true" />
                {citation}
              </span>
            </li>
          ))}
          {workOrderId ? (
            <li>
              <a
                href="#similar-cases"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-xs text-primary underline-offset-4 hover:underline"
              >
                <Link2 className="size-3.5 shrink-0" aria-hidden="true" />
                {workOrderId}
              </a>
            </li>
          ) : null}
        </ul>
      </div>
    </SectionCard>
  )
}
