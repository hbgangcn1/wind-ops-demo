/**
 * model-card-content.ts — pure copy/disposition helpers for the data-model
 * pages (Todo 10).
 *
 * Every helper is count-driven off the ACTIVE scenario's events/work orders
 * so the same code serves preset and generated without copy forks: evaluated
 * on the shipped preset artifacts, each string reproduces the shipped page
 * copy exactly; evaluated on a generated bundle it reflects that scenario's
 * own counts (and degrades honestly to empty states at zero events).
 *
 * `PRESET_DISPOSITIONS` is the legacy turbine-keyed fallback map, kept
 * unchanged: it fires only when an injection row finds no overlapping event
 * (never the case for the shipped 8 rows, whose events cover every window).
 */
import type { OperationalStatus } from '@/components/common';
import type { DataCard, EventRecord, WorkOrder } from '@/domain/types';
import type { ScenarioMode } from '@/scenario/generate';

export type DataCardInjection = DataCard['injections'][number];

export type InjectionDisposition = {
  status: OperationalStatus;
  label: string;
};

/** Legacy preset fallback map (unchanged), keyed by turbineId. */
export const PRESET_DISPOSITIONS: Record<string, InjectionDisposition> = {
  'WT-03': { status: 'confirmed_anomaly', label: '合成故障注入' },
  'WT-07': { status: 'confirmed_anomaly', label: '合成故障注入' },
  'WT-09': { status: 'confirmed_anomaly', label: '合成故障注入' },
  'WT-05': { status: 'confirmed_anomaly', label: '合成故障注入' },
  'WT-02': { status: 'data_quality', label: '非故障 · 数据质量' },
  'WT-06': { status: 'data_quality', label: '非故障 · 通信中断' },
  'WT-08': { status: 'external_constraint', label: '非故障 · 电网限功率' },
  'WT-01': { status: 'maintenance', label: '非故障 · 计划维护' },
};

const UNKNOWN_DISPOSITION: InjectionDisposition = {
  status: 'unknown',
  label: '未分类场景',
};

/** Display label per rule id (aligned with the preset map above). */
const RULE_DISPOSITION_LABELS: Record<string, string> = {
  R1: '合成故障注入',
  R2: '合成故障注入',
  R3: '合成故障注入',
  R4: '合成故障注入',
  DQ1: '非故障 · 数据质量',
  DQ2: '非故障 · 通信中断',
  XC1: '非故障 · 电网限功率',
  MN1: '非故障 · 计划维护',
  BEN1: '非故障 · 良性报警',
};

/** Strongest pipeline conclusion wins (confirmed > … > dismissed benign). */
const CLASSIFICATION_RANK: Record<string, number> = {
  confirmed_anomaly: 5,
  data_quality: 4,
  external_constraint: 3,
  maintenance: 2,
  dismissed_benign: 1,
};

/**
 * Disposition of one injection row, derived from the events the scenario
 * actually formed on that turbine inside the injection window (strongest
 * classification first, then earliest window). Returns null when no event
 * overlaps so the caller can fall back (preset map / 未分类场景).
 */
export function injectionDisposition(
  injection: DataCardInjection,
  events: EventRecord[]
): InjectionDisposition | null {
  const startMs = Date.parse(injection.startTime);
  const endMs = Date.parse(injection.endTime);
  const matches = events
    .filter(
      (event) =>
        event.turbineId === injection.turbineId &&
        Date.parse(event.startTime) <= endMs &&
        Date.parse(event.endTime) >= startMs
    )
    .sort(
      (a, b) =>
        (CLASSIFICATION_RANK[b.classification] ?? 0) -
          (CLASSIFICATION_RANK[a.classification] ?? 0) ||
        Date.parse(a.startTime) - Date.parse(b.startTime)
    );
  const strongest = matches[0];
  if (!strongest) return null;
  return {
    status: strongest.classification,
    label: RULE_DISPOSITION_LABELS[strongest.rule_id] ?? strongest.classification,
  };
}

export type InjectionRow = {
  injection: DataCardInjection;
  disposition: InjectionDisposition;
};

/**
 * Resolves one table row per injection (two injections on one turbine stay
 * two rows) and its React key: the injection identity
 * turbineId+faultType+startTime, unique even for repeated turbines.
 */
export function injectionRowKey(injection: DataCardInjection): string {
  return `${injection.turbineId}:${injection.faultType}:${injection.startTime}`;
}

export function buildInjectionRows(
  injections: DataCardInjection[],
  events: EventRecord[],
  fallbackByTurbine?: Record<string, InjectionDisposition>
): InjectionRow[] {
  return injections.map((injection) => ({
    injection,
    disposition:
      injectionDisposition(injection, events) ??
      fallbackByTurbine?.[injection.turbineId] ??
      UNKNOWN_DISPOSITION,
  }));
}

