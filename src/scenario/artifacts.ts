/**
 * artifacts.ts — pure artifact builders (work orders, fleet summary, data
 * card, demo script) parameterized by a scenario {@link ArtifactContext}.
 *
 * The preset branch is byte-compatible with the artifacts shipped in
 * public/data/{work-orders,fleet-summary,data-card,demo-script}.json: same
 * key order, same formulas, same fixed literals (DATA_END_MS, availability
 * 96.8, top-3 priority queue, confirmed+1 work-order count, the 8-row
 * injection table, the fixed demo script). The legacy scripts/build-derived.ts
 * is now a thin fs shell over these builders.
 *
 * The generated branch derives everything from the context (config, events,
 * series) via explicit ruleId → component/priority maps and per-rule
 * templates. It never parses Chinese prose to decide component or priority.
 *
 * Browser-safe (no Node globals).
 */

import type {
  BaselineSet,
  CalendarEntry,
  DataCard,
  EventRecord,
  TurbineSeries,
  WorkOrder,
} from '../domain/types';
import type { Injection, ScenarioConfig } from './config';
import { FLEET_FIXED } from './config';
import { powerCurve } from './weather';

// ---------------------------------------------------------------------------
// Context and shared shapes
// ---------------------------------------------------------------------------

/** Convergence funnel counts (alarms → events → non-benign → confirmed). */
export interface ConvergenceFunnel {
  rawAlarms: number;
  events: number;
  nonBenign: number;
  confirmed: number;
}

export interface ArtifactContext {
  /** 'preset' preserves the shipped artifact bytes; 'generated' derives from the context. */
  mode: 'preset' | 'generated';
  config: ScenarioConfig;
  events: EventRecord[];
  allSeries: TurbineSeries[];
  baselines: BaselineSet[];
  calendar: CalendarEntry[];
  /** Scenario injections (custom config order). Ignored by the preset branch. */
  injections: Injection[];
  funnel: ConvergenceFunnel;
  /** Scenario end, epoch milliseconds. Used by the generated branch for due dates. */
  scenarioEnd: number;
}

export interface FleetSummaryArtifact {
  availability: number;
  confirmedAnomalies: number;
  estimatedLostEnergyMWh: number;
  workOrderCount: number;
  priorityQueue: {
    turbineId: string;
    reason: string;
    lostEnergyMWh: number;
  }[];
  convergenceFunnel: ConvergenceFunnel;
  farmGrid: {
    turbineId: string;
    healthScore: number;
    eventCount: number;
    confirmedAnomalies: number;
    currentPower: number;
    status: string;
  }[];
  dataQualityBanner: {
    turbineId: string;
    issue: string;
  }[];
  notTodayList: {
    turbineId: string;
    reason: string;
  }[];
}

export interface DemoScriptArtifact {
  steps: {
    step: number;
    route: string;
    title: string;
    description: string;
  }[];
}

/** Legacy preset data end (the due-date base of the shipped work orders). */
export const PRESET_DATA_END_MS = Date.parse('2026-01-30T23:50:00Z');

/** The shipped preset seed (public/data/data-card.json). */
export const PRESET_DATA_SEED = 20261213;

const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS = 10 * 60 * 1000;
const INTERVAL_HOURS = 10 / 60;
const KWH_PER_MWH = 1000;

/** Generated work-order label (no LLM involved in generated mode). */
export const GENERATED_DRAFT_LABEL = '规则模板生成，需人工确认';

/** Preset work-order label kept byte-compatible with the shipped files. */
const PRESET_DRAFT_LABEL = 'AI 草稿，需人工确认';

// ---------------------------------------------------------------------------
// Funnel
// ---------------------------------------------------------------------------

/** Canonical funnel counts used by fleet summary and data card. */
export function computeConvergenceFunnel(events: EventRecord[]): ConvergenceFunnel {
  return {
    rawAlarms: events.reduce((sum, event) => sum + event.raw_alarm_ids.length, 0),
    events: events.length,
    nonBenign: events.filter((event) => event.classification !== 'dismissed_benign').length,
    confirmed: events.filter((event) => event.classification === 'confirmed_anomaly').length,
  };
}

// ---------------------------------------------------------------------------
// Rule maps and work-order templates
// ---------------------------------------------------------------------------

interface RuleWorkOrderInfo {
  component: string;
  priority: 'P1' | 'P2' | 'P3';
}

interface WorkOrderTemplate {
  inspectionSteps: {
    step: number;
    action: string;
    expectedResult: string;
  }[];
  tools: string[];
  spareParts: string[];
  estimatedDowntime: string;
  safetyNotes: string[];
}

/**
 * Preset component/priority map keyed by ruleId. Replaces the legacy
 * description-contains logic without changing the shipped output (the legacy
 * prose matched R1→齿轮箱, R2→变桨系统, R3→偏航系统, else 发电机; priority
 * P1 for R1/R2, else P2).
 */
