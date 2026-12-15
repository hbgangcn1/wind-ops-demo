/**
 * tests/scenario/artifacts.test.ts — artifact builders (Todo 3).
 *
 * Preset branch: must reproduce the shipped
 * public/data/{work-orders,fleet-summary,data-card,demo-script}.json (and the
 * linked events.json) byte-for-byte.
 *
 * Generated branch: ruleId → component/priority templates (never Chinese
 * prose), per-rule steps/tools/parts, DQ1 P3 generalization, no fault WO for
 * DQ2/XC1/MN1/BEN1, scenario-end due dates, computed availability/lost energy,
 * data card derivation and a 3-step demo script even with zero confirmed.
 *
 * This test only reads public/data — it never writes it.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { BaselineSet, CalendarEntry, EventRecord, TurbineSeries, WorkOrder } from '../../src/domain/types';
import { convergeAll } from '../../src/domain/converge';
import { DEFAULT_PRESET } from '../../src/scenario/preset';
import { TURBINE_IDS, powerCurve } from '../../src/scenario/weather';
import { validateScenarioConfig } from '../../src/scenario/config';
import type { Injection, ScenarioConfig } from '../../src/scenario/config';
import {
  computeConvergenceFunnel,
  generateDataCard,
  generateDemoScript,
  generateFleetSummary,
  generateWorkOrders,
  linkWorkOrdersToEvents,
  GENERATED_DRAFT_LABEL,
  PRESET_DATA_END_MS,
  type ArtifactContext,
} from '../../src/scenario/artifacts';

const ROOT = join(__dirname, '../..');
const DATA_DIR = join(ROOT, 'public', 'data');

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(join(DATA_DIR, relPath), 'utf-8')) as T;
}

function loadText(relPath: string): string {
  return readFileSync(join(DATA_DIR, relPath), 'utf-8');
}

function asBytes(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

// ---------------------------------------------------------------------------
// Preset parity fixture: the real pipeline over the shipped SCADA inputs
// ---------------------------------------------------------------------------

const PRESET_SERIES = TURBINE_IDS.map(
  (tid) => loadJson<TurbineSeries>(`scada/${tid}.json`)
);
const PRESET_BASELINES = loadJson<BaselineSet[]>('baselines.json');
const PRESET_CALENDAR = loadJson<CalendarEntry[]>('calendar.json');
const PRESET_CONVERGED = convergeAll(PRESET_SERIES, PRESET_BASELINES, PRESET_CALENDAR);

function presetContext(): ArtifactContext {
  // Deep-copy events so repeated test runs never share mutation state.
  const events = JSON.parse(JSON.stringify(PRESET_CONVERGED.events)) as EventRecord[];
  return {
    mode: 'preset',
    config: DEFAULT_PRESET,
    events,
    allSeries: PRESET_SERIES,
    baselines: PRESET_BASELINES,
    calendar: PRESET_CALENDAR,
    injections: [],
    funnel: computeConvergenceFunnel(events),
    scenarioEnd: PRESET_DATA_END_MS,
  };
}

describe('Preset artifact parity (byte-for-byte with public/data)', () => {
  test('work orders match shipped work-orders.json bytes', () => {
    const ctx = presetContext();
    const workOrders = generateWorkOrders(ctx);
    expect(workOrders).toEqual(loadJson('work-orders.json'));
    expect(asBytes(workOrders)).toBe(loadText('work-orders.json'));
  });

  test('events match shipped events.json bytes after work-order linking', () => {
    const ctx = presetContext();
    const workOrders = generateWorkOrders(ctx);
    linkWorkOrdersToEvents(ctx.events, workOrders);
    expect(ctx.events).toEqual(loadJson('events.json'));
    expect(asBytes(ctx.events)).toBe(loadText('events.json'));
  });

  test('fleet summary matches shipped fleet-summary.json bytes', () => {
    const ctx = presetContext();
    const workOrders = generateWorkOrders(ctx);
    linkWorkOrdersToEvents(ctx.events, workOrders);
    const fleetSummary = generateFleetSummary(ctx);
    expect(fleetSummary).toEqual(loadJson('fleet-summary.json'));
    expect(asBytes(fleetSummary)).toBe(loadText('fleet-summary.json'));
  });

  test('data card matches shipped data-card.json bytes', () => {
    const ctx = presetContext();
    const dataCard = generateDataCard(ctx);
    expect(dataCard).toEqual(loadJson('data-card.json'));
    expect(asBytes(dataCard)).toBe(loadText('data-card.json'));
  });

  test('demo script matches shipped demo-script.json bytes', () => {
    const ctx = presetContext();
    const demoScript = generateDemoScript(ctx);
    expect(demoScript).toEqual(loadJson('demo-script.json'));
    expect(asBytes(demoScript)).toBe(loadText('demo-script.json'));
  });

  test('preset constants preserved: DATA_END_MS, availability 96.8, top-3 queue, confirmed+1, 8 injections, fixed script', () => {
    const ctx = presetContext();
    const workOrders = generateWorkOrders(ctx);
    linkWorkOrdersToEvents(ctx.events, workOrders);
    const fleetSummary = generateFleetSummary(ctx);
    const dataCard = generateDataCard(ctx);
    const demoScript = generateDemoScript(ctx);

    expect(PRESET_DATA_END_MS).toBe(Date.parse('2026-01-30T23:50:00Z'));
    expect(workOrders.map((wo) => wo.dueTime)).toEqual([
      '2026-02-06T23:50:00.000Z',
      '2026-02-06T23:50:00.000Z',
      '2026-02-06T23:50:00.000Z',
      '2026-02-06T23:50:00.000Z',
      '2026-02-13T23:50:00.000Z',
    ]);
    expect(workOrders.map((wo) => wo.aiDraftLabel)).toEqual(Array(5).fill('AI 草稿，需人工确认'));
    expect(fleetSummary.availability).toBe(96.8);
    expect(fleetSummary.workOrderCount).toBe(fleetSummary.confirmedAnomalies + 1);
    expect(fleetSummary.priorityQueue.map((entry) => entry.turbineId)).toEqual([
      'WT-03',
      'WT-07',
      'WT-05',
    ]);
    expect(dataCard.seed).toBe(20261213);
    expect(dataCard.injections).toHaveLength(8);
    expect(demoScript.steps.map((step) => step.route)).toEqual([
      '/',
      '/diagnosis/wt-03',
      '/work-order/wo-evt-04',
    ]);
    expect(demoScript.steps).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Generated fixtures
// ---------------------------------------------------------------------------

const GEN_START_MS = Date.parse('2026-01-30T00:00:00.000Z');
const SCENARIO_END = Date.parse('2026-01-30T23:50:00.000Z');
const DUE_CONFIRMED = '2026-02-06T23:50:00.000Z';
const DUE_P3 = '2026-02-13T23:50:00.000Z';

function isoAt(index: number): string {
  return new Date(GEN_START_MS + index * 10 * 60 * 1000).toISOString();
}

/** 10-interval synthetic series; ws=12 ⇒ powerCurve(ws) = 2000 kW. */
function makeSeries(
  turbineId: string,
  options: { ws?: number; p?: number; st?: Record<number, string> } = {}
): TurbineSeries {
  const n = 10;
  const ws = options.ws ?? 12;
  const p = options.p ?? 1000;
  const st = Array.from({ length: n }, (_, i) => options.st?.[i] ?? 'run');
  return {
    turbineId,
    t: Array.from({ length: n }, (_, i) => isoAt(i)),
    ws: Array(n).fill(ws),
    wd: Array(n).fill(225),
    p: Array(n).fill(p),
    pitch1: Array(n).fill(0),
    pitch2: Array(n).fill(0),
    pitch3: Array(n).fill(0),
    pmc1: Array(n).fill(2),
    pmc2: Array(n).fill(2),
    pmc3: Array(n).fill(2),
    nacelle_pos: Array(n).fill(225),
    gb_oil_t: Array(n).fill(45),
    gen_t: Array(n).fill(60),
    vib: Array(n).fill(1.5),
    amb_t: Array(n).fill(12),
    st,
  };
}