/**
 * Table caption naming the fault-injection turbines and the non-fault
 * scenario turbines of the active scenario (never a fixed preset list).
 */
export function injectionCaption(rows: InjectionRow[]): string {
  const fault = rows
    .filter((row) => row.disposition.status === 'confirmed_anomaly')
    .map((row) => row.injection.turbineId);
  const nonFault = rows
    .filter((row) => row.disposition.status !== 'confirmed_anomaly')
    .map((row) => row.injection.turbineId);

  const faultPart = fault.length > 0 ? `${fault.join('、')} 的故障注入` : '';
  const nonFaultPart = nonFault.length > 0 ? `${nonFault.join('、')} 的非故障场景` : '';
  if (faultPart && nonFaultPart) return `${faultPart}，以及 ${nonFaultPart}`;
  return faultPart || nonFaultPart || '合成故障注入与非故障场景';
}

// ---------------------------------------------------------------------------
// Data card copy (counts, histogram, work-order boundary, provenance)
// ---------------------------------------------------------------------------

export type ClassificationHistogram = {
  confirmedAnomalies: number;
  dataQuality: number;
  externalConstraint: number;
  maintenance: number;
  dismissedBenign: number;
};

/** Classification histogram computed from the scenario's own events. */
export function computeClassificationHistogram(events: EventRecord[]): ClassificationHistogram {
  const histogram: ClassificationHistogram = {
    confirmedAnomalies: 0,
    dataQuality: 0,
    externalConstraint: 0,
    maintenance: 0,
    dismissedBenign: 0,
  };
  for (const event of events) {
    if (event.classification === 'confirmed_anomaly') histogram.confirmedAnomalies += 1;
    else if (event.classification === 'data_quality') histogram.dataQuality += 1;
    else if (event.classification === 'external_constraint') histogram.externalConstraint += 1;
    else if (event.classification === 'maintenance') histogram.maintenance += 1;
    else histogram.dismissedBenign += 1;
  }
  return histogram;
}

/** Classification counts heading, e.g. 事件分类计数：4 / 2 / 1 / 1 / 6. */
export function histogramHeading(histogram: ClassificationHistogram): string {
  const { confirmedAnomalies, dataQuality, externalConstraint, maintenance, dismissedBenign } =
    histogram;
  return `事件分类计数：${confirmedAnomalies} / ${dataQuality} / ${externalConstraint} / ${maintenance} / ${dismissedBenign}`;
}

/** Convergence section description from the scenario's funnel counts. */
export function convergenceDescription(funnel: DataCard['funnel']): string {
  return `${funnel.rawAlarms} 条原始报警依次归并为 ${funnel.events} 个事件、${funnel.nonBenign} 个非良性事件和 ${funnel.confirmed} 个确认异常。`;
}

/**
 * Work-order boundary copy: confirmed count, P3 sensor inspections, and the
 * no-fault DQ2 rule (telemetry restore only). On the shipped preset this is
 * byte-identical to the previous fixed sentence; a generated scenario gets
 * its own counts, and zero confirmed yields the honest no-fault statement.
 */
export function workOrderBoundaryCopy(events: EventRecord[], workOrders: WorkOrder[]): string {
  const confirmed = events.filter((event) => event.classification === 'confirmed_anomaly').length;
  const faultOrders = workOrders.filter((order) => order.priority !== 'P3');
  const p3Turbines = [
    ...new Set(workOrders.filter((order) => order.priority === 'P3').map((order) => order.turbineId)),
  ];
  const p3Count = workOrders.length - faultOrders.length;
  const dq2Turbines = [
    ...new Set(events.filter((event) => event.rule_id === 'DQ2').map((event) => event.turbineId)),
  ];

  const lead =
    confirmed > 0
      ? `${confirmed} 个确认异常各对应 1 张工单，共 ${faultOrders.length} 张。`
      : '本场景没有确认异常，不生成故障工单。';
  const parts: string[] = [];
  if (p3Count > 0) {
    parts.push(`${p3Turbines.join('、')} 另有 ${p3Count} 张 P3 传感器检查，不计入确认异常工单`);
  }
  if (dq2Turbines.length > 0) {
    parts.push(`${dq2Turbines.join('、')} 只有遥测恢复行动，不生成故障工单`);
  }
  if (parts.length === 0) return lead;
  return `${lead}${parts.join('；')}。`;
}

/** Origin-panel provenance note; preset mode keeps the shipped copy. */
export function dataCardProvenanceNote(mode: ScenarioMode): string | null {
  return mode === 'generated' ? '非预置场景，合成数据' : null;
}
