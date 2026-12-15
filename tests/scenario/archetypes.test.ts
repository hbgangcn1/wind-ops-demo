/**
 * tests/scenario/archetypes.test.ts — generic archetype injectors (Todo 4).
 *
 * Contract under test: every archetype, injected on an otherwise clean
 * turbine, must cross BOTH convergence layers — emit its intended raw alarm
 * run AND form the intended classified event — while the guard archetypes
 * must NOT leak into a fault rule (DQ1 ≠ R3, XC1 ≠ R4), a frozen pitch
 * channel must be rejected by the pitch_frozen guard, a below-band
 * magnitude must fall through to BEN1, and a zero-injection fleet must
 * produce zero alarms and zero events.
 */
import { describe, expect, test } from 'bun:test';
import { generateBaseWeather, TURBINE_IDS, powerCurve } from '../../src/scenario/weather';
import { generateBaseTurbine } from '../../src/scenario/base';
import { applyInjections, computeGeneratedBaselines, MIN_BASELINE_INTERVALS } from '../../src/scenario/inject';
import { convergeAll } from '../../src/domain/converge';
import type { TurbineSeries, CalendarEntry, EventRecord, RawAlarm } from '../../src/domain/types';
import type { Injection, ScenarioWindow } from '../../src/scenario/config';

const SEED = 20261213;

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function buildSeries(): Record<string, TurbineSeries> {
  const { timestamps, wsBase, wdBase, ambTBase } = generateBaseWeather(SEED);
  const series: Record<string, TurbineSeries> = {};
  for (const tid of TURBINE_IDS) {
    series[tid] = generateBaseTurbine(tid, timestamps, wsBase, wdBase, ambTBase);
  }
  return series;
}

function inj(
  id: string,
  archetype: string,
  turbineId: string,
  window: ScenarioWindow,
  magnitude: Record<string, unknown>,
  excludeFromBaseline?: boolean,
): Injection {
  const base: Record<string, unknown> = { id, archetype, turbineId, window, magnitude };
  if (excludeFromBaseline !== undefined) base.excludeFromBaseline = excludeFromBaseline;
  return base as Injection;
}

interface Scenario {
  series: Record<string, TurbineSeries>;
  calendar: CalendarEntry[];
  alarms: RawAlarm[];
  events: EventRecord[];
}

function runScenario(injections: Injection[]): Scenario {
  const series = buildSeries();
  const calendar = applyInjections(series, injections, SEED);
  const baselines = computeGeneratedBaselines(series, injections);
  const { alarms, events } = convergeAll(TURBINE_IDS.map((t) => series[t]), baselines, calendar);
  return { series, calendar, alarms, events };
}

function eventsOn(events: EventRecord[], turbineId: string): EventRecord[] {
  return events.filter((event) => event.turbineId === turbineId);
}

function alarmCount(alarms: RawAlarm[], turbineId: string, alarmType: string): number {
  return alarms.filter((alarm) => alarm.turbineId === turbineId && alarm.alarmType === alarmType).length;
}

function windowStart(window: ScenarioWindow): number {
  return Math.round(((window.startDay - 1) * 24 + window.startHour) * 6);
}

const W = (startDay: number, startHour: number, endDay: number, endHour: number): ScenarioWindow => ({
  startDay,
  startHour,
  endDay,
  endHour,
});

// ---------------------------------------------------------------------------
// Fault archetypes: intended alarm run + intended rule/classification
// ---------------------------------------------------------------------------