const PRESET_RULE_WO: Record<string, RuleWorkOrderInfo> = {
  R1: { component: '齿轮箱', priority: 'P1' },
  R2: { component: '变桨系统', priority: 'P1' },
  R3: { component: '偏航系统', priority: 'P2' },
  R4: { component: '发电机', priority: 'P2' },
};

/**
 * Generated component/priority map keyed by ruleId. Chinese prose is never
 * parsed: component and priority come from this map alone.
 */
const GENERATED_RULE_WO: Record<string, RuleWorkOrderInfo> = {
  R1: { component: '齿轮箱', priority: 'P1' },
  R2: { component: '变桨系统', priority: 'P1' },
  R3: { component: '偏航系统', priority: 'P2' },
  R4: { component: '功率曲线', priority: 'P2' },
  DQ1: { component: '传感器', priority: 'P3' },
};

const COMMON_SAFETY = ['穿戴 PPE', '遵循锁定/标定程序', '注意高空作业安全'];

/** Per-rule inspection templates for generated work orders. */
const GENERATED_RULE_TEMPLATES: Record<string, WorkOrderTemplate> = {
  R1: {
    inspectionSteps: [
      { step: 1, action: '检查齿轮箱油温与残差趋势', expectedResult: '确认油温残差持续高于 +8°C' },
      { step: 2, action: '振动测量', expectedResult: '定量评估齿轮箱振动水平' },
      { step: 3, action: '红外热成像检查', expectedResult: '定位异常发热点' },
      { step: 4, action: '油样分析', expectedResult: '实验室检测磨损颗粒与污染物' },
    ],
    tools: ['振动分析仪', '红外热像仪', '油样瓶'],
    spareParts: ['润滑油滤芯', '齿轮箱油（如需要）'],
    estimatedDowntime: '4-8 小时',
    safetyNotes: [...COMMON_SAFETY],
  },
  R2: {
    inspectionSteps: [
      { step: 1, action: '检查三叶片变桨角一致性', expectedResult: '确认变桨角不对称持续存在' },
      { step: 2, action: '测量变桨电机电流', expectedResult: '确认变桨电机电流比异常' },
      { step: 3, action: '检查变桨编码器', expectedResult: '排除变桨编码器漂移' },
      { step: 4, action: '测试变桨回路动作', expectedResult: '确认变桨执行机构无卡滞' },
    ],
    tools: ['变桨诊断工具', '钳形电流表', '万用表'],
    spareParts: ['变桨编码器（如需要）', '变桨电机（如需要）'],
    estimatedDowntime: '4-8 小时',
    safetyNotes: [...COMMON_SAFETY],
  },
  R3: {
    inspectionSteps: [
      { step: 1, action: '激光对中检查偏航对齐', expectedResult: '量化机舱与风向的偏差角' },
      { step: 2, action: '检查偏航编码器', expectedResult: '确认偏航角度读数准确' },
      { step: 3, action: '校准风向标与机舱位置', expectedResult: '消除零位偏差' },
      { step: 4, action: '检查偏航驱动与制动力矩', expectedResult: '确认偏航执行正常' },
    ],
    tools: ['激光对中仪', '偏航编码器诊断工具', '校准工具'],
    spareParts: ['偏航编码器（如需要）', '偏航驱动部件（如需要）'],
    estimatedDowntime: '2-4 小时',
    safetyNotes: [...COMMON_SAFETY],
  },
  R4: {
    inspectionSteps: [
      { step: 1, action: '生成功率曲线对比', expectedResult: '确认 Region 2 功率残差持续低于 -10%' },
      { step: 2, action: '独立风速测量', expectedResult: '用手持风速仪交叉验证机舱风速' },
      { step: 3, action: '核对限功率与弃风记录', expectedResult: '排除外部限电导致的功率下降' },
      { step: 4, action: '检查叶片与传动链负载', expectedResult: '排除机械性功率损失' },
    ],
    tools: ['功率曲线分析工具', '手持风速仪', '电能质量分析仪'],
    spareParts: ['待现场评估'],
    estimatedDowntime: '2-4 小时',
    safetyNotes: [...COMMON_SAFETY],
  },
  DQ1: {
    inspectionSteps: [
      { step: 1, action: '检查风向标', expectedResult: '确认是否冻结或卡住' },
      { step: 2, action: '清洁/除冰', expectedResult: '恢复传感器活动' },
      { step: 3, action: '校准', expectedResult: '验证读数准确性' },
    ],
    tools: ['扳手', '清洁剂', '校准工具'],
    spareParts: ['备用风向标（如需要）'],
    estimatedDowntime: '1-2 小时',
    safetyNotes: ['穿戴 PPE', '注意高空作业安全'],
  },
};

