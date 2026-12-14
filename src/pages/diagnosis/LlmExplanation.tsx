import { BookOpen, FileText, Link2 } from "lucide-react"
import { SectionCard } from "@/components/common"

const boundaryCaption = "故障假设由规则与证据给出，大模型只解释与起草"

type LlmExplanationProps = {
  explanation: string
  manualCitations: string[]
  workOrderId: string | null
}

export function LlmExplanation({
  explanation,
  manualCitations,
  workOrderId,
}: LlmExplanationProps) {
  return (
    <SectionCard
      title="解释草稿"
      description="预生成文本；页面运行时没有模型调用。"
      className="min-w-0"
      actions={(
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-warning/40 bg-warning/5 px-2 py-1 text-xs font-semibold text-warning">
          <FileText className="size-3.5" aria-hidden="true" />
          AI 草稿，需人工确认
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
