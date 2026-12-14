import type { EventRecord, RawAlarm, WorkOrder } from "@/domain/types"
import {
  validateAlarms,
  validateBaselines,
  validateCalendar,
  validateDataCard,
  validateDemoScript,
  validateEvents,
  validateFleetSummary,
  validateScadaSeries,
  validateWorkOrders,
} from "./schema"
import type { BaselineSetZ, CalendarEntryZ, TurbineSeriesZ } from "./schema"

export type FleetSummary = ReturnType<typeof validateFleetSummary>
export type DataCardData = ReturnType<typeof validateDataCard>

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

export function loadDataCard(signal?: AbortSignal) {
  return loadJson("data-card.json", validateDataCard, signal)
}

export type DemoScript = ReturnType<typeof validateDemoScript>

export function loadDemoScript(signal?: AbortSignal) {
  return loadJson("demo-script.json", validateDemoScript, signal)
}

export async function loadFleetOverview(signal?: AbortSignal): Promise<FleetOverviewData> {
  const [summary, events, workOrders] = await Promise.all([
    loadFleetSummary(signal),
    loadEvents(signal),
    loadWorkOrders(signal),
  ])

  return { summary, events, workOrders }
}

export type TurbineDiagnosisData = {
  events: EventRecord[]
  alarms: RawAlarm[]
  scada: TurbineSeriesZ
  baseline: BaselineSetZ
  workOrders: WorkOrder[]
  calendar: CalendarEntryZ[]
}

export function loadAlarms(signal?: AbortSignal) {
  return loadJson("alarms.json", validateAlarms, signal)
}

export async function loadTurbineDiagnosis(
  turbineId: string,
  signal?: AbortSignal,
): Promise<TurbineDiagnosisData> {
  const [events, alarms, scada, baselines, workOrders, calendar] = await Promise.all([
    loadEvents(signal),
    loadAlarms(signal),
    loadJson(`scada/${turbineId}.json`, validateScadaSeries, signal),
    loadJson("baselines.json", validateBaselines, signal),
    loadWorkOrders(signal),
    loadJson("calendar.json", validateCalendar, signal),
  ])
  const baseline = baselines.find((candidate) => candidate.turbineId === turbineId)

  if (!baseline) {
    throw new Error(`${turbineId} 缺少基线数据，无法形成对照。`)
  }

  return { events, alarms, scada, baseline, workOrders, calendar }
}