describe('archetype injectors — confirmed fault rules', () => {
  test('R1 crosses both layers on a clean turbine (A1 run + R1 confirmed)', () => {
    const window = W(5, 10, 5, 12); // 12 intervals
    const injection = inj('inj-r1', 'R1', 'WT-01', window, { oilResidualC: 11, vibAddMmS: 2 });
    const { series, alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-01', 'A1')).toBeGreaterThanOrEqual(6);
    const turbineEvents = eventsOn(events, 'WT-01');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('R1');
    expect(turbineEvents[0].classification).toBe('confirmed_anomaly');
    expect(events).toHaveLength(1);

    // Injector contract: residual (value − baseline mean) stays above +8°C
    // for the whole window (that is what makes the ≥12-interval hot run).
    const baselineMean = computeGeneratedBaselines(series, [injection]).find(
      (b) => b.turbineId === 'WT-01',
    )!.baselines.gb_oil_t.mean;
    const start = windowStart(window);
    for (let j = 0; j < 12; j += 1) {
      expect(series['WT-01'].gb_oil_t[start + j] - baselineMean).toBeGreaterThan(8);
    }
  });

  test('R2 crosses both layers (A3 run + R2 confirmed) with the pitch_frozen guard avoided', () => {
    const injection = inj('inj-r2', 'R2', 'WT-02', W(6, 10, 6, 11), { asymDeg: 3, pmcRatio: 2.5 });
    const { alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-02', 'A3')).toBeGreaterThanOrEqual(6);
    const turbineEvents = eventsOn(events, 'WT-02');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('R2');
    expect(turbineEvents[0].classification).toBe('confirmed_anomaly');
    expect(events).toHaveLength(1);
  });

  test('R3 forms three separated qualifying runs (A4 run + R3 confirmed)', () => {
    const injection = inj('inj-r3', 'R3', 'WT-03', W(7, 0, 7, 32 / 6), { biasDeg: 13, spikeDeg: 26 });
    const { alarms, events } = runScenario([injection]);

    // 3 runs × 6 spike intervals emit A4.
    expect(alarmCount(alarms, 'WT-03', 'A4')).toBeGreaterThanOrEqual(18);
    const turbineEvents = eventsOn(events, 'WT-03');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('R3');
    expect(turbineEvents[0].classification).toBe('confirmed_anomaly');
    expect(events).toHaveLength(1);
  });

  test('R4 crosses both layers (A5 run + R4 confirmed) without a cap signature', () => {
    const injection = inj('inj-r4', 'R4', 'WT-04', W(8, 10, 8, 12), { deficitPct: -20 });
    const { series, alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-04', 'A5')).toBeGreaterThanOrEqual(6);
    const turbineEvents = eventsOn(events, 'WT-04');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('R4');
    expect(turbineEvents[0].classification).toBe('confirmed_anomaly');
    expect(events).toHaveLength(1);

    // Whole window is Region 2 and carries the configured deficit.
    const start = windowStart(injection.window as ScenarioWindow);
    for (let j = 0; j < 12; j += 1) {
      const ws = series['WT-04'].ws[start + j];
      expect(ws).toBeGreaterThanOrEqual(3);
      expect(ws).toBeLessThan(12);
      if (j >= 6) {
        const expected = powerCurve(ws);
        expect(series['WT-04'].p[start + j] / expected).toBeCloseTo(0.8, 5);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Data-quality / constraint / maintenance archetypes
// ---------------------------------------------------------------------------

describe('archetype injectors — non-fault classifications', () => {
  test('DQ1 emits an A4 run and classifies as data_quality, never R3', () => {
    const injection = inj('inj-dq1', 'DQ1', 'WT-05', W(9, 6, 9, 9), { frozenWdDeg: 200, nacelleOffsetDeg: 25 });
    const { series, alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-05', 'A4')).toBeGreaterThanOrEqual(6);
    const turbineEvents = eventsOn(events, 'WT-05');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('DQ1');
    expect(turbineEvents[0].classification).toBe('data_quality');
    // Guard case: the frozen vane must NOT be read as a yaw fault.
    expect(turbineEvents.some((e) => e.rule_id === 'R3')).toBe(false);

    // Vane reads a constant; the nacelle steps away and back (motion proof).
    const start = windowStart(injection.window as ScenarioWindow);
    expect(series['WT-05'].wd[start]).toBe(200);
    expect(series['WT-05'].nacelle_pos[start]).toBe(225);
    expect(series['WT-05'].nacelle_pos[start + 10]).toBe(200);
  });

  test('DQ2 nulls each gap inside the window and adds a data_quality calendar entry', () => {
    const injection = inj('inj-dq2', 'DQ2', 'WT-06', W(10, 0, 10, 3), { gapLengths: [6, 8] });
    const { series, calendar, alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-06', 'A6')).toBeGreaterThanOrEqual(2);
    const turbineEvents = eventsOn(events, 'WT-06');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('DQ2');
    expect(turbineEvents[0].classification).toBe('data_quality');

    // First gap [0,6): nulled metrics + nodata; separator at [6,8) is live.
    const start = windowStart(injection.window as ScenarioWindow);
    expect(series['WT-06'].st[start]).toBe('nodata');
    expect(series['WT-06'].ws[start]).toBeNull();
    expect(series['WT-06'].gb_oil_t[start + 5]).toBeNull();
    expect(series['WT-06'].st[start + 6]).not.toBe('nodata');

    expect(calendar).toHaveLength(1);
    expect(calendar[0].type).toBe('data_quality');
    expect(calendar[0].turbineId).toBe('WT-06');
    expect(calendar[0].startTime).toBe(series['WT-06'].t[start]);
  });

  test('XC1 emits an A5 run and classifies as external_constraint, never R4', () => {
    const injection = inj('inj-xc1', 'XC1', 'WT-07', W(11, 13, 11, 14), { capFraction: 0.6 });
    const { series, calendar, alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-07', 'A5')).toBeGreaterThanOrEqual(6);
    const turbineEvents = eventsOn(events, 'WT-07');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('XC1');
    expect(turbineEvents[0].classification).toBe('external_constraint');
    // Guard case: the constant cap fraction must NOT be read as a power fault.
    expect(turbineEvents.some((e) => e.rule_id === 'R4')).toBe(false);

    const start = windowStart(injection.window as ScenarioWindow);
    expect(series['WT-07'].st[start]).toBe('curtail');
    expect(series['WT-07'].p[start]).toBeCloseTo(powerCurve(series['WT-07'].ws[start]) * 0.6, 5);

    expect(calendar).toHaveLength(1);
    expect(calendar[0].type).toBe('curtailment');
    expect(calendar[0].turbineId).toBe('WT-07');
  });

  test('MN1 drives status transitions classified as maintenance with a calendar entry', () => {
    const injection = inj('inj-mn1', 'MN1', 'WT-08', W(12, 8, 12, 9), {});
    const { series, calendar, alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-08', 'A8')).toBeGreaterThanOrEqual(2);
    const turbineEvents = eventsOn(events, 'WT-08');
    expect(turbineEvents).toHaveLength(1);
    expect(turbineEvents[0].rule_id).toBe('MN1');
    expect(turbineEvents[0].classification).toBe('maintenance');

    const start = windowStart(injection.window as ScenarioWindow);
    expect(series['WT-08'].st[start]).toBe('maintenance');
    expect(series['WT-08'].p[start]).toBe(0);
    expect(series['WT-08'].ws[start]).toBe(0);

    expect(calendar).toHaveLength(1);
    expect(calendar[0].type).toBe('maintenance');
    expect(calendar[0].turbineId).toBe('WT-08');
  });
});

// ---------------------------------------------------------------------------
// BEN1 — every shipped recipe stays below the rule minimums
// ---------------------------------------------------------------------------

describe('archetype injectors — BEN1 short recipes', () => {
  const RECIPES: Array<{ recipe: string; alarmType: string; count: number }> = [
    { recipe: 'A1', alarmType: 'A1', count: 6 },
    { recipe: 'A2', alarmType: 'A2', count: 6 },
    { recipe: 'A3', alarmType: 'A3', count: 4 },
    { recipe: 'A4', alarmType: 'A4', count: 6 },
    { recipe: 'A5', alarmType: 'A5', count: 6 },
  ];

  for (const { recipe, alarmType, count } of RECIPES) {
    test(`BEN1 recipe ${recipe} emits ${alarmType} x${count} and stays dismissed_benign`, () => {
      const injection = inj(`inj-ben1-${recipe.toLowerCase()}`, 'BEN1', 'WT-09', W(13, 10, 13, 11), { recipe });
      const { alarms, events } = runScenario([injection]);

      expect(alarmCount(alarms, 'WT-09', alarmType)).toBe(count);
      const turbineEvents = eventsOn(events, 'WT-09');
      expect(turbineEvents).toHaveLength(1);
      expect(turbineEvents[0].rule_id).toBe('BEN1');
      expect(turbineEvents[0].classification).toBe('dismissed_benign');
      expect(events).toHaveLength(1);
    });
  }
});

// ---------------------------------------------------------------------------
// Guard and negative cases
// ---------------------------------------------------------------------------

describe('archetype injectors — guards and negative cases', () => {
  test('zero injections leave the clean fleet at 0 alarms / 0 events', () => {
    const { alarms, events } = runScenario([]);
    expect(alarms).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  test('R2 with a frozen pitch channel is rejected by the pitch_frozen guard', () => {
    const window = W(6, 10, 6, 14); // 24 intervals >= frozen-run minimum 18
    const injection = inj('inj-r2-frozen', 'R2', 'WT-02', window, { asymDeg: 3, pmcRatio: 2.5 });
    const series = buildSeries();
    applyInjections(series, [injection], SEED);
    // Freeze all three pitch channels across the window (strip every jitter).
    const start = windowStart(window);
    for (let j = 0; j < 24; j += 1) {
      series['WT-02'].pitch1[start + j] = 5;
      series['WT-02'].pitch2[start + j] = 5 + 3;
      series['WT-02'].pitch3[start + j] = 5;
    }
    const baselines = computeGeneratedBaselines(series, [injection]);
    const { alarms, events } = convergeAll(TURBINE_IDS.map((t) => series[t]), baselines, []);

    expect(alarmCount(alarms, 'WT-02', 'A3')).toBeGreaterThanOrEqual(6);
    const turbineEvents = eventsOn(events, 'WT-02');
    // The alarms survive (raw layer crossed) but the guard diverts the
    // confirmation: no R2 event, the runs fall to BEN1.
    expect(turbineEvents.some((e) => e.rule_id === 'R2')).toBe(false);
    expect(turbineEvents.some((e) => e.classification === 'confirmed_anomaly')).toBe(false);
    expect(turbineEvents.some((e) => e.rule_id === 'BEN1')).toBe(true);
  });

  test('a below-band R1 magnitude never confirms R1', () => {
    // oilResidualC 5 < 8: no ≥12-interval residual run exists even though the
    // A1 trigger block still crosses the raw threshold.
    const injection = inj('inj-r1-low', 'R1', 'WT-01', W(5, 10, 5, 12), { oilResidualC: 5, vibAddMmS: 0.2 });
    const { alarms, events } = runScenario([injection]);

    expect(alarmCount(alarms, 'WT-01', 'A1')).toBeGreaterThanOrEqual(6);
    const turbineEvents = eventsOn(events, 'WT-01');
    expect(turbineEvents.some((e) => e.rule_id === 'R1')).toBe(false);
    expect(turbineEvents.some((e) => e.classification === 'confirmed_anomaly')).toBe(false);
    expect(turbineEvents.some((e) => e.rule_id === 'BEN1')).toBe(true);
  });

  test('a below-band R4 magnitude never confirms R4', () => {
    // deficitPct -8 > -10%: no qualifying deficit interval exists.
    const injection = inj('inj-r4-low', 'R4', 'WT-04', W(8, 10, 8, 12), { deficitPct: -8 });
    const { events } = runScenario([injection]);

    const turbineEvents = eventsOn(events, 'WT-04');
    expect(turbineEvents.some((e) => e.rule_id === 'R4')).toBe(false);
    expect(turbineEvents.some((e) => e.classification === 'confirmed_anomaly')).toBe(false);
    expect(turbineEvents.some((e) => e.rule_id === 'BEN1')).toBe(true);
  });

  test('baseline validation error names the turbine when windows starve the fit', () => {
    // One DQ2 window covering (almost) the whole horizon leaves < 144 fit
    // intervals on its turbine.
    const injection = inj('inj-dq2-huge', 'DQ2', 'WT-06', W(1, 0, 30, 23), { gapLengths: [6, 6] });
    const series = buildSeries();
    expect(() => computeGeneratedBaselines(series, [injection])).toThrow(/baseline validation error: WT-06/);
    expect(MIN_BASELINE_INTERVALS).toBe(144);
  });
});
