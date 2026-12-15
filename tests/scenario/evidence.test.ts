/**
 * tests/scenario/evidence.test.ts — pure evidence statistics (Todo 4).
 *
 * Preset parity: over the shipped preset inputs the module reproduces the
 * exact values the diagnosis page renders today — WT-02 frozen 312.4° /
 * 9 h / 25° nacelle motion, WT-06 72 nodata / 20 longest run, WT-08 18
 * curtail intervals / 0.6 cap ratio, WT-10's benign A2 event on gen_t, and
 * WT-03's oil 44.08→54.71 / vib 1.81→3.82.
 *
 * Generated dynamics: the same functions over an injected scenario derive
 * every value from the data (frozen reading 200°, timestamps as labels) and
 * contain no preset literal (312.4 / D9 / D17).
 */
import { describe, expect, test } from 'bun:test';
import { generatePresetRaw } from '../../src/scenario/preset';
import { generateBaseWeather, TURBINE_IDS } from '../../src/scenario/weather';
import { generateBaseTurbine } from '../../src/scenario/base';
import { applyInjections, computeGeneratedBaselines } from '../../src/scenario/inject';
import { convergeAll } from '../../src/domain/converge';
import { buildEvidenceStats } from '../../src/scenario/evidence';
import type { EvidenceStat } from '../../src/scenario/evidence';
import type { CalendarEntry, EventRecord, RawAlarm, TurbineSeries } from '../../src/domain/types';
import type { Injection, ScenarioWindow } from '../../src/scenario/config';

const SEED = 20261213;

function statById(stats: EvidenceStat[], id: string): EvidenceStat {
  const stat = stats.find((candidate) => candidate.id === id);
  if (stat === undefined) throw new Error(`missing stat ${id}`);
  return stat;
}

// ---------------------------------------------------------------------------
// Preset parity
// ---------------------------------------------------------------------------

const PRESET = generatePresetRaw();
const PRESET_CONVERGED = convergeAll(
  TURBINE_IDS.map((tid) => PRESET.series[tid]),
  PRESET.baselines,
  PRESET.calendar,
);

function presetStats(turbineId: string, ruleId: string, event?: EventRecord): EvidenceStat[] {
  const target =
    event ??
    PRESET_CONVERGED.events.find((e) => e.turbineId === turbineId && e.rule_id === ruleId)!;
  return buildEvidenceStats({
    event: target,
    series: PRESET.series[turbineId],
    baseline: PRESET.baselines.find((b) => b.turbineId === turbineId)!,
    alarms: PRESET_CONVERGED.alarms as RawAlarm[],
    calendar: PRESET.calendar,
  });
}

describe('buildEvidenceStats — preset parity', () => {
  test('WT-02 DQ1: frozen 312.4° for 9 h with 25° nacelle motion', () => {
    const stats = presetStats('WT-02', 'DQ1');
    expect(statById(stats, 'frozen-reading').observed).toBe(312.4);
    expect(statById(stats, 'frozen-duration').observed).toBe(9);
    expect(statById(stats, 'nacelle-motion').observed).toBe(25);
    expect(statById(stats, 'raw-alarms').observed).toBe(24);
  });

  test('WT-03 R1: oil 44.08→54.71, vib 1.81→3.82, ambient ~unchanged', () => {
    const stats = presetStats('WT-03', 'R1');
    expect(statById(stats, 'oil').baseline).toBeCloseTo(44.08, 2);
    expect(statById(stats, 'oil').observed).toBeCloseTo(54.71, 2);
    expect(statById(stats, 'vibration').baseline).toBeCloseTo(1.81, 2);
    expect(statById(stats, 'vibration').observed).toBeCloseTo(3.82, 2);
    expect(statById(stats, 'ambient').deviation).toBeCloseTo(0.1, 2);
    expect(statById(stats, 'raw-alarms').observed).toBe(64);
  });

  test('WT-06 DQ2: 72 nodata intervals, longest run 20', () => {
    const stats = presetStats('WT-06', 'DQ2');
    expect(statById(stats, 'missing-total').observed).toBe(72);
    expect(statById(stats, 'missing-run').observed).toBe(20);
  });

  test('WT-08 XC1: 18 curtail intervals at a 0.6 cap ratio', () => {
    const stats = presetStats('WT-08', 'XC1');
    expect(statById(stats, 'curtail-duration').observed).toBe(18);
    expect(statById(stats, 'cap-ratio').observed).toBe(0.6);
  });

  test('WT-01 MN1: maintenance window duration from the calendar entry', () => {
    const stats = presetStats('WT-01', 'MN1');
    expect(statById(stats, 'maintenance-window').observed).toBe(33);
  });

  test('WT-10 BEN1: A2 alarm event uses gen winding temperature', () => {
    const a2Event = PRESET_CONVERGED.events
      .filter((e) => e.turbineId === 'WT-10' && e.rule_id === 'BEN1')
      .find((e) =>
        e.raw_alarm_ids.some((alarmId) =>
          PRESET_CONVERGED.alarms.find((a) => a.alarmId === alarmId)?.alarmType === 'A2',
        ),
      )!;
    const a4Event = PRESET_CONVERGED.events
      .filter((e) => e.turbineId === 'WT-10' && e.rule_id === 'BEN1')
      .find((e) =>
        e.raw_alarm_ids.some((alarmId) =>
          PRESET_CONVERGED.alarms.find((a) => a.alarmId === alarmId)?.alarmType === 'A4',
        ),
      )!;

    const a2Stats = presetStats('WT-10', 'BEN1', a2Event);
    expect(statById(a2Stats, 'benign-temperature').metric).toBe('发电机温度');
    expect(statById(a2Stats, 'benign-temperature').observed).toBe(115);
    expect(statById(a2Stats, 'benign-duration').observed).toBe(1);

    const a4Stats = presetStats('WT-10', 'BEN1', a4Event);
    expect(statById(a4Stats, 'benign-temperature').metric).toBe('齿轮箱油温');
  });
});

