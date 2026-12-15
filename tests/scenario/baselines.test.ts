/**
 * tests/scenario/baselines.test.ts — dynamic baseline fit masks (Todo 4).
 *
 * Contract: generated baselines fit on every interval minus the windows
 * flagged `excludeFromBaseline` (default true for R1-R4/DQ1/DQ2/XC1/MN1,
 * default false for BEN1, explicit flag always wins), use null-excluding
 * mean/std, and throw a named validation error when a turbine keeps fewer
 * than 144 valid fit intervals. The preset keeps its legacy masks and
 * null-as-zero behavior (preset.ts, untouched here).
 */
import { describe, expect, test } from 'bun:test';
import { generateBaseWeather, TURBINE_IDS, TOTAL_INTERVALS } from '../../src/scenario/weather';
import { generateBaseTurbine } from '../../src/scenario/base';
import {
  applyInjections,
  baselineExcluded,
  buildGeneratedFitMasks,
  computeGeneratedBaselines,
  MIN_BASELINE_INTERVALS,
} from '../../src/scenario/inject';
import { computeBaselines } from '../../src/scenario/baselines';
import type { FitMasks } from '../../src/scenario/baselines';
import type { TurbineSeries } from '../../src/domain/types';
import type { Injection, ScenarioWindow } from '../../src/scenario/config';

const SEED = 20261213;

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

const W = (startDay: number, startHour: number, endDay: number, endHour: number): ScenarioWindow => ({
  startDay,
  startHour,
  endDay,
  endHour,
});

function windowStartEnd(window: ScenarioWindow): { start: number; count: number } {
  const start = Math.round(((window.startDay - 1) * 24 + window.startHour) * 6);
  const end = Math.round(((window.endDay - 1) * 24 + window.endHour) * 6);
  return { start, count: end - start };
}

describe('generated baseline fit masks', () => {
  test('fault windows are excluded by default, BEN1 windows are not', () => {
    const injections: Injection[] = [
      inj('a', 'R1', 'WT-01', W(5, 10, 5, 12), { oilResidualC: 11, vibAddMmS: 2 }),
      inj('b', 'BEN1', 'WT-02', W(6, 10, 6, 11), { recipe: 'A1' }),
    ];
    const masks = buildGeneratedFitMasks(injections);

    const r1 = windowStartEnd(injections[0].window as ScenarioWindow);
    for (let i = r1.start; i < r1.start + r1.count; i += 1) {
      expect(masks['WT-01'][i]).toBe(0);
    }
    expect(masks['WT-01'][r1.start - 1]).toBe(1);
    expect(masks['WT-01'][r1.start + r1.count]).toBe(1);

    const ben1 = windowStartEnd(injections[1].window as ScenarioWindow);
    for (let i = ben1.start; i < ben1.start + ben1.count; i += 1) {
      expect(masks['WT-02'][i]).toBe(1);
    }

    // Untouched turbines keep the full horizon.
    let fitCount = 0;
    for (let i = 0; i < TOTAL_INTERVALS; i += 1) fitCount += masks['WT-03'][i];
    expect(fitCount).toBe(TOTAL_INTERVALS);
  });

  test('an explicit excludeFromBaseline flag overrides the archetype default', () => {
    const injections: Injection[] = [
      inj('a', 'R1', 'WT-01', W(5, 10, 5, 12), { oilResidualC: 11, vibAddMmS: 2 }, false),
      inj('b', 'BEN1', 'WT-02', W(6, 10, 6, 11), { recipe: 'A1' }, true),
    ];
    expect(baselineExcluded(injections[0])).toBe(false);
    expect(baselineExcluded(injections[1])).toBe(true);

    const masks = buildGeneratedFitMasks(injections);
    const r1 = windowStartEnd(injections[0].window as ScenarioWindow);
    for (let i = r1.start; i < r1.start + r1.count; i += 1) {
      expect(masks['WT-01'][i]).toBe(1);
    }
    const ben1 = windowStartEnd(injections[1].window as ScenarioWindow);
    for (let i = ben1.start; i < ben1.start + ben1.count; i += 1) {
      expect(masks['WT-02'][i]).toBe(0);
    }
  });

  test('generated baselines exclude the flagged window exactly', () => {
    const injection = inj('a', 'R1', 'WT-01', W(5, 10, 5, 12), { oilResidualC: 11, vibAddMmS: 2 });
    const series = buildSeries();
    const baselines = computeGeneratedBaselines(series, [injection]);
    const wt01 = baselines.find((b) => b.turbineId === 'WT-01')!;

    // Hand-computed: mean of gb_oil_t over everything minus the window
    // (single injection per turbine, no nulls in the fit set).
    const { start, count } = windowStartEnd(injection.window as ScenarioWindow);
    let sum = 0;
    let n = 0;
    for (let i = 0; i < TOTAL_INTERVALS; i += 1) {
      if (i >= start && i < start + count) continue;
      sum += series['WT-01'].gb_oil_t[i];
      n += 1;
    }
    expect(n).toBe(TOTAL_INTERVALS - count);
    expect(wt01.baselines.gb_oil_t.mean).toBeCloseTo(sum / n, 10);
  });

  test('generated baselines exclude nulls; preset legacy counts them as zero', () => {
    // DQ2 gaps null 12 intervals; keep the window IN the fit
    // (excludeFromBaseline: false) so the null handling is observable.
    const injection = inj(
      'a', 'DQ2', 'WT-06', W(5, 0, 5, 3), { gapLengths: [6, 6] }, false,
    );
    const series = buildSeries();
    applyInjections(series, [injection], SEED);

    const generated = computeGeneratedBaselines(series, [injection]).find(
      (b) => b.turbineId === 'WT-06',
    )!;
    // Non-null mean over the whole horizon (nothing excluded).
    let sum = 0;
    let n = 0;
    for (let i = 0; i < TOTAL_INTERVALS; i += 1) {
      const value = series['WT-06'].wd[i];
      if (value === null) continue;
      sum += value;
      n += 1;
    }
    expect(n).toBe(TOTAL_INTERVALS - 12);
    expect(generated.baselines.wd.mean).toBeCloseTo(sum / n, 10);

    // Legacy null-as-zero behavior drags the wd mean toward zero.
    const masks: FitMasks = buildGeneratedFitMasks([injection]);
    const legacy = computeBaselines(series, masks, { nullAsZero: true }).find(
      (b) => b.turbineId === 'WT-06',
    )!;
    expect(legacy.baselines.wd.mean).toBeCloseTo(sum / TOTAL_INTERVALS, 10);
    expect(legacy.baselines.wd.mean).not.toBeCloseTo(generated.baselines.wd.mean, 10);
  });

  test('fewer than 144 valid fit intervals throws a named validation error', () => {
    const injection = inj('a', 'DQ2', 'WT-06', W(1, 0, 30, 23), { gapLengths: [6, 6] });
    const series = buildSeries();
    let error: Error | undefined;
    try {
      computeGeneratedBaselines(series, [injection]);
    } catch (thrown) {
      error = thrown as Error;
    }
    expect(error).toBeDefined();
    expect(error!.message).toContain('baseline validation error: WT-06');
    expect(error!.message).toContain(String(MIN_BASELINE_INTERVALS));
  });
});
