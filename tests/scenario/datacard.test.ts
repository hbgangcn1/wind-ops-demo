/**
 * tests/scenario/datacard.test.ts — data/model page contract (Todo 10).
 *
 * The DataCard copy is count-driven: on the shipped preset every helper
 * reproduces the shipped page strings exactly (218/14/8/4 funnel copy, the
 * 4/2/1/1/6 histogram, the work-order boundary sentence, the injection-table
 * caption and the eight preset dispositions); on a generated bundle every
 * value comes from that scenario's own events/config (seed, histogram,
 * injection rows, dispositions derived from formed events, origin note
 * 非预置场景，合成数据). The React key is the injection identity
 * turbineId+faultType+startTime so two injections on one turbine render as
 * two rows; zero events degrade to honest empty copy without crashing; the
 * health formula renders data.healthFormula (no hardcoded constant); and
 * the preset data card stays byte-equal to the shipped file.
 *
 * This file only reads public/data — it never writes it.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { DataCard, EventRecord, WorkOrder } from '../../src/domain/types';
import { validateDataCard } from '../../src/data/schema';
import { DEFAULT_PRESET } from '../../src/scenario/preset';
import { generateScenario } from '../../src/scenario/generate';
import type { CustomScenarioConfig } from '../../src/scenario/config';
import {
  PRESET_DISPOSITIONS,
  buildInjectionRows,
  computeClassificationHistogram,
  convergenceDescription,
  dataCardProvenanceNote,
  histogramHeading,
  injectionCaption,
  injectionDisposition,
  injectionRowKey,
  workOrderBoundaryCopy,
} from '../../src/pages/model-card/model-card-content';
import type { InjectionDisposition } from '../../src/pages/model-card/model-card-content';

const ROOT = join(__dirname, '../..');
const DATA_DIR = join(ROOT, 'public', 'data');

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(join(DATA_DIR, relPath), 'utf-8')) as T;
}

function readSource(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf-8');
}

const FLEET = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

// R2 (confirmed) + DQ1 (data_quality) on the SAME turbine WT-05: two
// injection rows on one turbine with different dispositions and identity
// keys — the duplicate-key regression shape.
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

// BEN1 only: alarms exist, nothing confirms — benign disposition row.
const BEN1_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-ben1',
      archetype: 'BEN1',
      turbineId: 'WT-09',
      window: { startDay: 13, startHour: 10, endDay: 13, endHour: 11 },
      magnitude: { recipe: 'A1' },
    },
  ],
};

const ZERO_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 7,
  fleet: { ...FLEET },
  injections: [],
};

const PRESET_CARD = loadJson<DataCard>('data-card.json');
const PRESET_EVENTS = loadJson<EventRecord[]>('events.json');
const PRESET_ORDERS = loadJson<WorkOrder[]>('work-orders.json');
const GENERATED_BUNDLE = generateScenario(R2_DQ1_WT05_CONFIG);
const BEN1_BUNDLE = generateScenario(BEN1_CONFIG);
const ZERO_BUNDLE = generateScenario(ZERO_CONFIG);

// ---------------------------------------------------------------------------
// Classification histogram — computed from the active scenario's events
// ---------------------------------------------------------------------------

describe('classification histogram — computed from events', () => {
  test('preset events yield the shipped 4/2/1/1/6 histogram and heading', () => {
    const histogram = computeClassificationHistogram(PRESET_EVENTS);
    expect(histogram).toEqual({
      confirmedAnomalies: 4,
      dataQuality: 2,
      externalConstraint: 1,
      maintenance: 1,
      dismissedBenign: 6,
    });
    expect(histogramHeading(histogram)).toBe('事件分类计数：4 / 2 / 1 / 1 / 6');
  });

  test('generated histogram follows the scenario\u2019s own events', () => {
    const histogram = computeClassificationHistogram(GENERATED_BUNDLE.events);
    expect(histogram).toEqual({
      confirmedAnomalies: 1,
      dataQuality: 1,
      externalConstraint: 0,
      maintenance: 0,
      dismissedBenign: 0,
    });
    expect(histogram.confirmedAnomalies).toBe(GENERATED_BUNDLE.dataCard.funnel.confirmed);
    expect(histogramHeading(histogram)).toBe('事件分类计数：1 / 1 / 0 / 0 / 0');
  });

  test('zero events yield an all-zero histogram without crashing', () => {
    const histogram = computeClassificationHistogram([]);
    expect(histogram).toEqual({
      confirmedAnomalies: 0,
      dataQuality: 0,
      externalConstraint: 0,
      maintenance: 0,
      dismissedBenign: 0,
    });
    expect(histogramHeading(histogram)).toBe('事件分类计数：0 / 0 / 0 / 0 / 0');
  });
});

// ---------------------------------------------------------------------------
// Convergence section copy — funnel counts
// ---------------------------------------------------------------------------

describe('convergence description — funnel counts, preset copy exact', () => {
  test('preset funnel reproduces the shipped 218/14/8/4 sentence', () => {
    expect(convergenceDescription(PRESET_CARD.funnel)).toBe(
      '218 条原始报警依次归并为 14 个事件、8 个非良性事件和 4 个确认异常。'
    );
  });

  test('generated and zero funnels derive their own sentences', () => {
    expect(convergenceDescription(GENERATED_BUNDLE.dataCard.funnel)).toBe(
      '12 条原始报警依次归并为 2 个事件、2 个非良性事件和 1 个确认异常。'
    );
    expect(convergenceDescription(ZERO_BUNDLE.dataCard.funnel)).toBe(
      '0 条原始报警依次归并为 0 个事件、0 个非良性事件和 0 个确认异常。'
    );
  });
});

// ---------------------------------------------------------------------------
// Work-order boundary copy — confirmed count, P3 count, no-fault rule
// ---------------------------------------------------------------------------

describe('work-order boundary copy — counts, P3, no-fault rule', () => {
  test('preset events/orders reproduce the shipped boundary sentence exactly', () => {
    expect(workOrderBoundaryCopy(PRESET_EVENTS, PRESET_ORDERS)).toBe(
      '4 个确认异常各对应 1 张工单，共 4 张。WT-02 另有 1 张 P3 传感器检查，不计入确认异常工单；WT-06 只有遥测恢复行动，不生成故障工单。'
    );
  });

  test('generated copy reflects the scenario\u2019s confirmed/P3/DQ2 counts', () => {
    expect(workOrderBoundaryCopy(GENERATED_BUNDLE.events, GENERATED_BUNDLE.workOrders)).toBe(
      '1 个确认异常各对应 1 张工单，共 1 张。WT-05 另有 1 张 P3 传感器检查，不计入确认异常工单。'
    );
  });

  test('zero confirmed states honestly that no fault orders are generated', () => {
    expect(workOrderBoundaryCopy(ZERO_BUNDLE.events, ZERO_BUNDLE.workOrders)).toBe(
      '本场景没有确认异常，不生成故障工单。'
    );
  });
});

// ---------------------------------------------------------------------------
// Health formula and origin provenance
// ---------------------------------------------------------------------------

describe('health formula — rendered from data.healthFormula, not a constant', () => {
  test('the DataCard source renders data.healthFormula and keeps no hardcoded formula', () => {
    const source = readSource('src/pages/model-card/DataCard.tsx');
    expect(source).toContain('{data.healthFormula}');
    expect(source).not.toContain('30*high');
    expect(source).not.toContain('18*medium');
  });

  test('both the preset and the generated data card carry the same formula string', () => {
    expect(PRESET_CARD.healthFormula).toBe('100 - 30×高风险 - 18×中风险 - 8×数据质量');
    expect(GENERATED_BUNDLE.dataCard.healthFormula).toBe(PRESET_CARD.healthFormula);
  });
});

describe('origin panel — scenario seed and provenance note', () => {
  test('generated mode shows the 非预置场景 note; preset mode keeps the shipped copy', () => {
    expect(dataCardProvenanceNote('generated')).toBe('非预置场景，合成数据');
    expect(dataCardProvenanceNote('preset')).toBeNull();
  });

  test('the generated data card carries the config seed and names it in the wind regime', () => {
    const card = GENERATED_BUNDLE.dataCard;
    expect(card.seed).toBe(R2_DQ1_WT05_CONFIG.seed);
    expect(card.windRegime).toContain(`${R2_DQ1_WT05_CONFIG.seed}`);
    // The origin panel renders the seed from data (no fixed 20261213).
    const source = readSource('src/pages/model-card/DataCard.tsx');
    expect(source).toContain('{data.seed}');
    expect(source).not.toContain('{PRESET_DATA_SEED}');
  });

  test('generated data cards pass the shipped schema validator', () => {
    expect(() => validateDataCard(GENERATED_BUNDLE.dataCard)).not.toThrow();
    expect(() => validateDataCard(BEN1_BUNDLE.dataCard)).not.toThrow();
    expect(() => validateDataCard(ZERO_BUNDLE.dataCard)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Generated injection rows — config windows/magnitudes
// ---------------------------------------------------------------------------

describe('generated data-card injection rows', () => {
  test('two injections on one turbine stay two rows with exact config-derived fields', () => {
    const injections = GENERATED_BUNDLE.dataCard.injections;
    expect(injections).toHaveLength(2);
    expect(injections[0]).toEqual({
      turbineId: 'WT-05',
      faultType: '变桨卡滞',
      startTime: '2026-01-06T10:00:00.000Z',
      endTime: '2026-01-06T10:50:00.000Z',
      description: '叶片 2 变桨角 +3°，电机电流 2.5×',
    });
    expect(injections[1]).toEqual({
      turbineId: 'WT-05',
      faultType: '风向传感器冻结',
      startTime: '2026-01-09T06:00:00.000Z',
      endTime: '2026-01-09T08:50:00.000Z',
      description: '风向冻结 200°，机舱偏置 25°',
    });
  });
});

// ---------------------------------------------------------------------------
// Fault injection table — dispositions derived from events, identity keys
// ---------------------------------------------------------------------------

describe('injection dispositions — preset parity and generated derivation', () => {
  test('preset rows resolve to the shipped 8 dispositions (with or without the fallback map)', () => {
    const withFallback = buildInjectionRows(PRESET_CARD.injections, PRESET_EVENTS, PRESET_DISPOSITIONS);
    const withoutFallback = buildInjectionRows(PRESET_CARD.injections, PRESET_EVENTS);
    expect(withFallback).toEqual(withoutFallback);

    const expected: InjectionDisposition[] = [
      { status: 'confirmed_anomaly', label: '合成故障注入' },
      { status: 'confirmed_anomaly', label: '合成故障注入' },
      { status: 'confirmed_anomaly', label: '合成故障注入' },
      { status: 'confirmed_anomaly', label: '合成故障注入' },
      { status: 'data_quality', label: '非故障 · 数据质量' },
      { status: 'data_quality', label: '非故障 · 通信中断' },
      { status: 'external_constraint', label: '非故障 · 电网限功率' },
      { status: 'maintenance', label: '非故障 · 计划维护' },
    ];
    expect(withFallback.map((row) => row.disposition)).toEqual(expected);
  });

  test('the preset fallback map itself is unchanged', () => {
    expect(PRESET_DISPOSITIONS['WT-03']).toEqual({ status: 'confirmed_anomaly', label: '合成故障注入' });
    expect(PRESET_DISPOSITIONS['WT-06']).toEqual({ status: 'data_quality', label: '非故障 · 通信中断' });
    expect(Object.keys(PRESET_DISPOSITIONS).sort()).toEqual([
      'WT-01',
      'WT-02',
      'WT-03',
      'WT-05',
      'WT-06',
      'WT-07',
      'WT-08',
      'WT-09',
    ]);
  });

  test('the preset caption keeps naming the fault and non-fault turbines exactly', () => {
    const rows = buildInjectionRows(PRESET_CARD.injections, PRESET_EVENTS, PRESET_DISPOSITIONS);
    expect(injectionCaption(rows)).toBe(
      'WT-03、WT-07、WT-09、WT-05 的故障注入，以及 WT-02、WT-06、WT-08、WT-01 的非故障场景'
    );
  });

  test('the React key is the injection identity and stays unique', () => {
    const presetKeys = PRESET_CARD.injections.map(injectionRowKey);
    expect(new Set(presetKeys).size).toBe(PRESET_CARD.injections.length);
    for (const injection of PRESET_CARD.injections) {
      expect(injectionRowKey(injection)).toBe(
        `${injection.turbineId}:${injection.faultType}:${injection.startTime}`
      );
    }
  });

  test('a benign injection resolves to the dismissed-benign disposition', () => {
    const rows = buildInjectionRows(BEN1_BUNDLE.dataCard.injections, BEN1_BUNDLE.events);
    expect(rows).toHaveLength(1);
    expect(rows[0].disposition).toEqual({ status: 'dismissed_benign', label: '非故障 · 良性报警' });
    expect(injectionCaption(rows)).toBe('WT-09 的非故障场景');
  });
});

describe('duplicate-key fix — two injections on one turbine render both rows', () => {
  test('same-turbine rows keep distinct identity keys and distinct dispositions', () => {
    const card = GENERATED_BUNDLE.dataCard;
    const rows = buildInjectionRows(card.injections, GENERATED_BUNDLE.events);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.injection.turbineId === 'WT-05')).toBe(true);

    const keys = rows.map((row) => injectionRowKey(row.injection));
    expect(new Set(keys).size).toBe(2);

    const byFaultType = new Map(rows.map((row) => [row.injection.faultType, row.disposition]));
    expect(byFaultType.get('变桨卡滞')).toEqual({ status: 'confirmed_anomaly', label: '合成故障注入' });
    expect(byFaultType.get('风向传感器冻结')).toEqual({ status: 'data_quality', label: '非故障 · 数据质量' });

    expect(injectionCaption(rows)).toBe('WT-05 的故障注入，以及 WT-05 的非故障场景');
  });
});

describe('disposition fallback — honest when no event covers the row', () => {
  const uncovered = {
    turbineId: 'WT-04',
    faultType: '通信中断',
    startTime: '2026-01-10T00:00:00.000Z',
    endTime: '2026-01-10T01:00:00.000Z',
    description: '未形成事件的合成场景',
  };

  test('a row with no overlapping event returns null from the lookup', () => {
    expect(injectionDisposition(uncovered, PRESET_EVENTS)).toBeNull();
    expect(injectionDisposition(uncovered, [])).toBeNull();
  });

  test('the turbine-keyed fallback map covers it when provided, 未分类场景 otherwise', () => {
    const fallback: Record<string, InjectionDisposition> = {
      'WT-04': { status: 'maintenance', label: '非故障 · 计划维护' },
    };
    const rows = buildInjectionRows([uncovered], [], fallback);
    expect(rows[0].disposition).toEqual({ status: 'maintenance', label: '非故障 · 计划维护' });

    const noFallback = buildInjectionRows([uncovered], []);
    expect(noFallback[0].disposition).toEqual({ status: 'unknown', label: '未分类场景' });
  });
});

// ---------------------------------------------------------------------------
// Zero events — empty table, no crash
// ---------------------------------------------------------------------------

describe('zero-confirmed scenario — empty data card state without crash', () => {
  test('no injections yield zero rows, an all-zero funnel and a safe caption', () => {
    const card = ZERO_BUNDLE.dataCard;
    expect(card.injections).toEqual([]);
    expect(card.funnel).toEqual({ rawAlarms: 0, events: 0, nonBenign: 0, confirmed: 0 });
    const rows = buildInjectionRows(card.injections, ZERO_BUNDLE.events, PRESET_DISPOSITIONS);
    expect(rows).toEqual([]);
    expect(injectionCaption(rows)).toBe('合成故障注入与非故障场景');
    expect(histogramHeading(computeClassificationHistogram(ZERO_BUNDLE.events))).toBe(
      '事件分类计数：0 / 0 / 0 / 0 / 0'
    );
  });
});

// ---------------------------------------------------------------------------
// Preset parity through the provider path
// ---------------------------------------------------------------------------

describe('preset data card unchanged', () => {
  test('generateScenario(DEFAULT_PRESET).dataCard equals the shipped data-card.json', () => {
    const preset = generateScenario(DEFAULT_PRESET);
    expect(preset.mode).toBe('preset');
    expect(preset.dataCard).toEqual(loadJson<DataCard>('data-card.json'));
    expect(preset.dataCard.seed).toBe(20261213);
    expect(preset.dataCard.llmRole).toBe('大模型仅解释证据、检索手册、起草工单，不单独定故障');
  });
});
