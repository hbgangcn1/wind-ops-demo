/**
 * overview-view.ts — pure view-model builder for the fleet overview page
 * (Todo 8).
 *
 * `buildOverviewViewModel` turns the loader payload (fleet summary + events +
 * work orders — the same shape both scenario repositories serve) into ONE
 * {@link OverviewViewModel} carrying every mode-dependent string the fleet
 * page renders. All mode awareness lives here, never in the page components:
 *
 *   - preset keeps the page's curated literals: the handling order
 *     WT-03 → WT-07 → WT-09 → WT-05, the page lost-energy values
 *     0.8/0.7/0.5/0.3 MWh (= 2.3, not the fleet-summary estimate 2.4) and
 *     the four not-today explanations whose facts (72 intervals, 60% cap,
 *     D20–D21) are not derivable from the overview payload;
 *   - generated derives everything from the computed bundle: handling order
 *     by work-order priority then health, lost energy from the computed
 *     estimate (labelled 合成估算), not-today copy from the events
 *     themselves, and no hardcoded turbine ids or 218/14/4 literals anywhere;
 *   - everything else (header narrative, funnel stage copy, data-quality
 *     banner items, alarm-trend subtitle, P3 note, demo step) is a single
 *     shared derivation whose output on the preset data is character-for-
 *     character the previous hardcoded page copy.
 *
 * Browser-safe: no React, no DOM, no Node globals; the only imports are
 * type-only.
 */
import type { EventRecord, WorkOrder } from '../domain/types';
import type { ScenarioMode } from './generate';

// ---------------------------------------------------------------------------
// View-model types
// ---------------------------------------------------------------------------

/** The four convergence stages the queue can be filtered to. */
export type FunnelStageId = 'raw' | 'events' | 'nonBenign' | 'confirmed';

/** Badge statuses reused by the data-quality banner (subset of the common DataQualityStatus union). */
export type OverviewQualityStatus =
  | 'frozen_sensor'
  | 'communication_gap'
  | 'curtailment'
  | 'maintenance';

export interface OverviewFunnelCounts {
  rawAlarms: number;
  events: number;
  nonBenign: number;
  confirmed: number;
}

/** Structural slice of FleetSummary / FleetSummaryArtifact the builder reads. */
export interface OverviewSummaryInput {
  availability: number;
  confirmedAnomalies: number;
  estimatedLostEnergyMWh: number;
  convergenceFunnel: OverviewFunnelCounts;
  farmGrid: ReadonlyArray<{ turbineId: string; healthScore: number }>;
  priorityQueue: ReadonlyArray<{ turbineId: string; lostEnergyMWh: number }>;
}

/** Structural slice of FleetOverviewData (summary + events + work orders). */
export interface OverviewDataInput {
  summary: OverviewSummaryInput;
  events: EventRecord[];
  workOrders: WorkOrder[];
}

export interface OverviewViewInput {
  mode: ScenarioMode;
  data: OverviewDataInput;
}

export interface OverviewMetricView {
  value: number;
  description: string;
}

export interface OverviewKpisView {
  availability: OverviewMetricView;
  confirmedAnomalies: OverviewMetricView;
  lostEnergy: OverviewMetricView;
  confirmedWorkOrders: OverviewMetricView;
  /** Rendered under the strip when a P3 sensor inspection exists; null otherwise. */
  p3Note: string | null;
}

export interface OverviewQueueView {
  /** One description per funnel stage for the queue card header. */
  stageDescriptions: Readonly<Record<FunnelStageId, string>>;
  /** Copy for the empty-queue state. */
  emptyDescription: string;
  /** Turbine handling rank; the first confirmed entry is the primary action target. */
  priorityOrder: readonly string[];
  /** Lost energy per turbine (page values on preset, computed estimate on generated). */
  lostEnergyByTurbine: Readonly<Record<string, number>>;
  /** Present whenever a confirmed anomaly exists; carries the smoke-asserted CTA. */
  primaryAction: { turbineId: string; text: string } | null;
}

export interface OverviewQualityItem {
  eventId: string;
  turbineId: string;
  status: OverviewQualityStatus;
  label: string;
  action: string;
}

export interface OverviewDataQualityView {
  /** Count line with the items, or the empty-state message when there are none. */
  intro: string;
  items: readonly OverviewQualityItem[];
}

export interface OverviewNotTodayItem {
  eventId: string;
  turbineId: string;
  title: string;
  reason: string;
}