/** Neutral template for a confirmed event whose ruleId is not in the map. */
const GENERATED_FALLBACK_TEMPLATE: WorkOrderTemplate = {
  inspectionSteps: [
    { step: 1, action: '检查 SCADA 趋势', expectedResult: '确认异常模式持续' },
    { step: 2, action: '现场巡检', expectedResult: '目视检查部件状态' },
    { step: 3, action: '振动/温度测量', expectedResult: '定量评估异常程度' },
    { step: 4, action: '记录测量结果并回传', expectedResult: '形成后续判据' },
  ],
  tools: ['振动分析仪', '红外热像仪', '万用表'],
  spareParts: ['待现场评估'],
  estimatedDowntime: '2-4 小时',
  safetyNotes: [...COMMON_SAFETY],
};

/** Fixed work-order template used by the preset branch (legacy bytes). */
const PRESET_WORK_ORDER_TEMPLATE: WorkOrderTemplate = {
  inspectionSteps: [
    { step: 1, action: '检查 SCADA 趋势', expectedResult: '确认异常模式持续' },
    { step: 2, action: '现场巡检', expectedResult: '目视检查部件状态' },
    { step: 3, action: '振动/温度测量', expectedResult: '定量评估异常程度' },
    { step: 4, action: '油样分析（如适用）', expectedResult: '实验室检测污染物' },
  ],
  tools: ['振动分析仪', '红外热像仪', '油样瓶'],
  spareParts: ['待现场评估'],
  estimatedDowntime: '4-8 小时',
  safetyNotes: [...COMMON_SAFETY],
};

// ---------------------------------------------------------------------------
// linkWorkOrdersToEvents
// ---------------------------------------------------------------------------

/**
 * Sets `work_order_id` on each confirmed event from the generated work orders
 * (exact `WO-<eventId>` match first, legacy same-turbine non-P3 fallback for
 * the preset branch). Mutates and returns the given array, matching the legacy
 * scripts/build-derived.ts behavior.
 */
export function linkWorkOrdersToEvents(
  events: EventRecord[],
  workOrders: WorkOrder[]
): EventRecord[] {
  for (const evt of events) {
    if (evt.classification === 'confirmed_anomaly') {
      const exact = workOrders.find((order) => order.workOrderId === `WO-${evt.eventId}`);
      const wo =
        exact ?? workOrders.find((w) => w.turbineId === evt.turbineId && w.priority !== 'P3');
      if (wo) {
        evt.work_order_id = wo.workOrderId;
      }
    }
  }
  return events;
}

// ---------------------------------------------------------------------------
// generateWorkOrders
// ---------------------------------------------------------------------------

function isoDayOffset(baseMs: number, days: number): string {
  return new Date(baseMs + days * DAY_MS).toISOString();
}

function evidenceSummaryFor(event: EventRecord): string {
  return `事件 ${event.eventId} 包含 ${event.raw_alarm_ids.length} 条原始报警，时间窗口 ${event.startTime} 至 ${event.endTime}。`;
}

function generatePresetWorkOrders(events: EventRecord[]): WorkOrder[] {
  const workOrders: WorkOrder[] = [];

  // Generate work orders for confirmed anomalies
  const confirmed = events.filter((e) => e.classification === 'confirmed_anomaly');
  for (const evt of confirmed) {
    const info = PRESET_RULE_WO[evt.rule_id] ?? { component: '发电机', priority: 'P2' as const };
    workOrders.push({
      workOrderId: `WO-${evt.eventId}`,
      status: 'draft',
      priority: info.priority,
      turbineId: evt.turbineId,
      component: info.component,
      symptom: evt.description,
      evidenceSummary: evidenceSummaryFor(evt),
      inspectionSteps: PRESET_WORK_ORDER_TEMPLATE.inspectionSteps.map((step) => ({ ...step })),
      tools: [...PRESET_WORK_ORDER_TEMPLATE.tools],
      spareParts: [...PRESET_WORK_ORDER_TEMPLATE.spareParts],
      estimatedDowntime: PRESET_WORK_ORDER_TEMPLATE.estimatedDowntime,
      safetyNotes: [...PRESET_WORK_ORDER_TEMPLATE.safetyNotes],
      owner: '待分配',
      dueTime: isoDayOffset(PRESET_DATA_END_MS, 7),
      aiDraftLabel: PRESET_DRAFT_LABEL,
    });
  }

  // Add P3 work order for WT-02 sensor inspection
  const wt02DQ = events.find((e) => e.turbineId === 'WT-02' && e.classification === 'data_quality');
  if (wt02DQ) {
    workOrders.push({
      workOrderId: 'WO-WT02-DQ',
      status: 'draft',
      priority: 'P3',
      turbineId: 'WT-02',
      component: '传感器',
      symptom: '风向传感器冻结（数据质量）',
      evidenceSummary: `事件 ${wt02DQ.eventId} 包含 ${wt02DQ.raw_alarm_ids.length} 条原始报警，传感器可能冻结。`,
      inspectionSteps: [
        { step: 1, action: '检查风向标', expectedResult: '确认是否冻结或卡住' },
        { step: 2, action: '清洁/除冰', expectedResult: '恢复传感器活动' },
        { step: 3, action: '校准', expectedResult: '验证读数准确性' },
      ],
      tools: ['扳手', '清洁剂', '校准工具'],
      spareParts: ['备用风向标（如需要）'],
      estimatedDowntime: '1-2 小时',
      safetyNotes: ['穿戴 PPE', '注意高空作业安全'],
      owner: '待分配',
      dueTime: isoDayOffset(PRESET_DATA_END_MS, 14),
      aiDraftLabel: PRESET_DRAFT_LABEL,
    });
  }

  return workOrders;
}

