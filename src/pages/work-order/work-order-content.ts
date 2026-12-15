/**
 * work-order-content.ts — pure helpers for the work-order pages (Todo 10).
 *
 * `resolveWorkOrder` maps a route segment to a work order of the ACTIVE
 * scenario (full ids case-insensitively, plus the legacy `03` / `wo-03` /
 * `wt-03` short aliases), and `workOrderEmptyState` builds the fallback
 * surface when nothing resolves: a link to the active scenario's first work
 * order, or to the scenario lab when the scenario has none — never a
 * hardcoded preset id like wo-03. Both are pure so tests cover them without
 * a DOM; WorkOrderDraftPage only wires them to `useScenario()` loaders.
 */
import type { WorkOrder } from '@/domain/types';

/** Short alias like `03`, `wo-03` or `wt-03` → the turbine's main order. */
const SHORT_ID_PATTERN = /^(?:wo-)?(?:wt-)?(\d{1,2})$/;

export function resolveWorkOrder(orders: WorkOrder[], routeId: string): WorkOrder | undefined {
  const normalizedRouteId = routeId.trim().toLowerCase()
  const directMatch = orders.find((order) => order.workOrderId.toLowerCase() === normalizedRouteId)
  if (directMatch) return directMatch

  const shortIdMatch = normalizedRouteId.match(SHORT_ID_PATTERN)
  if (!shortIdMatch) return undefined

  const turbineId = `WT-${shortIdMatch[1].padStart(2, "0")}`
  const turbineOrders = orders.filter((order) => order.turbineId === turbineId)
  return turbineOrders.find((order) => order.priority !== "P3") ?? turbineOrders[0]
}

export type WorkOrderFallback = {
  /** Route of the fallback action: the first order, or the scenario lab. */
  path: string
  /** Action link text. */
  label: string
  /** Empty-state description naming the fallback route. */
  description: string
}

/**
 * Fallback for an unresolvable work-order route. With at least one order in
 * the active scenario the first order (full lowercased id) is offered; a
 * scenario with no orders at all falls back to the scenario lab so the
 * visitor can generate one, instead of a dead wo-03 link.
 */
export function workOrderEmptyState(orders: WorkOrder[], routeId: string): WorkOrderFallback {
  const first = orders[0]
  if (first) {
    const path = `/work-order/${first.workOrderId.toLowerCase()}`
    return {
      path,
      label: `打开 ${first.turbineId} 草稿`,
      description: `无法将 ${routeId || "空地址"} 映射到工单。可使用 ${path}，或直接打开完整工单编号。`,
    }
  }
  return {
    path: "/scenario-lab",
    label: "打开场景实验",
    description: "当前场景没有确认异常，也没有 P3 传感器检查；可打开场景实验调整注入后重新生成。",
  }
}