export interface OverviewNotTodayView {
  items: readonly OverviewNotTodayItem[];
  emptyMessage: string;
}

export interface OverviewAlarmTrendView {
  subtitle: string;
  ariaLabel: string;
}

export interface OverviewDemoStepView {
  title: string;
  description: string;
  to: string;
  cta: string;
}

export interface OverviewViewModel {
  header: { description: string };
  kpis: OverviewKpisView;
  queue: OverviewQueueView;
  dataQualityBanner: OverviewDataQualityView;
  notTodayList: OverviewNotTodayView;
  alarmTrend: OverviewAlarmTrendView;
  /** The inline guided-demo step (?demo=1); null when no confirmed target exists. */
  demoStep: OverviewDemoStepView | null;
}

// ---------------------------------------------------------------------------
// Preset curated literals (the shipped page copy)
// ---------------------------------------------------------------------------

/** The page's curated handling order; WT-03 is the smoke-visible primary. */
const PRESET_QUEUE_ORDER = ['WT-03', 'WT-07', 'WT-09', 'WT-05'] as const;

/** Page lost-energy values: 0.8 + 0.7 + 0.5 + 0.3 = 2.3 MWh (not the fleet-summary 2.4). */
const PRESET_LOST_ENERGY_BY_TURBINE: Readonly<Record<string, number>> = {
  'WT-03': 0.8,
  'WT-07': 0.7,
  'WT-09': 0.5,
  'WT-05': 0.3,
};

const PRESET_AVAILABILITY_DESCRIPTION = '当前 10 台机组的合成运行统计';

/**
 * The four curated explanations of 今天不按设备故障处理. Their facts (72
 * missing intervals, the 60% cap, the D20–D21 window) are not derivable from
 * the overview payload, so the preset branch renders them verbatim.
 */
const PRESET_NOT_TODAY: readonly OverviewNotTodayItem[] = [
  {
    eventId: 'EVT-02',
    turbineId: 'WT-02',
    title: '风向标冻结，不是设备故障',
    reason:
      '风向读数冻结而机舱位置仍在变化，结论限定为传感器/数据质量问题。安排 P3 传感器检查，不计入 4 张确认异常工单。',
  },
  {
    eventId: 'EVT-08',
    turbineId: 'WT-06',
    title: '通信中断，不做设备推断',
    reason: '合成数据中有 72 个无数据间隔。缺失本身不能证明设备异常，先恢复遥测，再重新评估。',
  },
  {
    eventId: 'EVT-11',
    turbineId: 'WT-08',
    title: '电网限功率，不是功率曲线故障',
    reason: '限功率窗口具有明确的 60% 功率上限特征，属于外部电网约束；功率下降不能直接归因于机组。',
  },
  {
    eventId: 'EVT-01',
    turbineId: 'WT-01',
    title: '计划维护，不是突发故障',
    reason: '状态迁移发生在已登记的 D20–D21 计划维护窗口内，按维护计划执行，不进入确认异常队列。',
  },
];

// ---------------------------------------------------------------------------
// Shared derivations (identical output on preset and generated data)
// ---------------------------------------------------------------------------

const NON_FAULT_CLASSIFICATIONS: ReadonlySet<string> = new Set([
  'data_quality',
  'external_constraint',
  'maintenance',
]);

interface QualityContent {
  status: OverviewQualityStatus;
  label: string;
  action: string;
}

/** Rule-keyed banner copy: the classification decides the next step, never the turbine id. */
const QUALITY_BY_RULE: Readonly<Record<string, QualityContent>> = {
  DQ1: { status: 'frozen_sensor', label: '风向传感器冻结', action: 'P3 传感器检查 · 不计入确认异常工单' },
  DQ2: { status: 'communication_gap', label: '通信中断', action: '先恢复遥测 · 没有数据，不做故障推断' },
  XC1: { status: 'curtailment', label: '电网限功率', action: '外部约束 · 不生成设备故障工单' },
  MN1: { status: 'maintenance', label: '计划维护', action: '按计划执行 · 不生成设备故障工单' },
};

/** Deterministic display order of the non-fault rules. */
const QUALITY_RULE_ORDER = ['DQ1', 'DQ2', 'XC1', 'MN1'] as const;

const BANNER_EMPTY_INTRO = '本场景没有已分流的数据质量或运行约束事件。';
const NOT_TODAY_EMPTY_MESSAGE = '本场景没有数据质量、外部约束或维护事件。';