function generateGeneratedWorkOrders(ctx: ArtifactContext): WorkOrder[] {
  const workOrders: WorkOrder[] = [];
  const dueConfirmed = isoDayOffset(ctx.scenarioEnd, 7);
  const dueP3 = isoDayOffset(ctx.scenarioEnd, 14);

  for (const evt of ctx.events) {
    if (evt.classification === 'confirmed_anomaly') {
      const info = GENERATED_RULE_WO[evt.rule_id] ?? { component: '其他', priority: 'P2' as const };
      const template = GENERATED_RULE_TEMPLATES[evt.rule_id] ?? GENERATED_FALLBACK_TEMPLATE;
      workOrders.push({
        workOrderId: `WO-${evt.eventId}`,
        status: 'draft',
        priority: info.priority,
        turbineId: evt.turbineId,
        component: info.component,
        symptom: evt.description,
        evidenceSummary: evidenceSummaryFor(evt),
        inspectionSteps: template.inspectionSteps.map((step) => ({ ...step })),
        tools: [...template.tools],
        spareParts: [...template.spareParts],
        estimatedDowntime: template.estimatedDowntime,
        safetyNotes: [...template.safetyNotes],
        owner: '待分配',
        dueTime: info.priority === 'P3' ? dueP3 : dueConfirmed,
        aiDraftLabel: GENERATED_DRAFT_LABEL,
      });
    } else if (evt.classification === 'data_quality' && evt.rule_id === 'DQ1') {
      // Every DQ1 (frozen vane) event gets a P3 sensor inspection work order.
      const template = GENERATED_RULE_TEMPLATES.DQ1;
      workOrders.push({
        workOrderId: `WO-${evt.eventId}-DQ`,
        status: 'draft',
        priority: 'P3',
        turbineId: evt.turbineId,
        component: GENERATED_RULE_WO.DQ1.component,
        symptom: '风向传感器冻结（数据质量）',
        evidenceSummary: `事件 ${evt.eventId} 包含 ${evt.raw_alarm_ids.length} 条原始报警，传感器可能冻结。`,
        inspectionSteps: template.inspectionSteps.map((step) => ({ ...step })),
        tools: [...template.tools],
        spareParts: [...template.spareParts],
        estimatedDowntime: template.estimatedDowntime,
        safetyNotes: [...template.safetyNotes],
        owner: '待分配',
        dueTime: dueP3,
        aiDraftLabel: GENERATED_DRAFT_LABEL,
      });
    }
    // DQ2/XC1/MN1/BEN1 produce no fault work order.
  }

  return workOrders;
}

/**
 * Work orders for the scenario: confirmed anomalies plus data-quality sensor
 * inspections. The preset branch reproduces the shipped work-orders.json
 * byte-for-byte; the generated branch derives component/priority/steps from
 * the ruleId templates above and due dates from `scenarioEnd`.
 */
export function generateWorkOrders(ctx: ArtifactContext): WorkOrder[] {
  return ctx.mode === 'preset'
    ? generatePresetWorkOrders(ctx.events)
    : generateGeneratedWorkOrders(ctx);
}

// ---------------------------------------------------------------------------
// generateFleetSummary
// ---------------------------------------------------------------------------

function healthPenalty(event: EventRecord): number {
  if (event.classification === 'confirmed_anomaly') {
    return event.rule_id === 'R1' || event.rule_id === 'R2' ? 30 : 18;
  }
  if (event.classification === 'data_quality') {
    return 8;
  }
  return 0;
}

