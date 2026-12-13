import type { EventRecord, WorkOrder } from "@/domain/types"
import {
  validateEvents,
  validateFleetSummary,
  validateWorkOrders,
} from "./schema"

export type FleetSummary = ReturnType<typeof validateFleetSummary>

export type FleetOverviewData = {
  summary: FleetSummary
  events: EventRecord[]
  workOrders: WorkOrder[]
}

const dataBaseUrl = `${import.meta.env.BASE_URL.replace(/\/?$/, "/")}data/`

async function loadJson<T>(
  fileName: string,
  validate: (data: unknown) => T,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${dataBaseUrl}${fileName}`, {
    headers: { Accept: "application/json" },
    signal,
  })

  if (!response.ok) {
    throw new Error(`无法加载 ${fileName}（HTTP ${response.status}）。`)
  }

  const data: unknown = await response.json()
  return validate(data)
}

export function loadFleetSummary(signal?: AbortSignal) {
  return loadJson("fleet-summary.json", validateFleetSummary, signal)
}

export function loadEvents(signal?: AbortSignal) {
  return loadJson("events.json", validateEvents, signal)
}

export function loadWorkOrders(signal?: AbortSignal) {
  return loadJson("work-orders.json", validateWorkOrders, signal)
}

export async function loadFleetOverview(signal?: AbortSignal): Promise<FleetOverviewData> {
  const [summary, events, workOrders] = await Promise.all([
    loadFleetSummary(signal),
    loadEvents(signal),
    loadWorkOrders(signal),
  ])

  return { summary, events, workOrders }
}