const CONFIRMED_KPI_DESCRIPTION = '规则与证据同时确认，不含良性报警';
const CONFIRMED_WORK_ORDER_KPI_DESCRIPTION = '每个确认异常对应一张工单';

const MONTH_LABELS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'] as const;

function confirmedEvents(events: readonly EventRecord[]): EventRecord[] {
  return events.filter((event) => event.classification === 'confirmed_anomaly');
}

/** Non-fault events in deterministic rule order (DQ1 → DQ2 → XC1 → MN1, then eventId). */
function nonFaultEvents(events: readonly EventRecord[]): EventRecord[] {
  const ruleRank = (ruleId: string): number => {
    const index = (QUALITY_RULE_ORDER as readonly string[]).indexOf(ruleId);
    return index === -1 ? QUALITY_RULE_ORDER.length : index;
  };
  return events
    .filter((event) => NON_FAULT_CLASSIFICATIONS.has(event.classification))
    .sort(
      (left, right) =>
        ruleRank(left.rule_id) - ruleRank(right.rule_id) ||
        (left.eventId < right.eventId ? -1 : left.eventId > right.eventId ? 1 : 0),
    );
}

/** Work orders linked from confirmed events — the 确认异常工单 KPI. */
function confirmedWorkOrderCount(
  events: readonly EventRecord[],
  workOrders: readonly WorkOrder[],
): number {
  const linkedIds = new Set(
    confirmedEvents(events)
      .map((event) => event.work_order_id)
      .filter((workOrderId): workOrderId is string => workOrderId !== null),
  );
  return workOrders.filter((order) => linkedIds.has(order.workOrderId)).length;
}

/** Turbines holding a P3 work order, first-appearance order, deduplicated. */
function p3Turbines(workOrders: readonly WorkOrder[]): string[] {
  const turbines: string[] = [];
  for (const order of workOrders) {
    if (order.priority !== 'P3') continue;
    if (!turbines.includes(order.turbineId)) turbines.push(order.turbineId);
  }
  return turbines;
}

/** The P3 note under the KPI strip; null when there is no P3 sensor order. */
function buildP3Note(turbines: readonly string[], confirmedCount: number): string | null {
  if (turbines.length === 0) return null;
  const list = turbines.join('、');
  const pronoun = turbines.length === 1 ? '它' : '它们';
  const tally =
    confirmedCount === 0
      ? '当前没有确认异常工单。'
      : `不计入上述 ${confirmedCount} 张确认异常工单。`;
  return `另有 ${list} 的 P3 传感器检查行动；${pronoun}属于数据质量处置，${tally}`;
}

/**
 * Generated handling order: turbines with confirmed anomalies ranked by their
 * work-order priority (P1 first), then by health score (worse first), then by
 * the first confirmed event id. Deterministic for any bundle.
 */
function generatedQueueOrder(
  events: readonly EventRecord[],
  workOrders: readonly WorkOrder[],
  farmGrid: ReadonlyArray<{ turbineId: string; healthScore: number }>,
): string[] {
  const PRIORITY_RANK: Readonly<Record<WorkOrder['priority'], number>> = { P1: 0, P2: 1, P3: 2 };
  const UNRANKED_PRIORITY = 3;

  const healthByTurbine = new Map(farmGrid.map((cell) => [cell.turbineId, cell.healthScore]));
  const workOrderById = new Map(workOrders.map((order) => [order.workOrderId, order]));

  interface RankRow {
    turbineId: string;
    priorityRank: number;
    healthScore: number;
    firstEventId: string;
  }
  const rows: RankRow[] = [];
  for (const event of confirmedEvents(events)) {
    const order = event.work_order_id === null ? undefined : workOrderById.get(event.work_order_id);
    const rank = order === undefined ? UNRANKED_PRIORITY : PRIORITY_RANK[order.priority];
    const existing = rows.find((row) => row.turbineId === event.turbineId);
    if (existing === undefined) {
      rows.push({
        turbineId: event.turbineId,
        priorityRank: rank,
        healthScore: healthByTurbine.get(event.turbineId) ?? 100,
        firstEventId: event.eventId,
      });
    } else {
      existing.priorityRank = Math.min(existing.priorityRank, rank);
      if (event.eventId < existing.firstEventId) existing.firstEventId = event.eventId;
    }
  }

  rows.sort(
    (left, right) =>
      left.priorityRank - right.priorityRank ||
      left.healthScore - right.healthScore ||
      (left.firstEventId < right.firstEventId ? -1 : left.firstEventId > right.firstEventId ? 1 : 0),
  );
  return rows.map((row) => row.turbineId);
}

