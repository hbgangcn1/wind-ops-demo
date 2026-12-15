/**
 * tests/scenario/config.test.ts — ScenarioConfig schema + validation contract.
 *
 * Every failure case asserts the EXACT offending field path and error code
 * (never truthiness) and that validation never throws.
 */
import { describe, expect, test } from 'bun:test';
import {
  ARCHETYPES,
  MAX_INJECTIONS,
  ScenarioConfigZ,
  validateScenarioConfig,
  windowIntervals,
} from '../../src/scenario/config';
import type {
  ScenarioConfig,
  ScenarioErrorCode,
  ScenarioFieldError,
  ScenarioValidationResult,
} from '../../src/scenario/config';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PRESET_CONFIG = { version: 1, preset: 'default' } as const;

const FLEET = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

function customConfig(injections: unknown[], seed = 20261213): unknown {
  return { version: 1, seed, fleet: FLEET, injections };
}

/** A window spanning 36 intervals — long enough for every archetype. */
const WIDE_WINDOW = { startDay: 1, startHour: 0, endDay: 1, endHour: 6 };

const MAGNITUDES: Record<string, unknown> = {
  R1: { oilResidualC: 11, vibAddMmS: 2 },
  R2: { asymDeg: 3, pmcRatio: 2.5 },
  R3: { biasDeg: 13, spikeDeg: 26 },
  R4: { deficitPct: -20 },
  DQ1: { frozenWdDeg: 312.4, nacelleOffsetDeg: 25 },
  DQ2: { gapLengths: [6, 8] },
  XC1: { capFraction: 0.6 },
  MN1: {},
  BEN1: { recipe: 'A3' },
};

function injection(
  archetype: string,
  turbineId = 'WT-04',
  window: unknown = WIDE_WINDOW,
  magnitude: unknown = MAGNITUDES[archetype],
  id = 'inj-1',
): unknown {
  return { id, archetype, turbineId, window, magnitude };
}

interface ErrorExpectation {
  path: string;
  code: ScenarioErrorCode;
}

function fieldShape(errors: ScenarioFieldError[]): Array<{ path: string; code: ScenarioErrorCode }> {
  return errors.map((error) => ({ path: error.path, code: error.code }));
}

/** Asserts no throw + exactly the named field errors (paths and codes). */
function expectInvalid(input: unknown, expected: ErrorExpectation[]): void {
  let result: ScenarioValidationResult | undefined;
  expect(() => {
    result = validateScenarioConfig(input);
  }).not.toThrow();
  if (result === undefined || result.ok) {
    throw new Error(`expected validation to fail, got ${JSON.stringify(result)}`);
  }
  expect(fieldShape(result.errors)).toEqual(expected);
  for (const error of result.errors) {
    expect(typeof error.message).toBe('string');
    expect(error.message.length).toBeGreaterThan(0);
  }
}

function expectValid(input: unknown): ScenarioConfig {
  let result: ScenarioValidationResult | undefined;
  expect(() => {
    result = validateScenarioConfig(input);
  }).not.toThrow();
  if (result === undefined || !result.ok) {
    throw new Error(`expected validation to pass, got ${JSON.stringify(result)}`);
  }
  expect(result.config).toEqual(input);
  return result.config;
}

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

