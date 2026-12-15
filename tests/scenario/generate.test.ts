/**
 * tests/scenario/generate.test.ts — the generateScenario orchestrator (Todo 5).
 *
 * Contract under test: the preset branch reproduces the shipped public/data
 * artifacts (and the Todo 2 golden) field-by-field; custom bundles are
 * deterministic (same config → same scenarioId and JSON minus durationMs),
 * keep the Todo 3 work-order id contract, partition alarms across events with
 * no orphans, pass every Zod validator, and are empty-state-safe without
 * confirmed events; corrupted configs throw the structured
 * ScenarioValidationError with named codes; and the convergeAll summaryMode
 * seam keeps legacy preset output while emitting the corrected R1 predicate
 * in generated mode.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { EventRecord, Manifest, RawAlarm, TurbineSeries } from '../../src/domain/types';
import { convergeAll, getRuleSummary } from '../../src/domain/converge';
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
} from '../../src/data/schema';
import {
  DEFAULT_PRESET,
  buildEvidenceStats,
  buildScenarioNarrative,
  diagnoseScenario,
  generateScenario,
  randomScenarioConfig,
  validateScenarioConfig,
  ScenarioValidationError,
  TURBINE_IDS,
} from '../../src/scenario';
import type {
  CustomScenarioConfig,
  ScenarioBundle,
  ScenarioConfig,
  ScenarioErrorCode,
} from '../../src/scenario';
import { generatePresetRaw } from '../../src/scenario/preset';
import { computeConvergenceFunnel } from '../../src/scenario/artifacts';
import { generateBaseWeather } from '../../src/scenario/weather';
import { generateBaseTurbine } from '../../src/scenario/base';
import { applyInjections, computeGeneratedBaselines } from '../../src/scenario/inject';
import type { Injection } from '../../src/scenario';

const ROOT = join(__dirname, '../..');
const DATA_DIR = join(ROOT, 'public', 'data');

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(join(DATA_DIR, relPath), 'utf-8')) as T;
}

const SERIES_ARRAY_FIELDS = [
  't', 'ws', 'wd', 'p',
  'pitch1', 'pitch2', 'pitch3',
  'pmc1', 'pmc2', 'pmc3',
  'nacelle_pos', 'gb_oil_t', 'gen_t', 'vib', 'amb_t', 'st',
] as const;

const FLEET = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

// R1 on WT-01, R2 on WT-02 and DQ1 on WT-05 — known-good windows/magnitudes
// from the archetype injector fixtures (tests/scenario/archetypes.test.ts).
const R1_R2_DQ1_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-r1',
      archetype: 'R1',
      turbineId: 'WT-01',
      window: { startDay: 5, startHour: 10, endDay: 5, endHour: 12 },
      magnitude: { oilResidualC: 11, vibAddMmS: 2 },
    },
    {
      id: 'inj-r2',
      archetype: 'R2',
      turbineId: 'WT-02',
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
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [],
};

// BEN1 blips only: alarms exist, nothing confirms — the no-confirmed-event
// empty-state path.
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

// Verifier repro R-C: same-turbine DQ1 + R3, non-overlapping windows (the
// A4 runs of the two windows merge into one run that both rules used to claim).
const DQ1_R3_SAME_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-dq1',
      archetype: 'DQ1',
      turbineId: 'WT-03',
      window: { startDay: 5, startHour: 0, endDay: 5, endHour: 3 },
      magnitude: { frozenWdDeg: 200, nacelleOffsetDeg: 25 },
    },
    {
      id: 'inj-r3',
      archetype: 'R3',
      turbineId: 'WT-03',
      window: { startDay: 5, startHour: 6, endDay: 5, endHour: 12 },
      magnitude: { biasDeg: 13, spikeDeg: 26 },
    },
  ],
};

// Same-turbine XC1 + R4 with windows 25h apart: their A5 runs merge into one
// run (merge gap <= 48h), so run ownership must stay single-claim.
const XC1_R4_SAME_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-r4',
      archetype: 'R4',
      turbineId: 'WT-04',
      window: { startDay: 8, startHour: 10, endDay: 8, endHour: 12 },
      magnitude: { deficitPct: -20 },
    },
    {
      id: 'inj-xc1',
      archetype: 'XC1',
      turbineId: 'WT-04',
      window: { startDay: 9, startHour: 13, endDay: 9, endHour: 14 },
      magnitude: { capFraction: 0.6 },
    },
  ],
};

// Same-turbine DQ1 + DQ2 + R3 (all three reachable rule families on one turbine).
const DQ2_DQ1_R3_SAME_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: 20261213,
  fleet: { ...FLEET },
  injections: [
    {
      id: 'inj-dq1',
      archetype: 'DQ1',
      turbineId: 'WT-05',
      window: { startDay: 5, startHour: 6, endDay: 5, endHour: 9 },
      magnitude: { frozenWdDeg: 200, nacelleOffsetDeg: 25 },
    },
    {
      id: 'inj-dq2',
      archetype: 'DQ2',
      turbineId: 'WT-05',
      window: { startDay: 10, startHour: 0, endDay: 10, endHour: 3 },
      magnitude: { gapLengths: [6, 8] },
    },
    {
      id: 'inj-r3',
      archetype: 'R3',
      turbineId: 'WT-05',
      window: { startDay: 15, startHour: 0, endDay: 15, endHour: 6 },
      magnitude: { biasDeg: 13, spikeDeg: 26 },
    },
  ],
};

// One generation per fixture, shared across the checks below.
const PRESET_BUNDLE = generateScenario(DEFAULT_PRESET);
const CUSTOM_BUNDLE = generateScenario(R1_R2_DQ1_CONFIG);
const ZERO_BUNDLE = generateScenario(ZERO_CONFIG);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function expectValidBundle(bundle: ScenarioBundle): void {
  for (const series of bundle.scada) {
    expect(() => validateScadaSeries(series)).not.toThrow();
  }
  expect(() => validateBaselines(bundle.baselines)).not.toThrow();
  expect(() => validateCalendar(bundle.calendar)).not.toThrow();
  expect(() => validateAlarms(bundle.alarms)).not.toThrow();
  expect(() => validateEvents(bundle.events)).not.toThrow();
  expect(() => validateWorkOrders(bundle.workOrders)).not.toThrow();
  expect(() => validateFleetSummary(bundle.fleetSummary)).not.toThrow();
  expect(() => validateDataCard(bundle.dataCard)).not.toThrow();
  expect(() => validateDemoScript(bundle.demoScript)).not.toThrow();
}

/**
 * Precise partition invariant (holds for the shipped preset too: funnel
 * rawAlarms 218 = unique referenced ids = alarms.length, so "exactly one",
 * not merely "at most one"): every alarm id is referenced by exactly one
 * event, every referenced id exists in alarms, and no event references an id
 * twice.
 */