/** Header narrative from the funnel counts plus the top confirmed names. */
function headerDescription(funnel: OverviewFunnelCounts, confirmedOrder: readonly string[]): string {
  if (funnel.confirmed === 0) {
    return `本场景 ${funnel.rawAlarms} 条原始报警已归并为 ${funnel.events} 个事件，没有规则与证据同时确认的设备故障。`;
  }
  const topThree = confirmedOrder.slice(0, 3).join('、');
  return `${funnel.rawAlarms} 条原始报警已收敛为 ${funnel.confirmed} 个确认异常。先看 ${topThree}；传感器、通信、限功率与计划维护不当作设备故障。`;
}

/** Confirmed-stage queue copy, including the positional 优先/第四 phrasing. */
function confirmedStageDescription(confirmedOrder: readonly string[], confirmedCount: number): string {
  const top = confirmedOrder.slice(0, 3);
  const fourth = confirmedOrder[3];
  const names =
    top.length === 0
      ? ''
      : `；${top.join('、')} 优先${fourth === undefined ? '' : `，${fourth} 第四`}`;
  return `${confirmedCount} 个确认异常按处置优先级排列${names}。`;
}

function alarmTrendView(
  events: readonly EventRecord[],
  funnel: OverviewFunnelCounts,
): OverviewAlarmTrendView {
  const subtitle = `按事件开始日归集 ${funnel.rawAlarms} 条原始报警与 ${funnel.events} 个事件；不是逐条报警时间序列。`;
  let earliestMs: number | null = null;
  for (const event of events) {
    const startMs = Date.parse(event.startTime);
    if (earliestMs === null || startMs < earliestMs) earliestMs = startMs;
  }
  const monthLabel =
    earliestMs === null ? '' : `${MONTH_LABELS[new Date(earliestMs).getUTCMonth()]}月份`;
  return { subtitle, ariaLabel: `${monthLabel}原始报警与归并事件趋势，按事件开始日统计` };
}

/** Banner items derived from the non-fault events in rule order. */
function qualityBanner(events: readonly EventRecord[]): OverviewDataQualityView {
  const items = nonFaultEvents(events).flatMap((event): OverviewQualityItem[] => {
    const content = QUALITY_BY_RULE[event.rule_id];
    if (content === undefined) return [];
    return [
      {
        eventId: event.eventId,
        turbineId: event.turbineId,
        status: content.status,
        label: content.label,
        action: content.action,
      },
    ];
  });
  const intro =
    items.length === 0
      ? BANNER_EMPTY_INTRO
      : `${items.length} 项已分流，不计入设备故障；每一项仍有明确下一步。`;
  return { intro, items };
}

// ---------------------------------------------------------------------------
// Generated not-today templates (rule-keyed, facts interpolated from the event)
// ---------------------------------------------------------------------------

const GENERATED_NOT_TODAY: Readonly<
  Record<string, { title: string; reason: (event: EventRecord) => string }>
> = {
  DQ1: {
    title: '风向标冻结，不是设备故障',
    reason: () =>
      '风向读数冻结而机舱位置仍在变化，结论限定为传感器/数据质量问题。安排 P3 传感器检查，不计入确认异常工单。',
  },
  DQ2: {
    title: '通信中断，不做设备推断',
    reason: (event) =>
      `本场景存在遥测缺失窗口（事件 ${event.eventId}，归并 ${event.raw_alarm_ids.length} 条原始报警）。缺失本身不能证明设备异常，先恢复遥测，再重新评估。`,
  },
  XC1: {
    title: '电网限功率，不是功率曲线故障',
    reason: (event) =>
      `限功率窗口具有固定功率上限特征（事件 ${event.eventId}）。功率下降属于外部电网约束，不能直接归因于机组。`,
  },
  MN1: {
    title: '计划维护，不是突发故障',
    reason: () => '状态迁移发生在已登记的计划维护窗口内，按维护计划执行，不进入确认异常队列。',
  },
};