interface EventInit {
  eventId: string;
  classification: EventRecord['classification'];
  turbineId: string;
  ruleId: string;
  description: string;
  startIdx?: number;
  endIdx?: number;
  alarmCount?: number;
}

function makeEvent(init: EventInit): EventRecord {
  const alarmCount = init.alarmCount ?? 2;
  const rawAlarmIds = Array.from(
    { length: alarmCount },
    (_, i) => `ALM-${init.eventId}-${i + 1}`
  );
  return {
    eventId: init.eventId,
    classification: init.classification,
    turbineId: init.turbineId,
    startTime: isoAt(init.startIdx ?? 0),
    endTime: isoAt(init.endIdx ?? 2),
    raw_alarm_ids: rawAlarmIds,
    evidence: [...rawAlarmIds],
    work_order_id: null,
    rule_id: init.ruleId,
    rule_summary: `${init.ruleId} summary`,
    description: init.description,
  };
}

const GENERATED_INJECTIONS: Injection[] = [
  {
    id: 'inj-r1',
    archetype: 'R1',
    turbineId: 'WT-01',
    window: { startDay: 2, startHour: 3, endDay: 2, endHour: 5 },
    magnitude: { oilResidualC: 10, vibAddMmS: 2 },
  },
  {
    id: 'inj-r2',
    archetype: 'R2',
    turbineId: 'WT-02',
    window: { startDay: 3, startHour: 0, endDay: 3, endHour: 1 },
    magnitude: { asymDeg: 2.6, pmcRatio: 2.5 },
  },
  {
    id: 'inj-dq1',
    archetype: 'DQ1',
    turbineId: 'WT-03',
    window: { startDay: 4, startHour: 0, endDay: 4, endHour: 3 },
    magnitude: { frozenWdDeg: 210, nacelleOffsetDeg: 25 },
    excludeFromBaseline: true,
  },
  {
    id: 'inj-dq2',
    archetype: 'DQ2',
    turbineId: 'WT-04',
    window: { startDay: 5, startHour: 0, endDay: 5, endHour: 2 },
    magnitude: { gapLengths: [6, 6] },
  },
  {
    id: 'inj-xc1',
    archetype: 'XC1',
    turbineId: 'WT-05',
    window: { startDay: 6, startHour: 0, endDay: 6, endHour: 1 },
    magnitude: { capFraction: 0.6 },
  },
  {
    id: 'inj-mn1',
    archetype: 'MN1',
    turbineId: 'WT-06',
    window: { startDay: 7, startHour: 0, endDay: 7, endHour: 1 },
    magnitude: {},
  },
  {
    id: 'inj-ben1',
    archetype: 'BEN1',
    turbineId: 'WT-07',
    window: { startDay: 8, startHour: 0, endDay: 8, endHour: 1 },
    magnitude: { recipe: 'A1' },
  },
  {
    id: 'inj-r3',
    archetype: 'R3',
    turbineId: 'WT-08',
    window: { startDay: 9, startHour: 0, endDay: 9, endHour: 6 },
    magnitude: { biasDeg: 12, spikeDeg: 25 },
  },
];

