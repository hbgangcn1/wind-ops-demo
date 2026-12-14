import type { WorkOrder } from "@/domain/types"

export type EditableWorkOrder = WorkOrder & {
  notes: string
}

export type EditableField = "priority" | "owner" | "dueTime" | "notes"

export type SaveState = "clean" | "edited" | "saved"

export type FeedbackValue = "对" | "部分对" | "不对"
