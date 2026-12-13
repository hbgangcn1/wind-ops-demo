import { CircleCheck, CloudOff, Database, PlugZap, Snowflake, Wrench } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "cn"
import { semanticBadgeStyles } from "./badge-styles"
import type { SemanticBadgeTone } from "./badge-styles"

export type DataQualityStatus =
  | "valid"
  | "frozen_sensor"
  | "communication_gap"
  | "missing_data"
  | "curtailment"
  | "maintenance"

const qualityStates: Record<DataQualityStatus, { label: string; icon: LucideIcon; tone: SemanticBadgeTone }> = {
  valid: { label: "数据完整", icon: CircleCheck, tone: "success" },
  frozen_sensor: { label: "传感器冻结", icon: Snowflake, tone: "info" },
  communication_gap: { label: "通信中断", icon: CloudOff, tone: "warning" },
  missing_data: { label: "数据缺失", icon: Database, tone: "warning" },
  curtailment: { label: "电网限功率", icon: PlugZap, tone: "warning" },
  maintenance: { label: "计划维护", icon: Wrench, tone: "info" },
}

type DataQualityBadgeProps = {
  status: DataQualityStatus
  label?: string
  className?: string
}

export function DataQualityBadge({ status, label, className }: DataQualityBadgeProps) {
  const definition = qualityStates[status]
  const Icon = definition.icon

  return (
    <Badge
      variant="outline"
      className={cn(semanticBadgeStyles[definition.tone], className)}
      data-quality={status}
    >
      <Icon aria-hidden="true" />
      {label ?? definition.label}
    </Badge>
  )
}