const GENERATED_CONFIG: ScenarioConfig = {
  version: 1,
  seed: 424242,
  fleet: { turbines: 10, days: 30, intervalMin: 10, startDate: '2026-01-01T00:00:00Z' },
  injections: GENERATED_INJECTIONS,
};

/**
 * Availability grid: 90 run + 3 stop + 3 nodata counted, 2 maintenance +
 * 2 curtailment excluded ⇒ 100*90/96 = 93.75%.
 */
function makeGeneratedSeries(): TurbineSeries[] {
  return TURBINE_IDS.map((tid, index) => {
    const st: Record<number, string> = {};
    if (index === 3 || index === 4 || index === 5) st[8] = 'stop';
    if (index === 6 || index === 7 || index === 8) st[8] = 'nodata';
    if (index === 9) {
      st[7] = 'maintenance';
      st[8] = 'maintenance';
      st[9] = 'curtail';
    }
    if (index === 0) st[9] = 'curtail';
    if (tid === 'WT-01') return makeSeries(tid, { ws: 12, p: 1000, st });
    if (tid === 'WT-02') return makeSeries(tid, { ws: 12, p: 2000, st });
    return makeSeries(tid, { st });
  });
}

/**
 * Sample generated scenario: R1+R2 confirmed, DQ1×2, DQ2, XC1, MN1, BEN1.
 * R1 window covers intervals 0..2 (3 intervals × 1000 kW deficit).
 */
