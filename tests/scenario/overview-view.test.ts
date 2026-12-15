/**
 * tests/scenario/overview-view.test.ts — fleet overview view-model contract
 * (Todo 8).
 *
 * buildOverviewViewModel centralizes every mode-dependent string of the fleet
 * overview page. These tests pin:
 *   - the preset view model equals the page's current curated strings and
 *     order: header 218/4 + WT-03/WT-07/WT-09, KPI 96.8/4/2.3/4 with the
 *     WT-02 P3 note (2.3 from the page values 0.8+0.7+0.5+0.3, not the
 *     fleet-summary 2.4), queue order WT-03→WT-07→WT-09→WT-05 with the
 *     查看证据链 primary CTA, funnel stage copy, the 4-item data-quality
 *     banner, the 4-item not-today list and the 218/14 alarm-trend subtitle —
 *     built both from the generateScenario preset bundle and from the shipped
 *     public/data JSONs;
 *   - generated view models reflect their bundle's counts and turbine ids,
 *     label availability/lost energy 合成估算 and contain no hardcoded
 *     WT-03/218/14/4 literals;
 *   - zero confirmed events produce the empty queue, no primary action and
 *     clear empty-state copy;
 *   - the P3 note, the data-quality banner and the not-today list derive
 *     dynamically from the generated work orders and events.
 *
 * This file only reads public/data — it never writes it.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { generateScenario } from '../../src/scenario/generate';
import type { ScenarioBundle } from '../../src/scenario/generate';
import { DEFAULT_PRESET } from '../../src/scenario/preset';
import { buildOverviewViewModel } from '../../src/scenario/overview-view';
import type { OverviewDataInput, OverviewViewModel } from '../../src/scenario/overview-view';
import type { CustomScenarioConfig } from '../../src/scenario/config';
import { validateEvents, validateFleetSummary, validateWorkOrders } from '../../src/data/schema';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DATA_DIR = join(__dirname, '..', '..', 'public', 'data');

const FLEET = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

// R1 on WT-05 only — the plan's generated happy path: a confirmed anomaly on
// a non-WT-03 turbine (known-good window/magnitude from the archetype
// injector fixtures in tests/scenario/archetypes.test.ts).
const R1_WT05_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-r1',
      archetype: 'R1',
      turbineId: 'WT-05',
      window: { startDay: 5, startHour: 10, endDay: 5, endHour: 12 },
      magnitude: { oilResidualC: 11, vibAddMmS: 2 },
    },
  ],
};

// R1 (P1) + R3 (P2) confirmed on two turbines, plus one event of each
// non-fault rule: exercises the generated queue ranking, the dynamic banner,
// the not-today templates and the P3 note at once. All windows are on
// distinct turbines, so no overlap validation applies.
const COMBO_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-r1',
      archetype: 'R1',
      turbineId: 'WT-05',
      window: { startDay: 5, startHour: 10, endDay: 5, endHour: 12 },
      magnitude: { oilResidualC: 11, vibAddMmS: 2 },
    },
    {
      id: 'inj-r3',
      archetype: 'R3',
      turbineId: 'WT-04',
      window: { startDay: 15, startHour: 0, endDay: 15, endHour: 6 },
      magnitude: { biasDeg: 13, spikeDeg: 26 },
    },
    {
      id: 'inj-dq1',
      archetype: 'DQ1',
      turbineId: 'WT-02',
      window: { startDay: 9, startHour: 6, endDay: 9, endHour: 9 },
      magnitude: { frozenWdDeg: 200, nacelleOffsetDeg: 25 },
    },
    {
      id: 'inj-dq2',
      archetype: 'DQ2',
      turbineId: 'WT-06',
      window: { startDay: 10, startHour: 0, endDay: 10, endHour: 3 },
      magnitude: { gapLengths: [6, 8] },
    },
    {
      id: 'inj-xc1',
      archetype: 'XC1',
      turbineId: 'WT-08',
      window: { startDay: 9, startHour: 13, endDay: 9, endHour: 14 },
      magnitude: { capFraction: 0.6 },
    },
    {
      id: 'inj-mn1',
      archetype: 'MN1',
      turbineId: 'WT-01',
      window: { startDay: 12, startHour: 8, endDay: 12, endHour: 9 },
      magnitude: {},
    },
  ],
};

// Zero injections: no alarms, no events — the zero-confirmed empty-state path.
const ZERO_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [],
};

// One generation per fixture, shared across the checks below.
const PRESET_BUNDLE = generateScenario(DEFAULT_PRESET);
const R1_WT05_BUNDLE = generateScenario(R1_WT05_CONFIG);
const COMBO_BUNDLE = generateScenario(COMBO_CONFIG);
const ZERO_BUNDLE = generateScenario(ZERO_CONFIG);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function overviewOf(bundle: ScenarioBundle): OverviewViewModel {
  return buildOverviewViewModel({
    mode: bundle.mode,
    data: {
      summary: bundle.fleetSummary,
      events: bundle.events,
      workOrders: bundle.workOrders,
    },
  });
}

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(join(DATA_DIR, relPath), 'utf-8')) as T;
}

function nonFaultOf(bundle: ScenarioBundle) {
  return bundle.events.filter(
    (event) =>
      event.classification === 'data_quality' ||
      event.classification === 'external_constraint' ||
      event.classification === 'maintenance',
  );
}

// ---------------------------------------------------------------------------
// Preset: the view model equals the page's current curated copy
// ---------------------------------------------------------------------------

describe('preset overview view model — current page copy, pinned', () => {
  test('header keeps the 218/4 narrative with WT-03/WT-07/WT-09', () => {
    const vm = overviewOf(PRESET_BUNDLE);
    expect(vm.header.description).toBe(
      '218 条原始报警已收敛为 4 个确认异常。先看 WT-03、WT-07、WT-09；传感器、通信、限功率与计划维护不当作设备故障。',
    );
  });

  test('KPIs keep 96.8 / 4 / 2.3 / 4 with the WT-02 P3 note (page values, not the fleet-summary 2.4)', () => {
    const vm = overviewOf(PRESET_BUNDLE);
    expect(vm.kpis.availability.value).toBe(96.8);
    expect(vm.kpis.availability.description).toBe('当前 10 台机组的合成运行统计');
    expect(vm.kpis.confirmedAnomalies.value).toBe(4);
    expect(vm.kpis.confirmedAnomalies.description).toBe('规则与证据同时确认，不含良性报警');
    expect(vm.kpis.lostEnergy.value.toFixed(1)).toBe('2.3');
    // The 2.4 estimate stays inside the shipped artifact; the page keeps 2.3.
    expect(PRESET_BUNDLE.fleetSummary.estimatedLostEnergyMWh).not.toBe(vm.kpis.lostEnergy.value);
    expect(vm.kpis.lostEnergy.description).toBe('仅汇总今日 4 个确认异常');
    expect(vm.kpis.confirmedWorkOrders.value).toBe(4);
    expect(vm.kpis.confirmedWorkOrders.description).toBe('每个确认异常对应一张工单');
    expect(vm.kpis.p3Note).toBe(
      '另有 WT-02 的 P3 传感器检查行动；它属于数据质量处置，不计入上述 4 张确认异常工单。',
    );
  });

  test('queue keeps the curated order, lost energies, stage copy and primary CTA', () => {
    const vm = overviewOf(PRESET_BUNDLE);
    expect(vm.queue.priorityOrder).toEqual(['WT-03', 'WT-07', 'WT-09', 'WT-05']);
    expect(vm.queue.lostEnergyByTurbine).toEqual({
      'WT-03': 0.8,
      'WT-07': 0.7,
      'WT-09': 0.5,
      'WT-05': 0.3,
    });
    expect(vm.queue.primaryAction).toEqual({ turbineId: 'WT-03', text: '查看 WT-03 证据链' });
    expect(vm.queue.stageDescriptions.raw).toBe(
      '218 条原始报警 ID，按机组处置优先级排列；每条都可回到所属机组。',
    );
    expect(vm.queue.stageDescriptions.events).toBe('14 个归并事件，包含 6 个已排除的良性事件。');
    expect(vm.queue.stageDescriptions.nonBenign).toBe(
      '8 个非良性事件，包含确认异常、数据质量、外部约束与计划维护。',
    );
    expect(vm.queue.stageDescriptions.confirmed).toBe(
      '4 个确认异常按处置优先级排列；WT-03、WT-07、WT-09 优先，WT-05 第四。',
    );
    expect(vm.queue.emptyDescription).toBe('清除筛选后可查看全部 14 个归并事件。');
  });

  test('data-quality banner keeps the 4 curated items in display order', () => {
    const vm = overviewOf(PRESET_BUNDLE);
    expect(vm.dataQualityBanner.intro).toBe('4 项已分流，不计入设备故障；每一项仍有明确下一步。');
    expect(vm.dataQualityBanner.items).toEqual([
      {
        eventId: 'EVT-02',
        turbineId: 'WT-02',
        status: 'frozen_sensor',
        label: '风向传感器冻结',
        action: 'P3 传感器检查 · 不计入确认异常工单',
      },
      {
        eventId: 'EVT-08',
        turbineId: 'WT-06',
        status: 'communication_gap',
        label: '通信中断',
        action: '先恢复遥测 · 没有数据，不做故障推断',
      },
      {
        eventId: 'EVT-11',
        turbineId: 'WT-08',
        status: 'curtailment',
        label: '电网限功率',
        action: '外部约束 · 不生成设备故障工单',
      },
      {
        eventId: 'EVT-01',
        turbineId: 'WT-01',
        status: 'maintenance',
        label: '计划维护',
        action: '按计划执行 · 不生成设备故障工单',
      },
    ]);
  });

  test('not-today list keeps the 4 curated explanations', () => {
    const vm = overviewOf(PRESET_BUNDLE);
    expect(vm.notTodayList.items).toEqual([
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
    ]);
  });

  test('alarm trend keeps the 218/14 subtitle and the January aria label', () => {
    const vm = overviewOf(PRESET_BUNDLE);
    expect(vm.alarmTrend.subtitle).toBe(
      '按事件开始日归集 218 条原始报警与 14 个事件；不是逐条报警时间序列。',
    );
    expect(vm.alarmTrend.ariaLabel).toBe('一月份原始报警与归并事件趋势，按事件开始日统计');
  });

  test('demo step keeps the guided-tour copy and the WT-03 target', () => {
    const vm = overviewOf(PRESET_BUNDLE);
    expect(vm.demoStep).toEqual({
      title: '1/3 全场收敛',
      description: '先从 218 条报警找到今天真正需要处理的 4 台机组。',
      to: '/diagnosis/wt-03?demo=1',
      cta: '下一步：证据链',
    });
  });

  test('view model built from the shipped public/data JSONs is identical', () => {
    const shipped = buildOverviewViewModel({
      mode: 'preset',
      data: {
        summary: validateFleetSummary(loadJson('fleet-summary.json')),
        events: validateEvents(loadJson('events.json')),
        workOrders: validateWorkOrders(loadJson('work-orders.json')),
      } satisfies OverviewDataInput,
    });
    expect(shipped).toEqual(overviewOf(PRESET_BUNDLE));
  });
});

// ---------------------------------------------------------------------------
// Generated: the view model reflects its bundle
// ---------------------------------------------------------------------------

describe('generated overview view model — R1 on WT-05, nothing else', () => {
  test('fixture preconditions hold (one confirmed on WT-05, no non-fault events)', () => {
    expect(R1_WT05_BUNDLE.mode).toBe('generated');
    expect(R1_WT05_BUNDLE.fleetSummary.convergenceFunnel.confirmed).toBe(1);
    expect(R1_WT05_BUNDLE.events.filter((event) => event.turbineId === 'WT-03')).toHaveLength(0);
    expect(nonFaultOf(R1_WT05_BUNDLE)).toHaveLength(0);
  });

  test('header/KPI/queue reflect the bundle counts and the confirmed turbine, labelled 合成估算', () => {
    const funnel = R1_WT05_BUNDLE.fleetSummary.convergenceFunnel;
    const vm = overviewOf(R1_WT05_BUNDLE);

    expect(vm.header.description).toBe(
      `${funnel.rawAlarms} 条原始报警已收敛为 ${funnel.confirmed} 个确认异常。先看 WT-05；传感器、通信、限功率与计划维护不当作设备故障。`,
    );
    expect(vm.header.description).not.toContain('WT-03');

    expect(vm.kpis.availability.value).toBe(R1_WT05_BUNDLE.fleetSummary.availability);
    expect(vm.kpis.availability.description).toBe('当前 10 台机组的可利用率合成估算，非真实运行统计');
    expect(vm.kpis.confirmedAnomalies.value).toBe(funnel.confirmed);
    expect(vm.kpis.lostEnergy.value).toBe(R1_WT05_BUNDLE.fleetSummary.estimatedLostEnergyMWh);
    expect(vm.kpis.lostEnergy.description).toBe('仅汇总本场景 1 个确认异常（合成估算）');
    expect(vm.kpis.confirmedWorkOrders.value).toBe(1);
    expect(vm.kpis.p3Note).toBeNull();

    expect(vm.queue.priorityOrder).toEqual(['WT-05']);
    expect(vm.queue.primaryAction).toEqual({ turbineId: 'WT-05', text: '查看 WT-05 证据链' });
    expect(vm.queue.lostEnergyByTurbine['WT-05']).toBe(
      R1_WT05_BUNDLE.fleetSummary.priorityQueue[0].lostEnergyMWh,
    );
    expect(vm.queue.stageDescriptions.raw).toBe(
      `${funnel.rawAlarms} 条原始报警 ID，按机组处置优先级排列；每条都可回到所属机组。`,
    );
    expect(vm.queue.stageDescriptions.events).toBe(
      `${funnel.events} 个归并事件，包含 ${funnel.events - funnel.nonBenign} 个已排除的良性事件。`,
    );
    expect(vm.queue.stageDescriptions.confirmed).toBe('1 个确认异常按处置优先级排列；WT-05 优先。');
  });

  test('with no non-fault events the banner and not-today list show empty states, not the curated 4 items', () => {
    const vm = overviewOf(R1_WT05_BUNDLE);
    expect(vm.dataQualityBanner.items).toEqual([]);
    expect(vm.dataQualityBanner.intro).toBe('本场景没有已分流的数据质量或运行约束事件。');
    expect(vm.dataQualityBanner.intro).not.toContain('4 项已分流');
    expect(vm.notTodayList.items).toEqual([]);
    expect(vm.notTodayList.emptyMessage).toBe('本场景没有数据质量、外部约束或维护事件。');
  });

  test('alarm trend subtitle carries the dynamic counts, not 218/14', () => {
    const funnel = R1_WT05_BUNDLE.fleetSummary.convergenceFunnel;
    const vm = overviewOf(R1_WT05_BUNDLE);
    expect(vm.alarmTrend.subtitle).toBe(
      `按事件开始日归集 ${funnel.rawAlarms} 条原始报警与 ${funnel.events} 个事件；不是逐条报警时间序列。`,
    );
    expect(vm.alarmTrend.subtitle).not.toContain('218');
    expect(vm.alarmTrend.subtitle).not.toContain('14 个事件');
  });
});

// ---------------------------------------------------------------------------
// Generated combo: ranking, banner, not-today templates, P3 note
// ---------------------------------------------------------------------------

describe('generated overview view model — R1 + R3 + DQ1 + DQ2 + XC1 + MN1 combo', () => {
  test('fixture preconditions hold (two confirmed, four non-fault events)', () => {
    expect(COMBO_BUNDLE.fleetSummary.convergenceFunnel.confirmed).toBe(2);
    expect(nonFaultOf(COMBO_BUNDLE).map((event) => event.rule_id).sort()).toEqual([
      'DQ1',
      'DQ2',
      'MN1',
      'XC1',
    ]);
  });

  test('queue ranks by work-order priority (P1 before P2) and the P3 note derives from the DQ1 order', () => {
    const vm = overviewOf(COMBO_BUNDLE);
    expect(vm.queue.priorityOrder).toEqual(['WT-05', 'WT-04']);
    expect(vm.queue.primaryAction).toEqual({ turbineId: 'WT-05', text: '查看 WT-05 证据链' });
    expect(vm.kpis.confirmedWorkOrders.value).toBe(2);
    expect(vm.kpis.p3Note).toBe(
      '另有 WT-02 的 P3 传感器检查行动；它属于数据质量处置，不计入上述 2 张确认异常工单。',
    );
    expect(vm.header.description).toContain('先看 WT-05、WT-04');
  });

  test('banner and not-today list derive from the generated non-fault events in rule order', () => {
    const vm = overviewOf(COMBO_BUNDLE);
    expect(vm.dataQualityBanner.items.map((item) => item.turbineId)).toEqual([
      'WT-02',
      'WT-06',
      'WT-08',
      'WT-01',
    ]);
    expect(vm.dataQualityBanner.items.map((item) => item.status)).toEqual([
      'frozen_sensor',
      'communication_gap',
      'curtailment',
      'maintenance',
    ]);
    expect(vm.dataQualityBanner.intro).toBe('4 项已分流，不计入设备故障；每一项仍有明确下一步。');

    expect(vm.notTodayList.items.map((item) => item.turbineId)).toEqual([
      'WT-02',
      'WT-06',
      'WT-08',
      'WT-01',
    ]);
    expect(vm.notTodayList.items.map((item) => item.title)).toEqual([
      '风向标冻结，不是设备故障',
      '通信中断，不做设备推断',
      '电网限功率，不是功率曲线故障',
      '计划维护，不是突发故障',
    ]);
    for (const item of vm.notTodayList.items) {
      // Generated reasons never reuse the preset's curated facts.
      expect(item.reason).not.toContain('72 个无数据间隔');
      expect(item.reason).not.toContain('60%');
      expect(item.reason).not.toContain('D20–D21');
    }
    // DQ2/XC1 reasons interpolate the event's own id and alarm count.
    const dq2Event = COMBO_BUNDLE.events.find((event) => event.rule_id === 'DQ2');
    const dq2Item = vm.notTodayList.items.find((item) => item.turbineId === 'WT-06');
    expect(dq2Item?.reason).toBe(
      `本场景存在遥测缺失窗口（事件 ${dq2Event?.eventId}，归并 ${dq2Event?.raw_alarm_ids.length} 条原始报警）。缺失本身不能证明设备异常，先恢复遥测，再重新评估。`,
    );
    const xc1Event = COMBO_BUNDLE.events.find((event) => event.rule_id === 'XC1');
    const xc1Item = vm.notTodayList.items.find((item) => item.turbineId === 'WT-08');
    expect(xc1Item?.reason).toBe(
      `限功率窗口具有固定功率上限特征（事件 ${xc1Event?.eventId}）。功率下降属于外部电网约束，不能直接归因于机组。`,
    );
  });
});

// ---------------------------------------------------------------------------
// Zero confirmed: empty states everywhere, no hardcoded literals
// ---------------------------------------------------------------------------

describe('generated overview view model — zero injections', () => {
  test('fixture preconditions hold (no alarms, no events)', () => {
    expect(ZERO_BUNDLE.alarms).toHaveLength(0);
    expect(ZERO_BUNDLE.events).toHaveLength(0);
  });

  test('empty queue, no primary action and honest empty messages with no hardcoded copy', () => {
    const vm = overviewOf(ZERO_BUNDLE);
    expect(vm.header.description).toBe(
      '本场景 0 条原始报警已归并为 0 个事件，没有规则与证据同时确认的设备故障。',
    );
    expect(vm.kpis.confirmedAnomalies.value).toBe(0);
    expect(vm.kpis.lostEnergy.value).toBe(0);
    expect(vm.kpis.lostEnergy.description).toBe('仅汇总本场景 0 个确认异常（合成估算）');
    expect(vm.kpis.confirmedWorkOrders.value).toBe(0);
    expect(vm.kpis.p3Note).toBeNull();
    expect(vm.queue.priorityOrder).toEqual([]);
    expect(vm.queue.primaryAction).toBeNull();
    expect(vm.queue.stageDescriptions.confirmed).toBe('0 个确认异常按处置优先级排列。');
    expect(vm.queue.emptyDescription).toBe('清除筛选后可查看全部 0 个归并事件。');
    expect(vm.dataQualityBanner.items).toEqual([]);
    expect(vm.dataQualityBanner.intro).toBe('本场景没有已分流的数据质量或运行约束事件。');
    expect(vm.notTodayList.items).toEqual([]);
    expect(vm.demoStep).toBeNull();
    expect(vm.alarmTrend.subtitle).toBe(
      '按事件开始日归集 0 条原始报警与 0 个事件；不是逐条报警时间序列。',
    );
    expect(vm.alarmTrend.ariaLabel).toBe('原始报警与归并事件趋势，按事件开始日统计');
  });
});
