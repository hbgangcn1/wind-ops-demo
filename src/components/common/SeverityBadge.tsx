import { CircleAlert, CircleMinus, TriangleAlert } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "cn"
import { semanticBadgeStyles } from "./badge-styles"
import type { SemanticBadgeTone } from "./badge-styles"

export type Severity = "high" | "medium" | "low"

const severities: Record<Severity, { label: string; icon: LucideIcon; tone: SemanticBadgeTone }> = {
  high: { label: "高优先级", icon: TriangleAlert, tone: "danger" },
  medium: { label: "中优先级", icon: CircleAlert, tone: "warning" },
  low: { label: "低优先级", icon: CircleMinus, tone: "info" },
}

type SeverityBadgeProps = {
  severity: Severity
  label?: string
  className?: string
}

export function SeverityBadge({ severity, label, className }: SeverityBadgeProps) {
  const definition = severities[severity]
  const Icon = definition.icon

  return (
    <Badge
      variant="outline"
      className={cn(semanticBadgeStyles[definition.tone], className)}
      data-severity={severity}
    >
      <Icon aria-hidden="true" />
      {label ?? definition.label}
    </Badge>
  )
}