function makeGeneratedEvents(): EventRecord[] {
  return [
    makeEvent({
      eventId: 'EVT-01',
      classification: 'confirmed_anomaly',
      turbineId: 'WT-01',
      ruleId: 'R1',
      description: '齿轮箱油温残差异常',
      startIdx: 0,
      endIdx: 2,
      alarmCount: 3,
    }),
    makeEvent({
      eventId: 'EVT-02',
      classification: 'confirmed_anomaly',
      turbineId: 'WT-02',
      ruleId: 'R2',
      description: '变桨角不对称+电机电流异常',
      startIdx: 0,
      endIdx: 1,
    }),
    makeEvent({
      eventId: 'EVT-03',
      classification: 'data_quality',
      turbineId: 'WT-03',
      ruleId: 'DQ1',
      description: '传感器冻结（数据质量）',
      startIdx: 0,
      endIdx: 3,
    }),
    makeEvent({
      eventId: 'EVT-04',
      classification: 'data_quality',
      turbineId: 'WT-04',
      ruleId: 'DQ2',
      description: '通信中断（数据质量）',
      startIdx: 0,
      endIdx: 3,
    }),
    makeEvent({
      eventId: 'EVT-05',
      classification: 'external_constraint',
      turbineId: 'WT-05',
      ruleId: 'XC1',
      description: '电网限功率',
      startIdx: 0,
      endIdx: 1,
    }),
    makeEvent({
      eventId: 'EVT-06',
      classification: 'maintenance',
      turbineId: 'WT-06',
      ruleId: 'MN1',
      description: '计划维护窗口',
      startIdx: 0,
      endIdx: 1,
    }),
    makeEvent({
      eventId: 'EVT-07',
      classification: 'dismissed_benign',
      turbineId: 'WT-07',
      ruleId: 'BEN1',
      description: '短暂波动，无规则触发',
      startIdx: 0,
      endIdx: 1,
    }),
    makeEvent({
      eventId: 'EVT-08',
      classification: 'data_quality',
      turbineId: 'WT-08',
      ruleId: 'DQ1',
      description: '传感器冻结（数据质量）',
      startIdx: 0,
      endIdx: 3,
    }),
  ];
}

function generatedContext(
  events: EventRecord[],
  allSeries: TurbineSeries[],
  config: ScenarioConfig = GENERATED_CONFIG
): ArtifactContext {
  return {
    mode: 'generated',
    config,
    events,
    allSeries,
    baselines: [],
    calendar: [],
    injections: 'injections' in config ? config.injections : [],
    funnel: computeConvergenceFunnel(events),
    scenarioEnd: SCENARIO_END,
  };
}

function actionsOf(workOrder: WorkOrder): string {
  return workOrder.inspectionSteps.map((step) => step.action).join(' ');
}

