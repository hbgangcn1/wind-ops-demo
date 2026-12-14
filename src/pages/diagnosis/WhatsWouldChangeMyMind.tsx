import { CircleHelp } from "lucide-react"
import { SectionCard } from "@/components/common"

type WhatsWouldChangeMyMindProps = {
  falsifiers: string[]
}

export function WhatsWouldChangeMyMind({ falsifiers }: WhatsWouldChangeMyMindProps) {
  return (
    <SectionCard
      title="什么情况下我会改判"
      description="以下观察会推翻当前分流或候选假设；满足后必须回到原始证据重新评估。"
      className="min-w-0"
    >
      <ul className="m-0 list-none p-0" data-testid="falsifier-list">
        {falsifiers.map((falsifier) => (
          <li
            key={falsifier}
            className="flex items-start gap-3 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0"
            data-testid="falsifier"
          >
            <CircleHelp className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
            <span className="text-sm leading-6 text-secondary-foreground">{falsifier}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  )
}