function buildFarmGrid(ctx: ArtifactContext) {
  return ctx.allSeries.map((series) => {
    const turbineEvents = ctx.events.filter((e) => e.turbineId === series.turbineId);
    const confirmedAnomalies = turbineEvents.filter(
      (e) => e.classification === 'confirmed_anomaly'
    ).length;
    const dataQuality = turbineEvents.filter((e) => e.classification === 'data_quality').length;

    let healthScore = 100;
    for (const evt of turbineEvents) {
      healthScore -= healthPenalty(evt);
    }

    // Current power (last valid interval)
    const lastPower = series.p.filter((v) => v != null).slice(-1)[0] ?? 0;

    return {
      turbineId: series.turbineId,
      healthScore: Math.max(0, healthScore),
      eventCount: turbineEvents.length,
      confirmedAnomalies,
      currentPower: lastPower,
      status: confirmedAnomalies > 0 ? '异常' : dataQuality > 0 ? '数据质量' : '正常',
    };
  });
}

function buildBannerAndNotToday(ctx: ArtifactContext) {
  const dataQualityBanner = ctx.events
    .filter(
      (e) =>
        e.classification === 'data_quality' ||
        e.classification === 'external_constraint' ||
        e.classification === 'maintenance'
    )
    .map((e) => ({
      turbineId: e.turbineId,
      issue: e.description,
    }));

  const notTodayList = ctx.events
    .filter((e) => e.classification === 'dismissed_benign')
    .map((e) => ({
      turbineId: e.turbineId,
      reason: e.description,
    }));

  return { dataQualityBanner, notTodayList };
}

function generatePresetFleetSummary(ctx: ArtifactContext): FleetSummaryArtifact {
  const confirmedCount = ctx.funnel.confirmed;
  const farmGrid = buildFarmGrid(ctx);

  // Priority queue (top 3 by confirmed anomalies, then by health score)
  const priorityQueue = farmGrid
    .filter((t) => t.confirmedAnomalies > 0)
    .sort((a, b) => b.confirmedAnomalies - a.confirmedAnomalies || a.healthScore - b.healthScore)
    .slice(0, 3)
    .map((t) => {
      const evt = ctx.events.find(
        (e) => e.turbineId === t.turbineId && e.classification === 'confirmed_anomaly'
      );
      return {
        turbineId: t.turbineId,
        reason: evt?.description ?? '确认异常',
        lostEnergyMWh: 0.5 + t.confirmedAnomalies * 0.3, // Estimate
      };
    });

  const { dataQualityBanner, notTodayList } = buildBannerAndNotToday(ctx);

  return {
    availability: 96.8,
    confirmedAnomalies: confirmedCount,
    estimatedLostEnergyMWh: priorityQueue.reduce((s, t) => s + t.lostEnergyMWh, 0),
    workOrderCount: confirmedCount + 1, // +1 for WT-02 sensor inspection
    priorityQueue,
    convergenceFunnel: { ...ctx.funnel },
    farmGrid,
    dataQualityBanner,
    notTodayList,
  };
}

/** Energy lost in one confirmed event window, in MWh. */
function lostEnergyMWhInWindow(series: TurbineSeries, startTime: string, endTime: string): number {
  const startMs = Date.parse(startTime);
  const endMs = Date.parse(endTime);
  let mwh = 0;
  for (let i = 0; i < series.t.length; i += 1) {
    const timeMs = Date.parse(series.t[i]);
    if (timeMs < startMs || timeMs > endMs) continue;
    const ws = series.ws[i];
    const p = series.p[i];
    if (typeof ws !== 'number' || !Number.isFinite(ws)) continue;
    if (typeof p !== 'number' || !Number.isFinite(p)) continue;
    // max(0, powerCurve(ws) - p) [kW] * (10/60) [h] / 1000 = MWh
    mwh += (Math.max(0, powerCurve(ws) - p) * INTERVAL_HOURS) / KWH_PER_MWH;
  }
  return mwh;
}