describe('Generated work orders (ruleId templates, never Chinese prose)', () => {
  const ctx = generatedContext(makeGeneratedEvents(), makeGeneratedSeries());
  const workOrders = generateWorkOrders(ctx);

  test('fixture config is a valid custom scenario config', () => {
    const result = validateScenarioConfig(GENERATED_CONFIG);
    expect(result.ok).toBe(true);
  });

  test('R1/R2 map to component/priority with per-rule steps and +7d due date', () => {
    const r1 = workOrders.find((wo) => wo.workOrderId === 'WO-EVT-01');
    expect(r1).toBeDefined();
    expect(r1!.component).toBe('齿轮箱');
    expect(r1!.priority).toBe('P1');
    expect(r1!.inspectionSteps).toHaveLength(4);
    expect(actionsOf(r1!)).toContain('油样分析');
    expect(r1!.tools).toContain('油样瓶');
    expect(r1!.dueTime).toBe(DUE_CONFIRMED);
    expect(r1!.aiDraftLabel).toBe(GENERATED_DRAFT_LABEL);
    expect(r1!.symptom).toBe('齿轮箱油温残差异常');

    const r2 = workOrders.find((wo) => wo.workOrderId === 'WO-EVT-02');
    expect(r2).toBeDefined();
    expect(r2!.component).toBe('变桨系统');
    expect(r2!.priority).toBe('P1');
    expect(actionsOf(r2!)).toContain('变桨');
    expect(actionsOf(r2!)).toContain('编码器');
    expect(actionsOf(r2!)).toContain('电流');
    expect(r2!.dueTime).toBe(DUE_CONFIRMED);
    expect(r2!.aiDraftLabel).toBe(GENERATED_DRAFT_LABEL);
  });

  test('every DQ1 event generalizes to its own P3 sensor work order (+14d due date)', () => {
    const dq1Events = ctx.events.filter((e) => e.rule_id === 'DQ1');
    expect(dq1Events).toHaveLength(2);
    for (const evt of dq1Events) {
      const wo = workOrders.find((order) => order.workOrderId === `WO-${evt.eventId}-DQ`);
      expect(wo).toBeDefined();
      expect(wo!.priority).toBe('P3');
      expect(wo!.component).toBe('传感器');
      expect(wo!.turbineId).toBe(evt.turbineId);
      expect(wo!.dueTime).toBe(DUE_P3);
      expect(wo!.aiDraftLabel).toBe(GENERATED_DRAFT_LABEL);
      expect(actionsOf(wo!)).toContain('检查风向标');
      expect(actionsOf(wo!)).toContain('清洁/除冰');
      expect(actionsOf(wo!)).toContain('校准');
    }
  });

  test('DQ2/XC1/MN1/BEN1 produce no fault work order', () => {
    const noWoEventIds = ['EVT-04', 'EVT-05', 'EVT-06', 'EVT-07'];
    for (const eventId of noWoEventIds) {
      expect(workOrders.some((wo) => wo.workOrderId.includes(eventId))).toBe(false);
    }
    expect(workOrders).toHaveLength(4); // 2 confirmed + 2 DQ1 P3
  });

  test('linkWorkOrdersToEvents links confirmed events only', () => {
    const events = makeGeneratedEvents();
    const orders = generateWorkOrders(generatedContext(events, makeGeneratedSeries()));
    const linked = linkWorkOrdersToEvents(events, orders);
    expect(linked.find((e) => e.eventId === 'EVT-01')!.work_order_id).toBe('WO-EVT-01');
    expect(linked.find((e) => e.eventId === 'EVT-02')!.work_order_id).toBe('WO-EVT-02');
    for (const eventId of ['EVT-03', 'EVT-04', 'EVT-05', 'EVT-06', 'EVT-07', 'EVT-08']) {
      expect(linked.find((e) => e.eventId === eventId)!.work_order_id).toBeNull();
    }
  });

  test('generated R4 never uses the prose fallback (component, no oil-sample steps)', () => {
    // Adversarial: the description contains the R1 prose keywords, the rule id
    // is R4 — the map must win and no prose branch may fire.
    const events = [
      makeEvent({
        eventId: 'EVT-10',
        classification: 'confirmed_anomaly',
        turbineId: 'WT-01',
        ruleId: 'R4',
        description: '齿轮箱油温残差异常',
        startIdx: 0,
        endIdx: 2,
      }),
    ];
    const orders = generateWorkOrders(generatedContext(events, makeGeneratedSeries()));
    expect(orders).toHaveLength(1);
    const r4 = orders[0];
    expect(r4.component).toBe('功率曲线');
    expect(r4.component).not.toBe('发电机');
    expect(r4.priority).toBe('P2');
    const allText = `${actionsOf(r4)} ${r4.tools.join(' ')} ${r4.spareParts.join(' ')}`;
    expect(allText).not.toContain('油样');
    expect(actionsOf(r4)).toContain('功率曲线');
    expect(actionsOf(r4)).toContain('风速');
    expect(actionsOf(r4)).toContain('限功率');
  });

  test('generated R1 maps from ruleId even without prose keywords', () => {
    const events = [
      makeEvent({
        eventId: 'EVT-11',
        classification: 'confirmed_anomaly',
        turbineId: 'WT-02',
        ruleId: 'R1',
        description: '自定义描述，无关键词',
        startIdx: 0,
        endIdx: 2,
      }),
    ];
    const orders = generateWorkOrders(generatedContext(events, makeGeneratedSeries()));
    expect(orders[0].component).toBe('齿轮箱');
    expect(orders[0].priority).toBe('P1');
    expect(orders[0].symptom).toBe('自定义描述，无关键词');
  });
});