// ---------------------------------------------------------------------------
// Generated dynamics
// ---------------------------------------------------------------------------

interface GeneratedFixture {
  series: Record<string, TurbineSeries>;
  calendar: CalendarEntry[];
  alarms: RawAlarm[];
  events: EventRecord[];
}

function buildBase(): Record<string, TurbineSeries> {
  const { timestamps, wsBase, wdBase, ambTBase } = generateBaseWeather(SEED);
  const series: Record<string, TurbineSeries> = {};
  for (const tid of TURBINE_IDS) {
    series[tid] = generateBaseTurbine(tid, timestamps, wsBase, wdBase, ambTBase);
  }
  return series;
}

function runGenerated(injections: Injection[]): GeneratedFixture {
  const series = buildBase();
  const calendar = applyInjections(series, injections, SEED);
  const baselines = computeGeneratedBaselines(series, injections);
  const { alarms, events } = convergeAll(TURBINE_IDS.map((t) => series[t]), baselines, calendar);
  return { series, calendar, alarms, events };
}

function inj(
  id: string,
  archetype: string,
  turbineId: string,
  window: ScenarioWindow,
  magnitude: Record<string, unknown>,
): Injection {
  return { id, archetype, turbineId, window, magnitude } as Injection;
}

const W = (startDay: number, startHour: number, endDay: number, endHour: number): ScenarioWindow => ({
  startDay,
  startHour,
  endDay,
  endHour,
});

function generatedStats(fixture: GeneratedFixture, turbineId: string, ruleId: string): EvidenceStat[] {
  const event = fixture.events.find((e) => e.turbineId === turbineId && e.rule_id === ruleId)!;
  return buildEvidenceStats({
    event,
    series: fixture.series[turbineId],
    baseline: computeGeneratedBaselines(fixture.series, []).find((b) => b.turbineId === turbineId)!,
    alarms: fixture.alarms,
    calendar: fixture.calendar,
  });
}

describe('buildEvidenceStats — generated scenarios are dynamic', () => {
  test('DQ1 evidence derives from the injected frozen reading, not a preset literal', () => {
    const fixture = runGenerated([
      inj('g-dq1', 'DQ1', 'WT-05', W(9, 6, 9, 9), { frozenWdDeg: 200, nacelleOffsetDeg: 25 }),
    ]);
    const stats = generatedStats(fixture, 'WT-05', 'DQ1');

    expect(statById(stats, 'frozen-reading').observed).toBe(200);
    expect(statById(stats, 'frozen-duration').observed).toBe(3); // 18 intervals
    expect(statById(stats, 'nacelle-motion').observed).toBe(25);

    // Labels carry real timestamps, not preset day labels.
    expect(statById(stats, 'frozen-reading').timeLabel).toContain('2026-01-09');
    const flat = JSON.stringify(stats);
    expect(flat).not.toContain('312.4');
    expect(flat).not.toContain('D9');
    expect(flat).not.toContain('D17');
  });

  test('DQ2 evidence aggregates the injected gaps inside the event window', () => {
    const fixture = runGenerated([
      inj('g-dq2', 'DQ2', 'WT-06', W(10, 0, 10, 3), { gapLengths: [6, 8] }),
    ]);
    const stats = generatedStats(fixture, 'WT-06', 'DQ2');
    expect(statById(stats, 'missing-total').observed).toBe(14);
    expect(statById(stats, 'missing-run').observed).toBe(8);
  });

  test('R1 evidence carries the injected residual on a clean turbine', () => {
    const fixture = runGenerated([
      inj('g-r1', 'R1', 'WT-01', W(5, 10, 5, 12), { oilResidualC: 11, vibAddMmS: 2 }),
    ]);
    const stats = generatedStats(fixture, 'WT-01', 'R1');
    expect(statById(stats, 'oil').deviation).toBeGreaterThan(10);
    expect(statById(stats, 'vibration').deviation).toBeGreaterThan(1.5);
    expect(statById(stats, 'raw-alarms').observed).toBe(6);
  });

  test('BEN1 temperature metric follows the event alarm types (A2 vs A1)', () => {
    const a2 = runGenerated([inj('g-ben1-a2', 'BEN1', 'WT-09', W(13, 10, 13, 11), { recipe: 'A2' })]);
    const a2Stats = generatedStats(a2, 'WT-09', 'BEN1');
    expect(statById(a2Stats, 'benign-temperature').metric).toBe('发电机温度');
    expect(statById(a2Stats, 'benign-temperature').observed).toBe(115);

    const a1 = runGenerated([inj('g-ben1-a1', 'BEN1', 'WT-09', W(13, 10, 13, 11), { recipe: 'A1' })]);
    const a1Stats = generatedStats(a1, 'WT-09', 'BEN1');
    expect(statById(a1Stats, 'benign-temperature').metric).toBe('齿轮箱油温');
    expect(statById(a1Stats, 'benign-temperature').observed).toBe(78);
  });

  test('MN1 evidence reads the injection calendar window', () => {
    const fixture = runGenerated([inj('g-mn1', 'MN1', 'WT-08', W(12, 8, 12, 9), {})]);
    const stats = generatedStats(fixture, 'WT-08', 'MN1');
    expect(statById(stats, 'maintenance-window').observed).toBe(1);
    expect(statById(stats, 'maintenance-window').timeLabel).toContain('2026-01-12 08:00');
  });

  test('XC1 evidence exposes the injected cap fraction', () => {
    const fixture = runGenerated([inj('g-xc1', 'XC1', 'WT-07', W(11, 13, 11, 14), { capFraction: 0.6 })]);
    const stats = generatedStats(fixture, 'WT-07', 'XC1');
    expect(statById(stats, 'curtail-duration').observed).toBe(6);
    expect(statById(stats, 'cap-ratio').observed).toBeCloseTo(0.6, 2);
  });
});