function generateGeneratedFleetSummary(ctx: ArtifactContext): FleetSummaryArtifact {
  const farmGrid = buildFarmGrid(ctx);
  const { dataQualityBanner, notTodayList } = buildBannerAndNotToday(ctx);

  // Availability = 100 * run / (run + stop + nodata); maintenance and
  // curtailment intervals are excluded from the denominator entirely.
  let run = 0;
  let stop = 0;
  let nodata = 0;
  for (const series of ctx.allSeries) {
    for (const st of series.st) {
      if (st === 'run') run += 1;
      else if (st === 'stop') stop += 1;
      else if (st === 'nodata') nodata += 1;
    }
  }
  const availabilityDenominator = run + stop + nodata;
  const availability =
    availabilityDenominator === 0 ? 0 : (100 * run) / availabilityDenominator;

  // Lost energy = sum over confirmed event windows of
  // max(0, powerCurve(ws) - p) * (10/60)/1000 kWh→MWh.
  const lostByTurbine = new Map<string, number>();
  let totalLostMWh = 0;
  for (const evt of ctx.events) {
    if (evt.classification !== 'confirmed_anomaly') continue;
    const series = ctx.allSeries.find((s) => s.turbineId === evt.turbineId);
    if (!series) continue;
    const lost = lostEnergyMWhInWindow(series, evt.startTime, evt.endTime);
    totalLostMWh += lost;
    lostByTurbine.set(evt.turbineId, (lostByTurbine.get(evt.turbineId) ?? 0) + lost);
  }

  // Top-3 priority queue by computed lost energy (deterministic tie-breaks).
  const priorityQueue = farmGrid
    .filter((t) => t.confirmedAnomalies > 0)
    .map((t) => ({
      turbineId: t.turbineId,
      confirmedAnomalies: t.confirmedAnomalies,
      lostEnergyMWh: lostByTurbine.get(t.turbineId) ?? 0,
    }))
    .sort(
      (a, b) =>
        b.lostEnergyMWh - a.lostEnergyMWh ||
        b.confirmedAnomalies - a.confirmedAnomalies ||
        (a.turbineId < b.turbineId ? -1 : a.turbineId > b.turbineId ? 1 : 0)
    )
    .slice(0, 3)
    .map((t) => {
      const evt = ctx.events.find(
        (e) => e.turbineId === t.turbineId && e.classification === 'confirmed_anomaly'
      );
      return {
        turbineId: t.turbineId,
        reason: evt?.description ?? '确认异常',
        lostEnergyMWh: t.lostEnergyMWh,
      };
    });

  const dq1Count = ctx.events.filter(
    (e) => e.classification === 'data_quality' && e.rule_id === 'DQ1'
  ).length;

  return {
    availability,
    confirmedAnomalies: ctx.funnel.confirmed,
    estimatedLostEnergyMWh: totalLostMWh,
    workOrderCount: ctx.funnel.confirmed + dq1Count,
    priorityQueue,
    convergenceFunnel: { ...ctx.funnel },
    farmGrid,
    dataQualityBanner,
    notTodayList,
  };
}

/**
 * Fleet summary. Preset keeps availability 96.8, the estimated 0.5+0.3×n
 * queue entries and workOrderCount = confirmed + 1 (WT-02 sensor). Generated
 * computes availability from turbine statuses and lost energy from confirmed
 * event windows (see formula above).
 */
export function generateFleetSummary(ctx: ArtifactContext): FleetSummaryArtifact {
  return ctx.mode === 'preset'
    ? generatePresetFleetSummary(ctx)
    : generateGeneratedFleetSummary(ctx);
}

// ---------------------------------------------------------------------------
// generateDataCard
// ---------------------------------------------------------------------------

const PRESET_INJECTIONS: DataCard['injections'] = [
  {
    turbineId: 'WT-03',
    faultType: '齿轮箱过热',
    startTime: '2026-01-18T00:00:00Z',
    endTime: '2026-01-30T23:50:00Z',
    description: '齿轮箱油温残差 +10°C，振动 +2.0 mm/s',
  },
  {
    turbineId: 'WT-07',
    faultType: '变桨卡滞',
    startTime: '2026-01-15T00:00:00Z',
    endTime: '2026-01-28T23:50:00Z',
    description: '叶片 2 变桨角 +2.6°，电机电流 2.5×',
  },
  {
    turbineId: 'WT-09',
    faultType: '偏航偏差',
    startTime: '2026-01-05T00:00:00Z',
    endTime: '2026-01-27T23:50:00Z',
    description: '偏航偏差 +12°，3 段独立偏航偏差，另有 7 个 A4 突增日（14 条 A4 报警）',
  },
  {
    turbineId: 'WT-05',
    faultType: '功率曲线偏离',
    startTime: '2026-01-08T00:00:00Z',
    endTime: '2026-01-30T23:50:00Z',
    description: 'Region 2 功率残差 -10%',
  },
  {
    turbineId: 'WT-02',
    faultType: '风向传感器冻结',
    startTime: '2026-01-09T06:00:00Z',
    endTime: '2026-01-09T15:00:00Z',
    description: '风向冻结 312.4°，9 小时',
  },
  {
    turbineId: 'WT-06',
    faultType: '通信中断',
    startTime: '2026-01-17T02:00:00Z',
    endTime: '2026-01-17T14:00:00Z',
    description: '5 段通信中断，共 72 个间隔',
  },
  {
    turbineId: 'WT-08',
    faultType: '电网限功率',
    startTime: '2026-01-13T13:00:00Z',
    endTime: '2026-01-13T16:00:00Z',
    description: '限功率 60%，3 小时',
  },
  {
    turbineId: 'WT-01',
    faultType: '计划维护',
    startTime: '2026-01-20T08:00:00Z',
    endTime: '2026-01-21T17:00:00Z',
    description: '计划维护窗口',
  },
];

