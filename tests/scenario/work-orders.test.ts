/**
 * tests/scenario/work-orders.test.ts — work-order page contract (Todo 10).
 *
 * The work-order page resolves the active scenario's orders through
 * `resolveWorkOrder` (full ids + short aliases) and falls back to the
 * active first work order — or the scenario lab when the scenario has none —
 * never the hardcoded preset wo-03. Generated orders come from the Todo 3
 * rule templates: the R2 pitch order carries pitch-specific steps/tools with
 * no oil sample, the 规则模板生成 label, and due dates relative to the
 * scenario end; every DQ1 event generalizes to its own P3 sensor order; a
 * zero-confirmed scenario degrades to an honest empty state without
 * crashing; and the preset orders stay byte-equal to the shipped file.
 *
 * This file only reads public/data — it never writes it.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { WorkOrder } from '../../src/domain/types';
import { validateWorkOrders } from '../../src/data/schema';
import { DEFAULT_PRESET } from '../../src/scenario/preset';
import { generateScenario } from '../../src/scenario/generate';
import { GENERATED_DRAFT_LABEL } from '../../src/scenario/artifacts';
import type { ScenarioBundle } from '../../src/scenario/generate';
import type { CustomScenarioConfig } from '../../src/scenario/config';
import {
  resolveWorkOrder,
  workOrderEmptyState,
} from '../../src/pages/work-order/work-order-content';

const ROOT = join(__dirname, '../..');
const DATA_DIR = join(ROOT, 'public', 'data');

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(join(DATA_DIR, relPath), 'utf-8')) as T;
}

const FLEET = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

// R2 (pitch) and DQ1 (frozen vane) on the SAME turbine WT-05 in
// non-overlapping known-good windows — the R2 event confirms (EVT-02), the
// DQ1 event classifies as data_quality (EVT-01), and both orders exist.
const R2_DQ1_WT05_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-r2',
      archetype: 'R2',
      turbineId: 'WT-05',
      window: { startDay: 6, startHour: 10, endDay: 6, endHour: 11 },
      magnitude: { asymDeg: 3, pmcRatio: 2.5 },
    },
    {
      id: 'inj-dq1',
      archetype: 'DQ1',
      turbineId: 'WT-05',
      window: { startDay: 9, startHour: 6, endDay: 9, endHour: 9 },
      magnitude: { frozenWdDeg: 200, nacelleOffsetDeg: 25 },
    },
  ],
};

const ZERO_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 7,
  fleet: { ...FLEET },
  injections: [],
};

const PRESET_ORDERS = loadJson<WorkOrder[]>('work-orders.json');
const GENERATED_BUNDLE = generateScenario(R2_DQ1_WT05_CONFIG);
const ZERO_BUNDLE = generateScenario(ZERO_CONFIG);

function scenarioEndMs(bundle: ScenarioBundle): number {
  const last = bundle.scada[0].t[bundle.scada[0].t.length - 1];
  return Date.parse(last);
}

function actionsOf(order: WorkOrder): string {
  return order.inspectionSteps.map((step) => step.action).join(' ');
}

// ---------------------------------------------------------------------------
// resolveWorkOrder — full ids and short aliases over the active orders
// ---------------------------------------------------------------------------

describe('resolveWorkOrder — full ids and short aliases', () => {
  test('full work-order ids resolve case-insensitively', () => {
    expect(resolveWorkOrder(PRESET_ORDERS, 'WO-EVT-04')?.workOrderId).toBe('WO-EVT-04');
    expect(resolveWorkOrder(PRESET_ORDERS, 'wo-evt-04')?.workOrderId).toBe('WO-EVT-04');
    expect(resolveWorkOrder(PRESET_ORDERS, ' wo-evt-07 ')?.workOrderId).toBe('WO-EVT-07');
  });

  test('short aliases resolve the turbine\u2019s non-P3 order', () => {
    expect(resolveWorkOrder(PRESET_ORDERS, '03')?.workOrderId).toBe('WO-EVT-04');
    expect(resolveWorkOrder(PRESET_ORDERS, '3')?.workOrderId).toBe('WO-EVT-04');
    expect(resolveWorkOrder(PRESET_ORDERS, 'wo-03')?.workOrderId).toBe('WO-EVT-04');
    expect(resolveWorkOrder(PRESET_ORDERS, 'wt-03')?.workOrderId).toBe('WO-EVT-04');
    expect(resolveWorkOrder(PRESET_ORDERS, '07')?.workOrderId).toBe('WO-EVT-09');
    expect(resolveWorkOrder(PRESET_ORDERS, '09')?.workOrderId).toBe('WO-EVT-12');
  });

  test('a turbine whose only order is P3 falls back to that P3 order', () => {
    expect(resolveWorkOrder(PRESET_ORDERS, '02')?.workOrderId).toBe('WO-WT02-DQ');
    expect(resolveWorkOrder(PRESET_ORDERS, '02')?.priority).toBe('P3');
  });

  test('unresolvable route ids and empty order lists return undefined', () => {
    expect(resolveWorkOrder(PRESET_ORDERS, 'nope')).toBeUndefined();
    expect(resolveWorkOrder(PRESET_ORDERS, '')).toBeUndefined();
    expect(resolveWorkOrder([], '03')).toBeUndefined();
  });

  test('generated orders resolve by full id and by the same aliases', () => {
    const bundle = GENERATED_BUNDLE;
    const r2Event = bundle.events.find((event) => event.rule_id === 'R2')!;
    const byFullId = resolveWorkOrder(bundle.workOrders, `wo-${r2Event.eventId.toLowerCase()}`);
    expect(byFullId?.workOrderId).toBe(`WO-${r2Event.eventId}`);
    // WT-05 has the confirmed R2 order plus the P3 sensor order; non-P3 wins.
    expect(resolveWorkOrder(bundle.workOrders, '05')?.workOrderId).toBe(`WO-${r2Event.eventId}`);
  });
});

// ---------------------------------------------------------------------------
// Empty-state fallback — active first work order or the scenario lab
// ---------------------------------------------------------------------------

describe('work-order empty state — active first order, never hardcoded wo-03', () => {
  test('with orders present the fallback offers the first order of the active scenario', () => {
    const fallback = workOrderEmptyState(PRESET_ORDERS, 'zz-unknown');
    expect(fallback.path).toBe('/work-order/wo-evt-04');
    expect(fallback.label).toBe('打开 WT-03 草稿');
    expect(fallback.description).toContain('无法将 zz-unknown 映射到工单');
    expect(fallback.description).toContain('/work-order/wo-evt-04');
    expect(fallback.description).not.toContain('wo-03');
  });

  test('a zero-order scenario falls back to the scenario lab with honest copy', () => {
    const fallback = workOrderEmptyState(ZERO_BUNDLE.workOrders, 'wo-03');
    expect(fallback.path).toBe('/scenario-lab');
    expect(fallback.label).toBe('打开场景实验');
    expect(fallback.description).toContain('当前场景没有确认异常');
  });
});

// ---------------------------------------------------------------------------
// Generated R2 work order — pitch template, no oil sample, template label
// ---------------------------------------------------------------------------

describe('generated R2 WT-05 work order — pitch template, no oil sample', () => {
  const bundle = GENERATED_BUNDLE;
  const r2Event = bundle.events.find((event) => event.rule_id === 'R2')!;

  test('the R2 injection on WT-05 confirms and produces exactly one P1 pitch order', () => {
    expect(r2Event.classification).toBe('confirmed_anomaly');
    expect(r2Event.turbineId).toBe('WT-05');
    const order = bundle.workOrders.find((wo) => wo.workOrderId === `WO-${r2Event.eventId}`);
    expect(order).toBeDefined();
    expect(order!.priority).toBe('P1');
    expect(order!.component).toBe('变桨系统');
    expect(order!.status).toBe('draft');
    expect(r2Event.work_order_id).toBe(`WO-${r2Event.eventId}`);
  });

  test('steps/tools/parts are pitch-specific and carry no oil-sample template', () => {
    const order = bundle.workOrders.find((wo) => wo.workOrderId === `WO-${r2Event.eventId}`)!;
    const actions = actionsOf(order);
    expect(actions).toContain('变桨角');
    expect(actions).toContain('电机电流');
    expect(actions).toContain('编码器');
    expect(order.tools).toContain('钳形电流表');
    const allText = `${actions} ${order.tools.join(' ')} ${order.spareParts.join(' ')}`;
    expect(allText).not.toContain('油样');
    // PartsAndTools / SafetyChecklist render from data: arrays are populated.
    expect(order.tools.length).toBeGreaterThan(0);
    expect(order.spareParts.length).toBeGreaterThan(0);
    expect(order.safetyNotes.length).toBeGreaterThan(0);
    expect(order.estimatedDowntime.length).toBeGreaterThan(0);
  });

  test('label is the rule-template label and the due date is scenario end + 7d', () => {
    const order = bundle.workOrders.find((wo) => wo.workOrderId === `WO-${r2Event.eventId}`)!;
    expect(order.aiDraftLabel).toBe('规则模板生成，需人工确认');
    expect(order.aiDraftLabel).toBe(GENERATED_DRAFT_LABEL);
    expect(Date.parse(order.dueTime)).toBe(scenarioEndMs(bundle) + 7 * DAY_MS);
  });
});

// ---------------------------------------------------------------------------
// P3 generalization — every DQ1 event gets its own +14d P3 sensor order
// ---------------------------------------------------------------------------

describe('P3 sensor generalization for DQ1 events', () => {
  test('the DQ1 event on WT-05 yields its own P3 sensor order at scenario end + 14d', () => {
    const bundle = GENERATED_BUNDLE;
    const dq1Event = bundle.events.find((event) => event.rule_id === 'DQ1')!;
    expect(dq1Event.classification).toBe('data_quality');

    const order = bundle.workOrders.find((wo) => wo.workOrderId === `WO-${dq1Event.eventId}-DQ`);
    expect(order).toBeDefined();
    expect(order!.priority).toBe('P3');
    expect(order!.component).toBe('传感器');
    expect(order!.turbineId).toBe('WT-05');
    expect(order!.aiDraftLabel).toBe(GENERATED_DRAFT_LABEL);
    expect(Date.parse(order!.dueTime)).toBe(scenarioEndMs(bundle) + 14 * DAY_MS);
    const actions = actionsOf(order!);
    expect(actions).toContain('检查风向标');
    expect(actions).toContain('清洁/除冰');
    expect(actions).toContain('校准');
    // Sensor inspections are not linked to the DQ1 event as a fault order.
    expect(dq1Event.work_order_id).toBeNull();
    // 2 orders total: one confirmed R2 + one P3 sensor inspection.
    expect(bundle.workOrders).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Zero-confirmed — honest empty state, no crash
// ---------------------------------------------------------------------------

describe('zero-confirmed scenario — empty work-order state without crash', () => {
  test('zero injections yield zero events, zero orders and a valid schema', () => {
    const bundle = ZERO_BUNDLE;
    expect(bundle.events).toEqual([]);
    expect(bundle.workOrders).toEqual([]);
    expect(() => validateWorkOrders(bundle.workOrders)).not.toThrow();
  });

  test('the resolver and the empty state degrade cleanly', () => {
    const bundle = ZERO_BUNDLE;
    expect(resolveWorkOrder(bundle.workOrders, 'wo-03')).toBeUndefined();
    expect(resolveWorkOrder(bundle.workOrders, '03')).toBeUndefined();
    const fallback = workOrderEmptyState(bundle.workOrders, 'wo-anything');
    expect(fallback.path).toBe('/scenario-lab');
    expect(fallback.description).toContain('没有确认异常');
  });
});

// ---------------------------------------------------------------------------
// Preset parity through the provider path
// ---------------------------------------------------------------------------

describe('preset work orders unchanged', () => {
  test('generateScenario(DEFAULT_PRESET).workOrders equals the shipped file', () => {
    const preset = generateScenario(DEFAULT_PRESET);
    expect(preset.mode).toBe('preset');
    expect(preset.workOrders).toEqual(loadJson<WorkOrder[]>('work-orders.json'));
    expect(preset.workOrders.every((wo) => wo.aiDraftLabel === 'AI 草稿，需人工确认')).toBe(true);
    // The preset due dates remain anchored to the preset DATA_END_MS.
    expect(preset.workOrders.map((wo) => wo.dueTime).sort()).toEqual(
      ['2026-02-06T23:50:00.000Z', '2026-02-06T23:50:00.000Z', '2026-02-06T23:50:00.000Z', '2026-02-06T23:50:00.000Z', '2026-02-13T23:50:00.000Z']
    );
  });
});