// ---------------------------------------------------------------------------
// Todo 9 — the diagnosis timeline renders these stats directly
// ---------------------------------------------------------------------------

describe('buildEvidenceStats — page-wiring parity (Todo 9)', () => {
  test('preset method copy carries no D9/D17/全日/18-interval literals', () => {
    const dq1 = JSON.stringify(presetStats('WT-02', 'DQ1'));
    expect(dq1).not.toContain('D9');
    expect(dq1).not.toContain('全日');
    // The frozen reading itself is still data (312.4° is the shipped value);
    // only the hardcoded day/reading labels are gone.
    expect(statById(presetStats('WT-02', 'DQ1'), 'frozen-reading').observed).toBe(312.4);

    const dq2 = JSON.stringify(presetStats('WT-06', 'DQ2'));
    expect(dq2).not.toContain('D17');
    expect(dq2).not.toContain('全日');

    const xc1 = JSON.stringify(presetStats('WT-08', 'XC1'));
    expect(xc1).not.toContain('18 个即 3 小时');
  });

  test('benign temperature metric follows the alarm types, not the turbine id (WT-10 with A1)', () => {
    // The old page hard-coded gen_t for turbine WT-10; the alarm-type rule
    // picks gb_oil_t for an A1 recipe even on WT-10.
    const fixture = runGenerated([inj('g-wt10-a1', 'BEN1', 'WT-10', W(13, 10, 13, 11), { recipe: 'A1' })]);
    const stats = generatedStats(fixture, 'WT-10', 'BEN1');
    expect(statById(stats, 'benign-temperature').metric).toBe('齿轮箱油温');
    expect(statById(stats, 'benign-temperature').observed).toBe(78);
  });

  test('generated R2 pitch asymmetry and motor current come from the injected data', () => {
    const fixture = runGenerated([inj('g-r2', 'R2', 'WT-02', W(6, 10, 6, 11), { asymDeg: 3, pmcRatio: 2.5 })]);
    const stats = generatedStats(fixture, 'WT-02', 'R2');
    expect(statById(stats, 'pitch-asymmetry').observed).toBeGreaterThan(2.5);
    expect(statById(stats, 'pitch-asymmetry').observed).toBeLessThan(3.5);
    expect(statById(stats, 'pmc2').deviation).toBeGreaterThan(0);
  });

  test('generated R3 yaw error and R4 power ratio are computed, not quoted', () => {
    const r3 = runGenerated([inj('g-r3', 'R3', 'WT-03', W(7, 0, 7, 32 / 6), { biasDeg: 13, spikeDeg: 26 })]);
    const r3Stats = generatedStats(r3, 'WT-03', 'R3');
    expect(statById(r3Stats, 'yaw-event').observed).toBeGreaterThan(10);
    expect(statById(r3Stats, 'yaw-alarm').observed).toBeGreaterThan(statById(r3Stats, 'yaw-alarm').baseline);

    const r4 = runGenerated([inj('g-r4', 'R4', 'WT-04', W(8, 10, 8, 12), { deficitPct: -20 })]);
    const r4Stats = generatedStats(r4, 'WT-04', 'R4');
    expect(statById(r4Stats, 'power-ratio').observed).toBeLessThan(0.9);
    expect(statById(r4Stats, 'power-ratio').observed).toBeGreaterThan(0.6);
  });
});