const PRESET_LIMITATIONS = [
  '10 分钟平均掩盖快速动态',
  '无振动频谱分析',
  '无叶片检查数据',
  '无控制动作记录',
  '无真实故障标签',
];

const ALARM_POLICY = '原始报警 A1-A8，阈值见 docs/rule-spec.md';
const HEALTH_FORMULA = '100 - 30×高风险 - 18×中风险 - 8×数据质量';

const ARCHETYPE_FAULT_TYPE: Record<Injection['archetype'], string> = {
  R1: '齿轮箱过热',
  R2: '变桨卡滞',
  R3: '偏航偏差',
  R4: '功率曲线偏离',
  DQ1: '风向传感器冻结',
  DQ2: '通信中断',
  XC1: '电网限功率',
  MN1: '计划维护',
  BEN1: '良性波动',
};

function injectionDescription(injection: Injection): string {
  switch (injection.archetype) {
    case 'R1':
      return `齿轮箱油温残差 +${injection.magnitude.oilResidualC}°C，振动 +${injection.magnitude.vibAddMmS} mm/s`;
    case 'R2':
      return `叶片 2 变桨角 +${injection.magnitude.asymDeg}°，电机电流 ${injection.magnitude.pmcRatio}×`;
    case 'R3':
      return `偏航偏差 +${injection.magnitude.biasDeg}°，尖峰 ${injection.magnitude.spikeDeg}°`;
    case 'R4':
      return `功率残差 ${injection.magnitude.deficitPct}%`;
    case 'DQ1':
      return `风向冻结 ${injection.magnitude.frozenWdDeg}°，机舱偏置 ${injection.magnitude.nacelleOffsetDeg}°`;
    case 'DQ2': {
      const gaps = injection.magnitude.gapLengths;
      return `通信中断 ${gaps.length} 段，共 ${gaps.reduce((sum, gap) => sum + gap, 0)} 个间隔`;
    }
    case 'XC1':
      return `限功率 ${Math.round(injection.magnitude.capFraction * 100)}%`;
    case 'MN1':
      return '计划维护窗口';
    case 'BEN1':
      return `良性波动注入（${injection.magnitude.recipe}）`;
  }
}

/** Absolute ISO timestamp of a config window boundary (day 1-based, hour may be fractional). */
function windowIso(startDate: string, day: number, hour: number): string {
  return new Date(Date.parse(startDate) + ((day - 1) * 24 + hour) * 60 * 60 * 1000).toISOString();
}

function generatePresetDataCard(ctx: ArtifactContext): DataCard {
  return {
    seed: PRESET_DATA_SEED,
    coverage: {
      turbines: 10,
      days: 30,
      intervalMin: 10,
      intervalsPerTurbine: 4320,
      totalTimestamps: 43200,
    },
    windRegime: '合成风况：平均风速 8 m/s，日变化 ±3 m/s，风向 225° ± 30°',
    injections: PRESET_INJECTIONS.map((row) => ({ ...row })),
    baselineMethod: '基线拟合仅使用 WT-04、WT-10 和注入前窗口数据，避免基线泄漏',
    alarmPolicy: ALARM_POLICY,
    funnel: { ...ctx.funnel },
    healthFormula: HEALTH_FORMULA,
    limitations: [...PRESET_LIMITATIONS],
    noAccuracyClaims: true,
    llmRole: '大模型仅解释证据、检索手册、起草工单，不单独定故障',
  };
}

function generateGeneratedDataCard(ctx: ArtifactContext): DataCard {
  const seed = 'seed' in ctx.config ? ctx.config.seed : PRESET_DATA_SEED;
  const fleet = 'fleet' in ctx.config ? ctx.config.fleet : FLEET_FIXED;
  const intervalsPerTurbine = Math.round((fleet.days * 24 * 60) / fleet.intervalMin);
  const startDate = fleet.startDate;
  const excludedFromBaseline = ctx.injections.filter(
    (injection) => injection.excludeFromBaseline === true
  ).length;

  return {
    seed,
    coverage: {
      turbines: fleet.turbines,
      days: fleet.days,
      intervalMin: fleet.intervalMin,
      intervalsPerTurbine,
      totalTimestamps: fleet.turbines * intervalsPerTurbine,
    },
    windRegime: `合成风况（种子 ${seed}）：平均风速 8 m/s，日变化 ±3 m/s，风向 225° ± 30°`,
    injections: ctx.injections.map((injection) => ({
      turbineId: injection.turbineId,
      faultType: ARCHETYPE_FAULT_TYPE[injection.archetype],
      startTime: windowIso(startDate, injection.window.startDay, injection.window.startHour),
      // Windows are end-exclusive; show the last affected 10-minute interval.
      endTime: new Date(
        Date.parse(
          windowIso(startDate, injection.window.endDay, injection.window.endHour)
        ) - INTERVAL_MS
      ).toISOString(),
      description: injectionDescription(injection),
    })),
    baselineMethod:
      `基线拟合排除全部 ${ctx.injections.length} 个注入窗口（其中 ${excludedFromBaseline} 个显式标记）` +
      '与停机/维护/限功率/缺数状态数据，避免基线泄漏',
    alarmPolicy: ALARM_POLICY,
    funnel: { ...ctx.funnel },
    healthFormula: HEALTH_FORMULA,
    limitations: [...PRESET_LIMITATIONS],
    noAccuracyClaims: true,
    llmRole: '本场景说明与工单由规则模板生成，不调用大模型；大模型仅解释证据、检索手册、起草工单，不单独定故障',
  };
}