describe('Generated fleet summary', () => {
  const events = makeGeneratedEvents();
  const ctx = generatedContext(events, makeGeneratedSeries());
  const summary = generateFleetSummary(ctx);

  test('availability = 100*run/(run+stop+nodata) excluding maintenance/curtailment', () => {
    // 90 run + 3 stop + 3 nodata counted; 2 maintenance + 2 curtail excluded.
    expect(summary.availability).toBeCloseTo(93.75, 10);
  });

  test('lost energy sums confirmed event windows: max(0, powerCurve(ws)-p)*(10/60)/1000', () => {
    // EVT-01: 3 intervals × (2000-1000) kW × (10/60) h / 1000 = 0.5 MWh
    const expected = (3 * (powerCurve(12) - 1000) * (10 / 60)) / 1000;
    expect(expected).toBeCloseTo(0.5, 10);
    expect(summary.estimatedLostEnergyMWh).toBeCloseTo(expected, 10);
    expect(Number.isFinite(summary.estimatedLostEnergyMWh)).toBe(true);
  });

  test('top-3 priority queue is computed from lost energy', () => {
    expect(summary.priorityQueue.length).toBeLessThanOrEqual(3);
    expect(summary.priorityQueue[0].turbineId).toBe('WT-01');
    expect(summary.priorityQueue[0].lostEnergyMWh).toBeCloseTo(0.5, 10);
    expect(summary.priorityQueue[0].reason).toBe('齿轮箱油温残差异常');
    expect(summary.priorityQueue[1].turbineId).toBe('WT-02');
    expect(summary.priorityQueue[1].lostEnergyMWh).toBe(0);
  });

  test('work order count = confirmed + DQ1 sensor inspections; funnel matches events', () => {
    expect(summary.confirmedAnomalies).toBe(2);
    expect(summary.workOrderCount).toBe(4);
    expect(summary.convergenceFunnel).toEqual({
      rawAlarms: 17,
      events: 8,
      nonBenign: 7,
      confirmed: 2,
    });
  });

  test('zero confirmed: no NaN anywhere, zero lost energy, empty queue', () => {
    const zeroEvents = [
      makeEvent({
        eventId: 'EVT-20',
        classification: 'data_quality',
        turbineId: 'WT-04',
        ruleId: 'DQ2',
        description: '通信中断（数据质量）',
      }),
      makeEvent({
        eventId: 'EVT-21',
        classification: 'dismissed_benign',
        turbineId: 'WT-07',
        ruleId: 'BEN1',
        description: '短暂波动，无规则触发',
      }),
    ];
    const zeroSummary = generateFleetSummary(
      generatedContext(zeroEvents, makeGeneratedSeries())
    );
    expect(zeroSummary.confirmedAnomalies).toBe(0);
    expect(zeroSummary.estimatedLostEnergyMWh).toBe(0);
    expect(zeroSummary.priorityQueue).toEqual([]);
    expect(zeroSummary.workOrderCount).toBe(0);
    expect(Number.isFinite(zeroSummary.availability)).toBe(true);
    expect(generateWorkOrders(generatedContext(zeroEvents, makeGeneratedSeries()))).toEqual([]);

    // Degenerate inputs must not produce NaN either.
    const emptySummary = generateFleetSummary(generatedContext([], []));
    expect(emptySummary.availability).toBe(0);
    expect(emptySummary.estimatedLostEnergyMWh).toBe(0);
    expect(Number.isNaN(emptySummary.availability)).toBe(false);
    expect(Number.isNaN(emptySummary.estimatedLostEnergyMWh)).toBe(false);
  });
});

