import type { LucideIcon } from "lucide-react"
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  Database,
  FilePenLine,
  PlugZap,
  TriangleAlert,
  Wrench,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "cn"
import { semanticBadgeStyles } from "./badge-styles"
import type { SemanticBadgeTone } from "./badge-styles"

export type OperationalStatus =
  | "normal"
  | "confirmed_anomaly"
  | "data_quality"
  | "external_constraint"
  | "maintenance"
  | "dismissed_benign"
  | "draft"
  | "accepted"
  | "rejected"
  | "completed"
  | "unknown"

type StatusDefinition = {
  label: string
  icon: LucideIcon
  tone: SemanticBadgeTone
}

const statuses: Record<OperationalStatus, StatusDefinition> = {
  normal: { label: "正常", icon: CircleCheck, tone: "success" },
  confirmed_anomaly: { label: "确认异常", icon: TriangleAlert, tone: "danger" },
  data_quality: { label: "数据质量", icon: Database, tone: "info" },
  external_constraint: { label: "外部约束", icon: PlugZap, tone: "warning" },
  maintenance: { label: "计划维护", icon: Wrench, tone: "info" },
  dismissed_benign: { label: "已排除", icon: CircleMinus, tone: "neutral" },
  draft: { label: "草稿", icon: FilePenLine, tone: "neutral" },
  accepted: { label: "已接受", icon: CircleCheck, tone: "success" },
  rejected: { label: "已驳回", icon: CircleX, tone: "danger" },
  completed: { label: "已完成", icon: CircleCheck, tone: "success" },
  unknown: { label: "状态未知", icon: CircleDashed, tone: "neutral" },
}

type StatusBadgeProps = {
  status: OperationalStatus
  label?: string
  className?: string
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const definition = statuses[status]
  const Icon = definition.icon

  return (
    <Badge
      variant="outline"
      className={cn(semanticBadgeStyles[definition.tone], className)}
      data-status={status}
    >
      <Icon aria-hidden="true" />
      {label ?? definition.label}
    </Badge>
  )
}