/**
 * Data card. Preset keeps the fixed seed 20261213 and the fixed 8-row
 * injection table; generated derives seed/coverage/injections/wind regime,
 * baseline method, LLM role and funnel from the context.
 */
export function generateDataCard(ctx: ArtifactContext): DataCard {
  return ctx.mode === 'preset' ? generatePresetDataCard(ctx) : generateGeneratedDataCard(ctx);
}

// ---------------------------------------------------------------------------
// generateDemoScript
// ---------------------------------------------------------------------------

function generatePresetDemoScript(): DemoScriptArtifact {
  return {
    steps: [
      {
        step: 1,
        route: '/',
        title: '全场收敛',
        description: '查看 218 条原始报警如何收敛为 14 个事件和 4 个确认异常',
      },
      {
        step: 2,
        route: '/diagnosis/wt-03',
        title: '证据链',
        description: '检查 WT-03 齿轮箱过热的证据、替代解释和改判条件',
      },
      {
        step: 3,
        route: '/work-order/wo-evt-04',
        title: '工单闭环',
        description: '查看工单建议，接受、修改或驳回',
      },
    ],
  };
}

function generateGeneratedDemoScript(ctx: ArtifactContext): DemoScriptArtifact {
  const funnel = ctx.funnel;
  const step1 = {
    step: 1,
    route: '/',
    title: '全场收敛',
    description: `查看 ${funnel.rawAlarms} 条原始报警如何收敛为 ${funnel.events} 个事件和 ${funnel.confirmed} 个确认异常`,
  };

  // Top confirmed turbine: first confirmed event of the top lost-energy
  // turbine (same deterministic ranking as the generated priority queue).
  const lostByTurbine = new Map<string, number>();
  for (const evt of ctx.events) {
    if (evt.classification !== 'confirmed_anomaly') continue;
    const series = ctx.allSeries.find((s) => s.turbineId === evt.turbineId);
    const lost = series ? lostEnergyMWhInWindow(series, evt.startTime, evt.endTime) : 0;
    lostByTurbine.set(evt.turbineId, (lostByTurbine.get(evt.turbineId) ?? 0) + lost);
  }
  const confirmed = ctx.events.filter((e) => e.classification === 'confirmed_anomaly');
  const topEvent = [...confirmed].sort((a, b) => {
    const lostDiff = (lostByTurbine.get(b.turbineId) ?? 0) - (lostByTurbine.get(a.turbineId) ?? 0);
    if (lostDiff !== 0) return lostDiff;
    return a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0;
  })[0];

  if (!topEvent) {
    // Zero confirmed: three valid steps with safe, existing targets.
    return {
      steps: [
        step1,
        {
          step: 2,
          route: '/data-model',
          title: '数据与边界',
          description: '本场景没有确认异常，查看数据卡了解种子、注入配置与数据边界',
        },
        {
          step: 3,
          route: '/scenario-lab',
          title: '场景实验',
          description: '调整注入或随机生成场景，重新生成数据集',
        },
      ],
    };
  }

  return {
    steps: [
      step1,
      {
        step: 2,
        route: `/diagnosis/${topEvent.turbineId.toLowerCase()}`,
        title: '证据链',
        description: `检查 ${topEvent.turbineId} ${topEvent.description}的证据、替代解释和改判条件`,
      },
      {
        step: 3,
        route: `/work-order/wo-${topEvent.eventId.toLowerCase()}`,
        title: '工单闭环',
        description: '查看工单建议，接受、修改或驳回',
      },
    ],
  };
}

/**
 * Demo script. Preset keeps the fixed three-step script; generated derives it
 * from the top confirmed turbine/work order, with three valid steps even when
 * the scenario has zero confirmed events.
 */
export function generateDemoScript(ctx: ArtifactContext): DemoScriptArtifact {
  return ctx.mode === 'preset' ? generatePresetDemoScript() : generateGeneratedDemoScript(ctx);
}
