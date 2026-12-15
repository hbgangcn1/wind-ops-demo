/**
 * tests/scenario/random.test.ts — the deterministic randomizer (Todo 4).
 *
 * Contract: randomScenarioConfig(seed) is a pure function of the seed, and
 * every produced config passes the full schema validation (which already
 * encodes window bounds, magnitude bands, per-archetype minimum window
 * lengths and same-turbine window overlap). Additionally: the slot layout
 * (7..10 slots of R1-R4/DQ1/DQ2/XC1/MN1/BEN1×2 with 0-3 emptied), distinct
 * turbines (non-overlap per turbine for free), startDay >= 4 and R4
 * windows >= 24 intervals are asserted explicitly.
 */
import { describe, expect, test } from 'bun:test';
import { randomScenarioConfig } from '../../src/scenario/random';
import {
  MAGNITUDE_BANDS,
  MAX_INJECTIONS,
  validateScenarioConfig,
  windowIntervals,
} from '../../src/scenario/config';
import type { Injection } from '../../src/scenario/config';

const SEEDS = [0, 1, 2, 3, 7, 42, 999, 20261213, 4294967295];

describe('randomScenarioConfig', () => {
  test('is deterministic for the same seed (deep equal)', () => {
    for (const seed of SEEDS) {
      expect(randomScenarioConfig(seed)).toEqual(randomScenarioConfig(seed));
    }
  });

  test('different seeds produce different layouts', () => {
    expect(randomScenarioConfig(1)).not.toEqual(randomScenarioConfig(2));
  });

  test('every produced config passes full schema validation', () => {
    for (const seed of SEEDS) {
      const config = randomScenarioConfig(seed);
      const result = validateScenarioConfig(config);
      if (!result.ok) {
        throw new Error(`seed ${seed} produced an invalid config: ${JSON.stringify(result.errors)}`);
      }
      expect(result.config).toEqual(config);
    }
  });

  test('slot layout: 7..10 injections, every archetype id unique', () => {
    for (const seed of SEEDS) {
      const { injections } = randomScenarioConfig(seed);
      expect(injections.length).toBeGreaterThanOrEqual(10 - 3);
      expect(injections.length).toBeLessThanOrEqual(10);
      expect(injections.length).toBeLessThanOrEqual(MAX_INJECTIONS);
      const ids = injections.map((injection) => injection.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  test('turbines are distinct across slots (non-overlapping windows per turbine)', () => {
    for (const seed of SEEDS) {
      const { injections } = randomScenarioConfig(seed);
      const turbines = injections.map((injection) => injection.turbineId);
      expect(new Set(turbines).size).toBe(turbines.length);
    }
  });

  test('windows start on day >= 4 and R4 windows hold >= 24 intervals', () => {
    for (const seed of SEEDS) {
      const { injections } = randomScenarioConfig(seed);
      for (const injection of injections) {
        expect(injection.window.startDay).toBeGreaterThanOrEqual(4);
        if (injection.archetype === 'R4') {
          expect(windowIntervals(injection.window)).toBeGreaterThanOrEqual(24);
        }
        // End stays inside the horizon (validation re-checks the exact bound).
        expect(injection.window.endDay).toBeLessThanOrEqual(30);
      }
    }
  });

  test('magnitudes stay inside the config bands', () => {
    for (const seed of SEEDS) {
      for (const injection of randomScenarioConfig(seed).injections) {
        assertMagnitudeInBand(injection);
      }
    }
  });

  test('DQ2 gaps fit inside their window', () => {
    for (const seed of SEEDS) {
      const dq2s = randomScenarioConfig(seed).injections.filter(
        (injection) => injection.archetype === 'DQ2',
      );
      for (const injection of dq2s) {
        const gaps = (injection.magnitude as { gapLengths: number[] }).gapLengths;
        const total = gaps.reduce((sum, gap) => sum + gap, 0);
        expect(gaps.length).toBeGreaterThanOrEqual(MAGNITUDE_BANDS.DQ2.gapCount.min);
        expect(gaps.length).toBeLessThanOrEqual(MAGNITUDE_BANDS.DQ2.gapCount.max);
        expect(total).toBeLessThanOrEqual(windowIntervals(injection.window));
        for (const gap of gaps) {
          expect(gap).toBeGreaterThanOrEqual(MAGNITUDE_BANDS.DQ2.gapLengths.min);
          expect(gap).toBeLessThanOrEqual(MAGNITUDE_BANDS.DQ2.gapLengths.max);
        }
      }
    }
  });
});

function assertMagnitudeInBand(injection: Injection): void {
  switch (injection.archetype) {
    case 'R1': {
      const band = MAGNITUDE_BANDS.R1;
      expect(injection.magnitude.oilResidualC).toBeGreaterThanOrEqual(band.oilResidualC.min);
      expect(injection.magnitude.oilResidualC).toBeLessThanOrEqual(band.oilResidualC.max);
      expect(injection.magnitude.vibAddMmS).toBeGreaterThanOrEqual(band.vibAddMmS.min);
      expect(injection.magnitude.vibAddMmS).toBeLessThanOrEqual(band.vibAddMmS.max);
      break;
    }
    case 'R2': {
      const band = MAGNITUDE_BANDS.R2;
      expect(injection.magnitude.asymDeg).toBeGreaterThanOrEqual(band.asymDeg.min);
      expect(injection.magnitude.asymDeg).toBeLessThanOrEqual(band.asymDeg.max);
      expect(injection.magnitude.pmcRatio).toBeGreaterThanOrEqual(band.pmcRatio.min);
      expect(injection.magnitude.pmcRatio).toBeLessThanOrEqual(band.pmcRatio.max);
      break;
    }
    case 'R3': {
      const band = MAGNITUDE_BANDS.R3;
      expect(injection.magnitude.biasDeg).toBeGreaterThanOrEqual(band.biasDeg.min);
      expect(injection.magnitude.biasDeg).toBeLessThanOrEqual(band.biasDeg.max);
      expect(injection.magnitude.spikeDeg).toBeGreaterThanOrEqual(band.spikeDeg.min);
      expect(injection.magnitude.spikeDeg).toBeLessThanOrEqual(band.spikeDeg.max);
      break;
    }
    case 'R4': {
      const band = MAGNITUDE_BANDS.R4;
      expect(injection.magnitude.deficitPct).toBeGreaterThanOrEqual(band.deficitPct.min);
      expect(injection.magnitude.deficitPct).toBeLessThanOrEqual(band.deficitPct.max);
      break;
    }
    case 'DQ1': {
      const band = MAGNITUDE_BANDS.DQ1;
      expect(injection.magnitude.frozenWdDeg).toBeGreaterThanOrEqual(band.frozenWdDeg.min);
      expect(injection.magnitude.frozenWdDeg).toBeLessThanOrEqual(band.frozenWdDeg.max);
      expect(injection.magnitude.nacelleOffsetDeg).toBeGreaterThanOrEqual(band.nacelleOffsetDeg.min);
      expect(injection.magnitude.nacelleOffsetDeg).toBeLessThanOrEqual(band.nacelleOffsetDeg.max);
      break;
    }
    case 'XC1': {
      const band = MAGNITUDE_BANDS.XC1;
      expect(injection.magnitude.capFraction).toBeGreaterThanOrEqual(band.capFraction.min);
      expect(injection.magnitude.capFraction).toBeLessThanOrEqual(band.capFraction.max);
      break;
    }
    case 'MN1':
    case 'DQ2':
    case 'BEN1':
      // DQ2 is covered by its own test; MN1 has no magnitude; BEN1 recipes
      // are enumerated by the schema.
      break;
  }
}