function expectPartitionOf(alarms: RawAlarm[], events: EventRecord[]): void {
  const alarmIds = new Set(alarms.map((alarm) => alarm.alarmId));
  expect(alarmIds.size).toBe(alarms.length);
  const seen = new Set<string>();
  for (const event of events) {
    expect(event.raw_alarm_ids.length).toBeGreaterThan(0);
    expect(new Set(event.raw_alarm_ids).size).toBe(event.raw_alarm_ids.length);
    for (const alarmId of event.raw_alarm_ids) {
      expect(alarmIds.has(alarmId)).toBe(true);
      expect(seen.has(alarmId)).toBe(false);
      seen.add(alarmId);
    }
  }
  expect(seen.size).toBe(alarms.length);
}

/** Partition invariant plus cross-artifact funnel/manifest consistency. */
function expectPartition(bundle: ScenarioBundle): void {
  expectPartitionOf(bundle.alarms, bundle.events);
  expect(computeConvergenceFunnel(bundle.events).rawAlarms).toBe(bundle.alarms.length);
  expect(bundle.manifest.counts.raw_alarms).toBe(bundle.alarms.length);
  expect(bundle.fleetSummary.convergenceFunnel.rawAlarms).toBe(bundle.alarms.length);
}

/** Raw pipeline over injected series (bypasses config validation on purpose). */
function convergeRaw(injections: Injection[]): { alarms: RawAlarm[]; events: EventRecord[] } {
  const { timestamps, wsBase, wdBase, ambTBase } = generateBaseWeather(20261213);
  const seriesMap: Record<string, TurbineSeries> = {};
  for (const tid of TURBINE_IDS) {
    seriesMap[tid] = generateBaseTurbine(tid, timestamps, wsBase, wdBase, ambTBase);
  }
  const calendar = applyInjections(seriesMap, injections, 20261213);
  const baselines = computeGeneratedBaselines(seriesMap, injections);
  return convergeAll(TURBINE_IDS.map((tid) => seriesMap[tid]), baselines, calendar, 'generated');
}