describe('validateScenarioConfig — happy path', () => {
  for (const archetype of ARCHETYPES) {
    test(`accepts a valid ${archetype} injection`, () => {
      expectValid(customConfig([injection(archetype)]));
    });
  }

  test('accepts a 3-injection combo on three turbines', () => {
    expectValid(
      customConfig([
        injection('R1', 'WT-03', { startDay: 1, startHour: 0, endDay: 1, endHour: 2 }, MAGNITUDES.R1, 'inj-a'),
        injection('DQ2', 'WT-06', { startDay: 5, startHour: 0, endDay: 5, endHour: 3 }, { gapLengths: [6, 8] }, 'inj-b'),
        injection('BEN1', 'WT-09', { startDay: 2, startHour: 10, endDay: 2, endHour: 11 }, { recipe: 'A2' }, 'inj-c'),
      ]),
    );
  });

  test('accepts the preset config', () => {
    expectValid(PRESET_CONFIG);
  });

  test(`accepts exactly ${MAX_INJECTIONS} injections (boundary)`, () => {
    const injections = Array.from({ length: MAX_INJECTIONS }, (_, index) =>
      injection(
        'MN1',
        `WT-${String((index % 10) + 1).padStart(2, '0')}`,
        { startDay: Math.floor(index / 10) + 1, startHour: 0, endDay: Math.floor(index / 10) + 1, endHour: 1 },
        {},
        `inj-${String(index + 1).padStart(2, '0')}`,
      ),
    );
    expectValid(customConfig(injections));
  });

  test('accepts zero injections', () => {
    expectValid(customConfig([]));
  });

  test('accepts a window exactly at the R3 minimum (32 intervals)', () => {
    const window = { startDay: 1, startHour: 0, endDay: 1, endHour: 32 / 6 };
    expect(windowIntervals(window)).toBe(32);
    expectValid(customConfig([injection('R3', 'WT-04', window)]));
  });

  test('accepts a window exactly at the BEN1 minimum (4 intervals)', () => {
    const window = { startDay: 3, startHour: 2, endDay: 3, endHour: 2 + 4 / 6 };
    expect(windowIntervals(window)).toBe(4);
    expectValid(customConfig([injection('BEN1', 'WT-04', window)]));
  });

  test('accepts an injection with excludeFromBaseline and touching windows', () => {
    const base = injection('R2', 'WT-02', { startDay: 1, startHour: 0, endDay: 1, endHour: 1 }, MAGNITUDES.R2, 'inj-a');
    const touching = injection('R2', 'WT-02', { startDay: 1, startHour: 1, endDay: 1, endHour: 2 }, MAGNITUDES.R2, 'inj-b');
    expectValid(customConfig([{ ...base, excludeFromBaseline: true }, touching]));
  });
});

// ---------------------------------------------------------------------------
// Failure path — each case asserts exact field paths/codes and no throw
// ---------------------------------------------------------------------------