describe('Generated data card', () => {
  const events = makeGeneratedEvents();
  const ctx = generatedContext(events, makeGeneratedSeries());
  const dataCard = generateDataCard(ctx);

  test('seed/coverage/funnel/llmRole derived from config and events with exact precision', () => {
    expect(dataCard.seed).toBe(424242);
    expect(dataCard.coverage).toEqual({
      turbines: 10,
      days: 30,
      intervalMin: 10,
      intervalsPerTurbine: 4320,
      totalTimestamps: 43200,
    });
    expect(dataCard.funnel).toEqual({
      rawAlarms: 17,
      events: 8,
      nonBenign: 7,
      confirmed: 2,
    });
    expect(dataCard.windRegime).toContain('424242');
    expect(dataCard.baselineMethod).toContain('8 个注入窗口');
    expect(dataCard.llmRole).toContain('不调用大模型');
    expect(dataCard.noAccuracyClaims).toBe(true);
  });

  test('injection rows derive from config windows/magnitudes with exact ISO boundaries', () => {
    expect(dataCard.injections).toHaveLength(8);
    expect(dataCard.injections[0]).toEqual({
      turbineId: 'WT-01',
      faultType: '齿轮箱过热',
      startTime: '2026-01-02T03:00:00.000Z',
      endTime: '2026-01-02T04:50:00.000Z',
      description: '齿轮箱油温残差 +10°C，振动 +2 mm/s',
    });
    expect(dataCard.injections[3].description).toBe('通信中断 2 段，共 12 个间隔');
    expect(dataCard.injections[4].description).toBe('限功率 60%');
    expect(dataCard.injections[6]).toEqual({
      turbineId: 'WT-07',
      faultType: '良性波动',
      startTime: '2026-01-08T00:00:00.000Z',
      endTime: '2026-01-08T00:50:00.000Z',
      description: '良性波动注入（A1）',
    });
  });
});

describe('Generated demo script', () => {
  test('derived from the top confirmed turbine and work order', () => {
    const ctx = generatedContext(makeGeneratedEvents(), makeGeneratedSeries());
    const script = generateDemoScript(ctx);
    expect(script.steps).toHaveLength(3);
    expect(script.steps.map((step) => step.route)).toEqual([
      '/',
      '/diagnosis/wt-01',
      '/work-order/wo-evt-01',
    ]);
    expect(script.steps[0].description).toContain('2 个确认异常');
    expect(script.steps[1].description).toContain('WT-01');
  });

  test('zero confirmed still yields three valid steps', () => {
    const zeroEvents = [
      makeEvent({
        eventId: 'EVT-21',
        classification: 'dismissed_benign',
        turbineId: 'WT-07',
        ruleId: 'BEN1',
        description: '短暂波动，无规则触发',
      }),
    ];
    const script = generateDemoScript(generatedContext(zeroEvents, makeGeneratedSeries()));
    expect(script.steps).toHaveLength(3);
    for (const step of script.steps) {
      expect(step.route.startsWith('/')).toBe(true);
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.description.length).toBeGreaterThan(0);
    }
    expect(script.steps[0].description).toContain('0 个确认异常');
    expect(script.steps[1].route).toBe('/data-model');
    expect(script.steps[2].route).toBe('/scenario-lab');
  });
});