function expectValidationError(input: unknown, expectedCode: ScenarioErrorCode): void {
  let caught: unknown = null;
  try {
    generateScenario(input as ScenarioConfig);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ScenarioValidationError);
  const error = caught as ScenarioValidationError;
  expect(error.name).toBe('ScenarioValidationError');
  expect(error.errors.length).toBeGreaterThan(0);
  expect(error.errors.some((entry) => entry.code === expectedCode)).toBe(true);
  for (const entry of error.errors) {
    expect(typeof entry.path).toBe('string');
    expect(typeof entry.message).toBe('string');
  }
  // The thrown array is exactly the codec/config error array.
  const reference = validateScenarioConfig(input);
  expect(reference.ok).toBe(false);
  if (!reference.ok) expect(error.errors).toEqual(reference.errors);
}

// ---------------------------------------------------------------------------
// Preset golden drift
// ---------------------------------------------------------------------------

describe('generateScenario(DEFAULT_PRESET) — golden drift vs public/data', () => {
  test('every artifact equals the shipped public/data JSON field-by-field', () => {
    const bundle = PRESET_BUNDLE;
    expect(bundle.mode).toBe('preset');
    expect(bundle.config).toEqual(DEFAULT_PRESET);
    expect(bundle.diagnostics).toEqual([]);

    expect(bundle.scada).toHaveLength(10);
    for (const series of bundle.scada) {
      const shipped = loadJson<TurbineSeries>(`scada/${series.turbineId}.json`);
      expect(series.turbineId).toBe(shipped.turbineId);
      for (const field of SERIES_ARRAY_FIELDS) {
        expect(series[field]).toEqual(shipped[field]);
      }
    }
    expect(bundle.baselines).toEqual(loadJson('baselines.json'));
    expect(bundle.calendar).toEqual(loadJson('calendar.json'));
    expect(bundle.turbines).toEqual(loadJson('turbines.json'));
    expect(bundle.alarms).toEqual(loadJson('alarms.json'));
    expect(bundle.events).toEqual(loadJson('events.json'));
    expect(bundle.workOrders).toEqual(loadJson('work-orders.json'));
    expect(bundle.fleetSummary).toEqual(loadJson('fleet-summary.json'));
    expect(bundle.dataCard).toEqual(loadJson('data-card.json'));
    expect(bundle.demoScript).toEqual(loadJson('demo-script.json'));
    expect(bundle.manifest).toEqual(loadJson('manifest.json'));
  });

  test('preset bundle equals the Todo 2 generatePresetRaw golden', () => {
    const golden = generatePresetRaw();
    for (const tid of TURBINE_IDS) {
      expect(PRESET_BUNDLE.scada.find((series) => series.turbineId === tid)).toEqual(golden.series[tid]);
    }
    expect(PRESET_BUNDLE.baselines).toEqual(golden.baselines);
    expect(PRESET_BUNDLE.calendar).toEqual(golden.calendar);
    expect(PRESET_BUNDLE.turbines).toEqual(golden.turbines);

    const shipped = loadJson<Manifest>('manifest.json');
    expect(PRESET_BUNDLE.manifest.seed).toBe(golden.manifest.seed);
    expect(PRESET_BUNDLE.manifest.files).toEqual(golden.manifest.files);
    expect(PRESET_BUNDLE.manifest.timeRange).toEqual(golden.manifest.timeRange);
    expect(PRESET_BUNDLE.manifest.counts).toEqual({
      ...golden.manifest.counts,
      raw_alarms: 218,
      events: 14,
      confirmed_anomalies: 4,
    });
    // Exact-equal means the preset manifest adds no generated-only keys.
    expect(PRESET_BUNDLE.manifest.config).toBeUndefined();
    expect(PRESET_BUNDLE.manifest.provenance).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

describe('generateScenario — determinism', () => {
  test('two runs of one custom config are identical minus durationMs', () => {
    const first = generateScenario(R1_R2_DQ1_CONFIG);
    const second = generateScenario(R1_R2_DQ1_CONFIG);
    expect(first.scenarioId).toBe(second.scenarioId);
    expect(first.scenarioId).toMatch(/^[0-9a-f]{8}$/);
    const { durationMs: _firstMs, ...firstRest } = first;
    const { durationMs: _secondMs, ...secondRest } = second;
    expect(JSON.stringify(firstRest)).toBe(JSON.stringify(secondRest));
    expect(typeof first.durationMs).toBe('number');
  });

  test('scenarioId hashes the canonical config: key order independent, config sensitive', () => {
    const reordered: CustomScenarioConfig = {
      injections: R1_R2_DQ1_CONFIG.injections,
      fleet: {
        startDate: FLEET.startDate,
        intervalMin: FLEET.intervalMin,
        days: FLEET.days,
        turbines: FLEET.turbines,
      },
      seed: R1_R2_DQ1_CONFIG.seed,
      version: 1,
    };
    expect(generateScenario(reordered).scenarioId).toBe(CUSTOM_BUNDLE.scenarioId);
    expect(ZERO_BUNDLE.scenarioId).not.toBe(CUSTOM_BUNDLE.scenarioId);
    expect(PRESET_BUNDLE.scenarioId).not.toBe(CUSTOM_BUNDLE.scenarioId);
  });
});

// ---------------------------------------------------------------------------
// Custom scenario: confirmed events, work-order contract, manifest, diagnostics
// ---------------------------------------------------------------------------

describe('custom R1/R2/DQ1 scenario — confirmed events and work-order contract', () => {
  test('R1 and R2 confirm; DQ1 classifies as data_quality', () => {
    const bundle = CUSTOM_BUNDLE;
    expect(bundle.mode).toBe('generated');
    expect(bundle.events).toHaveLength(3);

    const r1 = bundle.events.find((event) => event.rule_id === 'R1');
    const r2 = bundle.events.find((event) => event.rule_id === 'R2');
    const dq1 = bundle.events.find((event) => event.rule_id === 'DQ1');
    expect(r1?.classification).toBe('confirmed_anomaly');
    expect(r1?.turbineId).toBe('WT-01');
    expect(r2?.classification).toBe('confirmed_anomaly');
    expect(r2?.turbineId).toBe('WT-02');
    expect(dq1?.classification).toBe('data_quality');
    expect(dq1?.turbineId).toBe('WT-05');
    expect(bundle.events.filter((event) => event.classification === 'confirmed_anomaly')).toHaveLength(2);
  });

  test('generated WOs keep the Todo 3 id contract and label', () => {
    const bundle = CUSTOM_BUNDLE;
    const confirmed = bundle.events.filter((event) => event.classification === 'confirmed_anomaly');
    expect(confirmed).toHaveLength(2);
    for (const event of confirmed) {
      const order = bundle.workOrders.find((wo) => wo.workOrderId === `WO-${event.eventId}`);
      expect(order).toBeDefined();
      expect(order!.aiDraftLabel).toBe('规则模板生成，需人工确认');
      expect(order!.status).toBe('draft');
      expect(event.work_order_id).toBe(order!.workOrderId);
    }

    const dq1 = bundle.events.find((event) => event.rule_id === 'DQ1')!;
    const sensorOrder = bundle.workOrders.find((wo) => wo.workOrderId === `WO-${dq1.eventId}-DQ`);
    expect(sensorOrder).toBeDefined();
    expect(sensorOrder!.priority).toBe('P3');
    expect(sensorOrder!.component).toBe('传感器');
    expect(sensorOrder!.aiDraftLabel).toBe('规则模板生成，需人工确认');
    expect(bundle.workOrders).toHaveLength(3);
  });

  test('generated manifest records analogous counts/seed plus config and provenance', () => {
    const bundle = CUSTOM_BUNDLE;
    expect(bundle.manifest.seed).toBe(R1_R2_DQ1_CONFIG.seed);
    expect(bundle.manifest.counts.raw_alarms).toBe(bundle.alarms.length);
    expect(bundle.manifest.counts.events).toBe(bundle.events.length);
    expect(bundle.manifest.counts.confirmed_anomalies).toBe(2);
    expect(bundle.manifest.turbines).toEqual([...TURBINE_IDS]);
    expect(bundle.manifest.config).toEqual(R1_R2_DQ1_CONFIG);
    expect(bundle.manifest.provenance).toEqual({
      mode: 'generated',
      scenarioId: bundle.scenarioId,
      generator: 'generateScenario',
    });
    expect(bundle.fleetSummary.convergenceFunnel.rawAlarms).toBe(bundle.alarms.length);
  });

  test('diagnostics report each injection against the convergence outcome', () => {
    const bundle = CUSTOM_BUNDLE;
    expect(bundle.diagnostics).toHaveLength(3);
    expect(bundle.diagnostics.map((d) => d.injectionId)).toEqual(['inj-r1', 'inj-r2', 'inj-dq1']);
    for (const diagnostic of bundle.diagnostics) {
      expect(diagnostic.reason).toBe('ok');
      expect(diagnostic.matchedEventId).not.toBeNull();
    }
    // Preset configs carry no generic injections, so no diagnostics rows.
    expect(diagnoseScenario(DEFAULT_PRESET, { alarms: bundle.alarms, events: bundle.events })).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Empty states
// ---------------------------------------------------------------------------

describe('zero-injection bundle — clean fleet, empty-state-safe', () => {
  test('0 alarms / 0 events / 0 work orders and all health 100', () => {
    const bundle = ZERO_BUNDLE;
    expect(bundle.alarms).toHaveLength(0);
    expect(bundle.events).toHaveLength(0);
    expect(bundle.workOrders).toHaveLength(0);
    expect(bundle.diagnostics).toHaveLength(0);
    expect(bundle.fleetSummary.farmGrid).toHaveLength(10);
    for (const row of bundle.fleetSummary.farmGrid) {
      expect(row.healthScore).toBe(100);
      expect(row.status).toBe('正常');
    }
    expect(bundle.fleetSummary.convergenceFunnel).toEqual({
      rawAlarms: 0,
      events: 0,
      nonBenign: 0,
      confirmed: 0,
    });
    expect(bundle.fleetSummary.workOrderCount).toBe(0);
    expect(bundle.fleetSummary.priorityQueue).toEqual([]);
    expect(bundle.fleetSummary.dataQualityBanner).toEqual([]);
    expect(bundle.fleetSummary.notTodayList).toEqual([]);
  });

  test('the empty bundle is valid and navigation-safe', () => {
    const bundle = ZERO_BUNDLE;
    expectValidBundle(bundle);
    expect(bundle.demoScript.steps).toHaveLength(3);
    for (const step of bundle.demoScript.steps) {
      expect(step.route.length).toBeGreaterThan(0);
    }
    expect(bundle.dataCard.injections).toEqual([]);
    expect(bundle.manifest.counts.raw_alarms).toBe(0);
    expect(bundle.manifest.counts.events).toBe(0);
  });

  test('a generated scenario without confirmed events stays valid and empty-state-safe', () => {
    const bundle = generateScenario(BEN1_CONFIG);
    expect(bundle.events.length).toBeGreaterThan(0);
    expect(bundle.events.filter((event) => event.classification === 'confirmed_anomaly')).toHaveLength(0);
    expect(bundle.workOrders).toHaveLength(0);
    expect(bundle.demoScript.steps).toHaveLength(3);
    expectValidBundle(bundle);
  });
});

// ---------------------------------------------------------------------------
// Partition integrity
// ---------------------------------------------------------------------------

describe('alarm partition integrity', () => {
  test('every alarm belongs to exactly one event, no orphans in either direction', () => {
    expectPartition(PRESET_BUNDLE);
    expectPartition(CUSTOM_BUNDLE);
    expectPartition(ZERO_BUNDLE);
    const benign = generateScenario(BEN1_CONFIG);
    expectPartition(benign);
  });

  test('verifier repro R-C: same-turbine DQ1+R3 (non-overlapping windows) stays partitioned', () => {
    const bundle = generateScenario(DQ1_R3_SAME_CONFIG);
    expect(bundle.alarms.length).toBeGreaterThan(0);
    expectPartition(bundle);
    // The cross-artifact contradiction of the repro is gone: funnel and
    // manifest counts now agree with the unique alarm set.
    expect(bundle.fleetSummary.convergenceFunnel.rawAlarms).toBe(bundle.alarms.length);
    expect(bundle.manifest.counts.raw_alarms).toBe(bundle.alarms.length);
    for (const diagnostic of bundle.diagnostics) {
      expect(diagnostic.reason).toMatch(
        /^(ok|no_alarms|no_events|classification_only:.*|classification_mismatch:.*)$/
      );
    }
  });

  test('same-turbine XC1+R4 (A5 runs merged across windows) stays partitioned', () => {
    const bundle = generateScenario(XC1_R4_SAME_CONFIG);
    expect(bundle.alarms.length).toBeGreaterThan(0);
    expectPartition(bundle);
  });

  test('same-turbine DQ1+DQ2+R3 combo stays partitioned', () => {
    const bundle = generateScenario(DQ2_DQ1_R3_SAME_CONFIG);
    expect(bundle.alarms.length).toBeGreaterThan(0);
    expectPartition(bundle);
  });

  test('overlapping same-turbine DQ1+R3 windows (raw pipeline) never double-claim a run', () => {
    // Overlapping windows on one turbine are rejected by the config schema,
    // so this exercises the classifier directly with raw injections.
    const injections = [
      {
        id: 'inj-dq1',
        archetype: 'DQ1',
        turbineId: 'WT-03',
        window: { startDay: 5, startHour: 0, endDay: 5, endHour: 6 },
        magnitude: { frozenWdDeg: 200, nacelleOffsetDeg: 25 },
      },
      {
        id: 'inj-r3',
        archetype: 'R3',
        turbineId: 'WT-03',
        window: { startDay: 5, startHour: 3, endDay: 5, endHour: 9 },
        magnitude: { biasDeg: 13, spikeDeg: 26 },
      },
    ] as Injection[];
    const { alarms, events } = convergeRaw(injections);
    expect(alarms.length).toBeGreaterThan(0);
    expectPartitionOf(alarms, events);
    expect(computeConvergenceFunnel(events).rawAlarms).toBe(alarms.length);
  });

  test('partition invariant holds across 24 randomScenarioConfig seeds', () => {
    for (let seed = 1; seed <= 24; seed += 1) {
      const bundle = generateScenario(randomScenarioConfig(seed));
      expectPartition(bundle);
    }
  }, 120000);
});

// ---------------------------------------------------------------------------
// Zod validators
// ---------------------------------------------------------------------------

describe('Zod validators', () => {
  test('all validators pass on the preset bundle', () => {
    expectValidBundle(PRESET_BUNDLE);
  });

  test('all validators pass on a generated bundle', () => {
    expectValidBundle(CUSTOM_BUNDLE);
  });
});

// ---------------------------------------------------------------------------
// Corrupted config
// ---------------------------------------------------------------------------

describe('corrupted config — structured ScenarioValidationError', () => {
  test('named codes carry the codec/config error array', () => {
    expectValidationError(
      { version: 1, preset: 'default', seed: 5 },
      'preset_mixed_with_custom',
    );
    expectValidationError(
      { version: 1, seed: -1, fleet: { ...FLEET }, injections: [] },
      'seed_out_of_range',
    );
    expectValidationError({ version: 2, preset: 'default' }, 'invalid_version');
    expectValidationError(
      { version: 1, seed: 1, fleet: { ...FLEET, days: 7 }, injections: [] },
      'invalid_fleet',
    );
    expectValidationError(
      {
        version: 1,
        seed: 1,
        fleet: { ...FLEET },
        injections: [
          {
            id: 'bad',
            archetype: 'XX',
            turbineId: 'WT-01',
            window: { startDay: 5, startHour: 10, endDay: 5, endHour: 12 },
            magnitude: {},
          },
        ],
      },
      'invalid_archetype',
    );
    expectValidationError({ version: 1, seed: 1 }, 'missing_field');
  });

  test('non-object input throws the same structured error', () => {
    expectValidationError(null, 'invalid_type');
  });
});

// ---------------------------------------------------------------------------
// convergeAll summaryMode seam
// ---------------------------------------------------------------------------

describe('convergeAll summaryMode — legacy preset output, corrected generated R1', () => {
  const golden = generatePresetRaw();
  const series = TURBINE_IDS.map((tid) => golden.series[tid]);
  const legacyDefault = convergeAll(series, golden.baselines, golden.calendar);
  const legacyExplicit = convergeAll(series, golden.baselines, golden.calendar, 'legacy');
  const generated = convergeAll(series, golden.baselines, golden.calendar, 'generated');
  const shippedEvents = loadJson<EventRecord[]>('events.json');

  const withoutLink = (events: EventRecord[]) =>
    events.map(({ work_order_id: _workOrderId, ...rest }) => rest);

  test('legacy (default and explicit) preserves the exact preset event output', () => {
    expect(legacyExplicit.events).toEqual(legacyDefault.events);
    expect(withoutLink(legacyDefault.events)).toEqual(withoutLink(shippedEvents));
  });

  test('generated mode emits the corrected R1 summary and partitions run ownership', () => {
    const r1Legacy = legacyDefault.events.find((event) => event.rule_id === 'R1')!;
    const r1Generated = generated.events.find((event) => event.rule_id === 'R1')!;
    expect(r1Legacy.rule_summary).not.toBe(r1Generated.rule_summary);
    expect(r1Generated.rule_summary).toContain('≥12');
    expect(r1Generated.rule_summary).toContain('基线');
    expect(r1Generated.rule_summary).not.toContain('≥6');

    // Generated ownership is an exact partition even where legacy double-claims
    // (the same inputs through the legacy path duplicate WT-09 A4 runs).
    expectPartitionOf(generated.alarms, generated.events);
    expect(computeConvergenceFunnel(generated.events).rawAlarms).toBe(generated.alarms.length);

    // The generated bundle carries the corrected summary end to end.
    const bundleR1 = CUSTOM_BUNDLE.events.find((event) => event.rule_id === 'R1')!;
    expect(bundleR1.rule_summary).toBe(r1Generated.rule_summary);
  });

  test('getRuleSummary is the shared seam and defaults to legacy', () => {
    const r1Legacy = legacyDefault.events.find((event) => event.rule_id === 'R1')!;
    const r1Generated = generated.events.find((event) => event.rule_id === 'R1')!;
    expect(getRuleSummary('R1')).toBe(r1Legacy.rule_summary);
    expect(getRuleSummary('R1', 'legacy')).toBe(r1Legacy.rule_summary);
    expect(getRuleSummary('R1', 'generated')).toBe(r1Generated.rule_summary);
    expect(getRuleSummary('R2')).toBe(getRuleSummary('R2', 'generated'));
    expect(getRuleSummary('unknown')).toBe(getRuleSummary('unknown', 'generated'));
  });
});

// ---------------------------------------------------------------------------
// Public barrel
// ---------------------------------------------------------------------------

describe('public scenario barrel', () => {
  test('exports the scenario API and the new modules carry no Node imports', () => {
    expect(typeof generateScenario).toBe('function');
    expect(typeof validateScenarioConfig).toBe('function');
    expect(typeof randomScenarioConfig).toBe('function');
    expect(typeof diagnoseScenario).toBe('function');
    expect(typeof buildScenarioNarrative).toBe('function');
    expect(typeof buildEvidenceStats).toBe('function');
    expect(DEFAULT_PRESET).toEqual({ version: 1, preset: 'default' });

    for (const rel of ['src/scenario/generate.ts', 'src/scenario/index.ts']) {
      const source = readFileSync(join(ROOT, rel), 'utf-8');
      for (const match of source.matchAll(/from '([^']+)'/g)) {
        const specifier = match[1];
        expect(specifier.startsWith('node:')).toBe(false);
        expect(['fs', 'path', 'os', 'child_process', 'crypto']).not.toContain(specifier);
      }
    }
  });
});