describe('validateScenarioConfig — failure path', () => {
  test('rejects seed -1 with a named field error', () => {
    expectInvalid(customConfig([], -1), [{ path: 'seed', code: 'seed_out_of_range' }]);
  });

  test('rejects seed 2^32 with a named field error', () => {
    expectInvalid(customConfig([], 4294967296), [{ path: 'seed', code: 'seed_out_of_range' }]);
  });

  test('rejects turbine WT-11 with a named field error', () => {
    expectInvalid(customConfig([injection('R1', 'WT-11')]), [
      { path: 'injections[0].turbineId', code: 'invalid_turbine' },
    ]);
  });

  test('rejects window startDay 0 with a named field error', () => {
    const window = { startDay: 0, startHour: 0, endDay: 1, endHour: 6 };
    expectInvalid(customConfig([injection('R1', 'WT-04', window)]), [
      { path: 'injections[0].window.startDay', code: 'window_out_of_bounds' },
    ]);
  });

  test('rejects window endDay 31 with a named field error', () => {
    const window = { startDay: 30, startHour: 0, endDay: 31, endHour: 6 };
    expectInvalid(customConfig([injection('R1', 'WT-04', window)]), [
      { path: 'injections[0].window.endDay', code: 'window_out_of_bounds' },
    ]);
  });

  test('rejects an inverted window with a named field error', () => {
    const window = { startDay: 1, startHour: 5, endDay: 1, endHour: 2 };
    expectInvalid(customConfig([injection('R1', 'WT-04', window)]), [
      { path: 'injections[0].window', code: 'window_inverted' },
    ]);
  });

  test('rejects an R3 window of 20 intervals (minimum is 32)', () => {
    const window = { startDay: 1, startHour: 0, endDay: 1, endHour: 20 / 6 };
    expect(windowIntervals(window)).toBe(20);
    let result = validateScenarioConfig(customConfig([injection('R3', 'WT-04', window)]));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(fieldShape(result.errors)).toEqual([{ path: 'injections[0].window', code: 'window_too_short' }]);
    expect(result.errors[0].message).toContain('32');
  });

  test('rejects R4 deficitPct -5 as out of band', () => {
    expectInvalid(customConfig([injection('R4', 'WT-04', WIDE_WINDOW, { deficitPct: -5 })]), [
      { path: 'injections[0].magnitude.deficitPct', code: 'magnitude_out_of_band' },
    ]);
  });

  test('rejects a DQ2 gap of 3 as out of band', () => {
    expectInvalid(customConfig([injection('DQ2', 'WT-04', WIDE_WINDOW, { gapLengths: [3, 8] })]), [
      { path: 'injections[0].magnitude.gapLengths[0]', code: 'magnitude_out_of_band' },
    ]);
  });

  test('rejects an XC1 capFraction of 0.8 as out of band', () => {
    expectInvalid(customConfig([injection('XC1', 'WT-04', WIDE_WINDOW, { capFraction: 0.8 })]), [
      { path: 'injections[0].magnitude.capFraction', code: 'magnitude_out_of_band' },
    ]);
  });

  test('rejects a DQ2 gap that does not fit inside the window', () => {
    const window = { startDay: 1, startHour: 0, endDay: 1, endHour: 2 }; // 12 intervals
    expectInvalid(customConfig([injection('DQ2', 'WT-04', window, { gapLengths: [6, 8] })]), [
      { path: 'injections[0].magnitude.gapLengths', code: 'gaps_exceed_window' },
    ]);
  });

  test('rejects a single DQ2 gap longer than the window by name and index', () => {
    const window = { startDay: 1, startHour: 0, endDay: 1, endHour: 2 }; // 12 intervals
    let result = validateScenarioConfig(customConfig([injection('DQ2', 'WT-04', window, { gapLengths: [6, 20] })]));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(fieldShape(result.errors)).toEqual([
      { path: 'injections[0].magnitude.gapLengths[1]', code: 'gap_exceeds_window' },
      { path: 'injections[0].magnitude.gapLengths', code: 'gaps_exceed_window' },
    ]);
    expect(result.errors[0].message).toContain('gapLengths[1]');
  });

  test('rejects 21 injections at the boundary', () => {
    const injections = Array.from({ length: 21 }, (_, index) =>
      injection(
        'MN1',
        `WT-${String((index % 10) + 1).padStart(2, '0')}`,
        { startDay: Math.floor(index / 10) + 1, startHour: 0, endDay: Math.floor(index / 10) + 1, endHour: 1 },
        {},
        `inj-${index}`,
      ),
    );
    expectInvalid(customConfig(injections), [{ path: 'injections', code: 'too_many_injections' }]);
  });

  test('rejects two overlapping injections on WT-03 and names both ids', () => {
    const first = injection('R1', 'WT-03', { startDay: 1, startHour: 0, endDay: 1, endHour: 2 }, MAGNITUDES.R1, 'inj-a');
    const second = injection('R2', 'WT-03', { startDay: 1, startHour: 1, endDay: 1, endHour: 3 }, MAGNITUDES.R2, 'inj-b');
    let result = validateScenarioConfig(customConfig([first, second]));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(fieldShape(result.errors)).toEqual([{ path: 'injections[1].window', code: 'window_overlap' }]);
    expect(result.errors[0].message).toContain('inj-a');
    expect(result.errors[0].message).toContain('WT-03');
  });

  test('rejects preset mixed with custom fields by name', () => {
    const mixed = {
      version: 1,
      preset: 'default',
      seed: 20261213,
      fleet: FLEET,
      injections: [],
    };
    let result: ScenarioValidationResult | undefined;
    expect(() => {
      result = validateScenarioConfig(mixed);
    }).not.toThrow();
    if (result === undefined || result.ok) throw new Error('expected failure');
    const shape = fieldShape(result.errors).sort((a, b) => a.path.localeCompare(b.path));
    expect(shape).toEqual([
      { path: 'fleet', code: 'preset_mixed_with_custom' },
      { path: 'injections', code: 'preset_mixed_with_custom' },
      { path: 'seed', code: 'preset_mixed_with_custom' },
    ]);
    for (const error of result.errors) {
      expect(error.message).toContain('preset');
    }
  });

  test('rejects malformed roots without throwing and names the root', () => {
    for (const bad of [null, 42, 'scenario', [], true]) {
      expectInvalid(bad, [{ path: '', code: 'invalid_type' }]);
    }
  });

  test('rejects missing custom fields by name', () => {
    expectInvalid({ version: 1 }, [
      { path: 'seed', code: 'missing_field' },
      { path: 'fleet', code: 'missing_field' },
      { path: 'injections', code: 'missing_field' },
    ]);
  });

  test('rejects an unknown archetype by name', () => {
    expectInvalid(customConfig([injection('R9')]), [
      { path: 'injections[0].archetype', code: 'invalid_archetype' },
    ]);
  });

  test('rejects a non-object injection by name', () => {
    expectInvalid(customConfig([42]), [{ path: 'injections[0]', code: 'invalid_type' }]);
  });
});