function generatedNotToday(events: readonly EventRecord[]): OverviewNotTodayView {
  const items = nonFaultEvents(events).flatMap((event): OverviewNotTodayItem[] => {
    const template = GENERATED_NOT_TODAY[event.rule_id];
    if (template === undefined) return [];
    return [
      {
        eventId: event.eventId,
        turbineId: event.turbineId,
        title: template.title,
        reason: template.reason(event),
      },
    ];
  });
  return { items, emptyMessage: NOT_TODAY_EMPTY_MESSAGE };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Builds the single narrative bundle the fleet overview page renders. The
 * mode only decides where curated copy must be preserved (preset) and where
 * values must be computed (generated); page components never branch on it.
 */
export function buildOverviewViewModel(input: OverviewViewInput): OverviewViewModel {
  const { mode, data } = input;
  const { summary, events, workOrders } = data;
  const funnel = summary.convergenceFunnel;

  // Handling order and per-turbine lost energy: curated on preset, computed
  // from the bundle on generated.
  const priorityOrder =
    mode === 'preset' ? [...PRESET_QUEUE_ORDER] : generatedQueueOrder(events, workOrders, summary.farmGrid);
  const confirmedTurbines = new Set(confirmedEvents(events).map((event) => event.turbineId));
  const confirmedOrder = priorityOrder.filter((turbineId) => confirmedTurbines.has(turbineId));

  const lostEnergyByTurbine: Readonly<Record<string, number>> =
    mode === 'preset'
      ? PRESET_LOST_ENERGY_BY_TURBINE
      : Object.fromEntries(summary.priorityQueue.map((entry) => [entry.turbineId, entry.lostEnergyMWh]));

  const primaryTurbineId = confirmedOrder[0] ?? null;
  const confirmedWorkOrders = confirmedWorkOrderCount(events, workOrders);

  // KPI lost energy: the page's curated 2.3 MWh on preset (not the
  // fleet-summary 2.4), the computed scenario estimate on generated.
  const lostEnergyValue =
    mode === 'preset'
      ? PRESET_QUEUE_ORDER.reduce(
          (total, turbineId) => total + (PRESET_LOST_ENERGY_BY_TURBINE[turbineId] ?? 0),
          0,
        )
      : summary.estimatedLostEnergyMWh;

  return {
    header: { description: headerDescription(funnel, confirmedOrder) },
    kpis: {
      availability: {
        value: summary.availability,
        description:
          mode === 'preset'
            ? PRESET_AVAILABILITY_DESCRIPTION
            : `当前 ${summary.farmGrid.length} 台机组的可利用率合成估算，非真实运行统计`,
      },
      confirmedAnomalies: {
        value: summary.confirmedAnomalies,
        description: CONFIRMED_KPI_DESCRIPTION,
      },
      lostEnergy: {
        value: lostEnergyValue,
        description:
          mode === 'preset'
            ? `仅汇总今日 ${summary.confirmedAnomalies} 个确认异常`
            : `仅汇总本场景 ${summary.confirmedAnomalies} 个确认异常（合成估算）`,
      },
      confirmedWorkOrders: {
        value: confirmedWorkOrders,
        description: CONFIRMED_WORK_ORDER_KPI_DESCRIPTION,
      },
      p3Note: buildP3Note(p3Turbines(workOrders), confirmedWorkOrders),
    },
    queue: {
      stageDescriptions: {
        raw: `${funnel.rawAlarms} 条原始报警 ID，按机组处置优先级排列；每条都可回到所属机组。`,
        events: `${funnel.events} 个归并事件，包含 ${funnel.events - funnel.nonBenign} 个已排除的良性事件。`,
        nonBenign: `${funnel.nonBenign} 个非良性事件，包含确认异常、数据质量、外部约束与计划维护。`,
        confirmed: confirmedStageDescription(confirmedOrder, funnel.confirmed),
      },
      emptyDescription: `清除筛选后可查看全部 ${funnel.events} 个归并事件。`,
      priorityOrder,
      lostEnergyByTurbine,
      primaryAction:
        primaryTurbineId === null
          ? null
          : { turbineId: primaryTurbineId, text: `查看 ${primaryTurbineId} 证据链` },
    },
    dataQualityBanner: qualityBanner(events),
    notTodayList:
      mode === 'preset'
        ? { items: PRESET_NOT_TODAY, emptyMessage: NOT_TODAY_EMPTY_MESSAGE }
        : generatedNotToday(events),
    alarmTrend: alarmTrendView(events, funnel),
    demoStep:
      primaryTurbineId === null
        ? null
        : {
            title: '1/3 全场收敛',
            description: `先从 ${funnel.rawAlarms} 条报警找到今天真正需要处理的 ${funnel.confirmed} 台机组。`,
            to: `/diagnosis/${primaryTurbineId.toLowerCase()}?demo=1`,
            cta: '下一步：证据链',
          },
  };
}
