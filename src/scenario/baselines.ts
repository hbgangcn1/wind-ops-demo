/**
 * baselines.ts — per-turbine metric baselines over a fit mask.
 *
 * `computeBaselines` moved from scripts/generate-raw.ts with one change: the
 * fit membership test (`fitIndices.includes(i)`, ~O(n²) across all metrics) is
 * now a Uint8Array mask lookup. Value order is unchanged (filter keeps array
 * order). The legacy wart that nulls inside a fit window count as 0 is kept
 * for the preset through `nullAsZero: true`; generated scenarios pass false
 * to exclude null samples instead.
 *
 * Browser-safe (no Node globals).
 */
import type { BaselineSet, TurbineSeries } from '../domain/types';
import { TOTAL_INTERVALS, TURBINE_IDS } from './weather';

/** Metrics that get a mean/std baseline per turbine (order = JSON key order). */
export const BASELINE_METRICS = [
  'ws',
  'wd',
  'p',
  'pitch1',
  'pitch2',
  'pitch3',
  'pmc1',
  'pmc2',
  'pmc3',
  'nacelle_pos',
  'gb_oil_t',
  'gen_t',
  'vib',
  'amb_t',
] as const;

/** Per-turbine fit mask: 1 = interval is used for baseline fitting. */
export type FitMasks = Record<string, Uint8Array>;

export interface ComputeBaselinesOptions {
  /**
   * Legacy preset behavior: null samples stay in the fit set and coerce to
   * 0 in the mean/std arithmetic. `false` excludes nulls (generated
   * scenarios).
   */
  nullAsZero: boolean;
}

// ---------------------------------------------------------------------------
// Compute baselines (fit on clean data only)
// ---------------------------------------------------------------------------
export function computeBaselines(
  series: Record<string, TurbineSeries>,
  fitMasks: FitMasks,
  options: ComputeBaselinesOptions
): BaselineSet[] {
  const baselines: BaselineSet[] = [];

  for (const tid of TURBINE_IDS) {
    const s = series[tid];
    const fitMask = fitMasks[tid];

    // First/last fit interval define the reported fit window.
    let firstFit = -1;
    let lastFit = -1;
    for (let i = 0; i < TOTAL_INTERVALS; i++) {
      if (fitMask[i] === 1) {
        if (firstFit === -1) firstFit = i;
        lastFit = i;
      }
    }

    const baseline: BaselineSet = { turbineId: tid, fitWindow: { startTime: '', endTime: '' }, baselines: {} };

    for (const metric of BASELINE_METRICS) {
      const samples: (number | null)[] = (s as any)[metric];
      let values: number[];
      if (options.nullAsZero) {
        // Legacy preset behavior: nulls stay in the fit set and count as 0
        // (`a + null === a + 0` in the original arithmetic).
        values = samples.filter((_, i) => fitMask[i] === 1).map((v) => v ?? 0);
      } else {
        values = samples.filter((v, i): v is number => fitMask[i] === 1 && v !== null);
      }
      const mean = values.reduce((a: number, b: number) => a + b, 0) / values.length;
      const variance = values.reduce((a: number, b: number) => a + (b - mean) ** 2, 0) / values.length;
      const std = Math.sqrt(variance);
      baseline.baselines[metric] = { mean, std };
    }

    // Set fit window times
    if (firstFit !== -1) {
      baseline.fitWindow.startTime = s.t[firstFit];
      baseline.fitWindow.endTime = s.t[lastFit];
    }

    baselines.push(baseline);
  }

  return baselines;
}