// ---------------------------------------------------------------------------
// Zod schema parity — ScenarioConfigZ enforces the same contract
// ---------------------------------------------------------------------------

describe('ScenarioConfigZ parity', () => {
  test('accepts the preset and a valid custom config', () => {
    expect(ScenarioConfigZ.safeParse(PRESET_CONFIG).success).toBe(true);
    expect(ScenarioConfigZ.safeParse(customConfig([injection('R1')])).success).toBe(true);
  });

  test('rejects out-of-range seed', () => {
    expect(ScenarioConfigZ.safeParse(customConfig([], -1)).success).toBe(false);
    expect(ScenarioConfigZ.safeParse(customConfig([], 4294967296)).success).toBe(false);
  });

  test('rejects out-of-band magnitude and too-short windows', () => {
    expect(
      ScenarioConfigZ.safeParse(customConfig([injection('R4', 'WT-04', WIDE_WINDOW, { deficitPct: -5 })])).success,
    ).toBe(false);
    const shortR3 = { startDay: 1, startHour: 0, endDay: 1, endHour: 20 / 6 };
    expect(ScenarioConfigZ.safeParse(customConfig([injection('R3', 'WT-04', shortR3)])).success).toBe(false);
  });

  test('rejects overlapping windows on the same turbine', () => {
    const first = injection('R1', 'WT-03', { startDay: 1, startHour: 0, endDay: 1, endHour: 2 }, MAGNITUDES.R1, 'inj-a');
    const second = injection('R2', 'WT-03', { startDay: 1, startHour: 1, endDay: 1, endHour: 3 }, MAGNITUDES.R2, 'inj-b');
    expect(ScenarioConfigZ.safeParse(customConfig([first, second])).success).toBe(false);
  });

  test('rejects preset mixed with custom fields and 21 injections', () => {
    expect(
      ScenarioConfigZ.safeParse({ version: 1, preset: 'default', seed: 1, fleet: FLEET, injections: [] }).success,
    ).toBe(false);
    const injections = Array.from({ length: 21 }, (_, index) =>
      injection(
        'MN1',
        `WT-${String((index % 10) + 1).padStart(2, '0')}`,
        { startDay: Math.floor(index / 10) + 1, startHour: 0, endDay: Math.floor(index / 10) + 1, endHour: 1 },
        {},
        `inj-${index}`,
      ),
    );
    expect(ScenarioConfigZ.safeParse(customConfig(injections)).success).toBe(false);
  });
});
