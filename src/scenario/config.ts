/**
 * config.ts — ScenarioConfig schema, types and validation for the scenario lab.
 *
 * Browser-safe (no Node globals). `ScenarioConfigZ` is the single source of
 * truth for the config contract: archetype magnitude bands, window rules,
 * injection budget and the preset/custom split. `validateScenarioConfig`
 * exposes the same rules as structured, field-level errors (never throws) for
 * tests and the scenario-lab UI.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const SCENARIO_VERSION = 1;
export const PRESET_NAME = 'default';
export const MAX_INJECTIONS = 20;
export const SEED_MAX = 4294967295; // uint32
export const INTERVALS_PER_HOUR = 6; // 10-minute sampling interval

export const TURBINE_IDS = [
  'WT-01',
  'WT-02',
  'WT-03',
  'WT-04',
  'WT-05',
  'WT-06',
  'WT-07',
  'WT-08',
  'WT-09',
  'WT-10',
] as const;

export const ARCHETYPES = ['R1', 'R2', 'R3', 'R4', 'DQ1', 'DQ2', 'XC1', 'MN1', 'BEN1'] as const;

export const BEN1_RECIPES = ['A1', 'A2', 'A3', 'A4', 'A5'] as const;

/** Fleet geometry is fixed: no config may change it. */
export const FLEET_FIXED = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

/**
 * Window bounds. Days are integers 1..30. Hours are 0..23 and may be
 * fractional so a window can align exactly to the 10-minute grid (e.g. R3's
 * 32-interval minimum is 5h20m). `endDay`/`endHour` are exclusive.
 */
export const WINDOW_BOUNDS = {
  dayMin: 1,
  dayMax: 30,
  hourMin: 0,
  hourMax: 23,
} as const;

/** Minimum window length per archetype, in 10-minute intervals. */
export const MIN_WINDOW_INTERVALS = {
  R1: 12,
  R2: 6,
  R3: 32,
  R4: 12,
  DQ1: 18,
  DQ2: 0, // constrained by gapLengths instead of a flat minimum
  XC1: 6,
  MN1: 6,
  BEN1: 4,
} as const;

/** Magnitude bands per archetype (inclusive bounds). */
export const MAGNITUDE_BANDS = {
  R1: { oilResidualC: { min: 10, max: 12 }, vibAddMmS: { min: 1.5, max: 3 } },
  R2: { asymDeg: { min: 2.6, max: 4 }, pmcRatio: { min: 2, max: 3 } },
  R3: { biasDeg: { min: 11, max: 15 }, spikeDeg: { min: 22, max: 30 } },
  R4: { deficitPct: { min: -28, max: -12 } },
  DQ1: { frozenWdDeg: { min: 0, max: 359 }, nacelleOffsetDeg: { min: 21, max: 30 } },
  DQ2: { gapLengths: { min: 6, max: 20 }, gapCount: { min: 2, max: 5 } },
  XC1: { capFraction: { min: 0.55, max: 0.68 } },
} as const;

// ---------------------------------------------------------------------------
// Structured validation errors
// ---------------------------------------------------------------------------

export type ScenarioErrorCode =
  | 'invalid_type'
  | 'missing_field'
  | 'unknown_field'
  | 'preset_mixed_with_custom'
  | 'invalid_version'
  | 'invalid_preset'
  | 'seed_out_of_range'
  | 'invalid_fleet'
  | 'too_many_injections'
  | 'invalid_turbine'
  | 'invalid_archetype'
  | 'window_out_of_bounds'
  | 'window_inverted'
  | 'window_too_short'
  | 'window_overlap'
  | 'gap_exceeds_window'
  | 'gaps_exceed_window'
  | 'magnitude_out_of_band'
  | 'invalid_value';

export interface ScenarioFieldError {
  /** Dotted field path; array indices render as `injections[0].window`. Root is `''`. */
  path: string;
  code: ScenarioErrorCode;
  message: string;
}

export type ScenarioValidationResult =
  | { ok: true; config: ScenarioConfig }
  | { ok: false; errors: ScenarioFieldError[] };

// ---------------------------------------------------------------------------
// Window arithmetic (end-exclusive)
// ---------------------------------------------------------------------------

export interface ScenarioWindow {
  startDay: number;
  startHour: number;
  endDay: number;
  endHour: number;
}

/** Absolute start of a window in hours from the start of the horizon. */
export function windowStartHours(window: ScenarioWindow): number {
  return (window.startDay - 1) * 24 + window.startHour;
}

/** Absolute end of a window in hours (exclusive). */
export function windowEndHours(window: ScenarioWindow): number {
  return (window.endDay - 1) * 24 + window.endHour;
}

/**
 * Number of complete 10-minute intervals inside [start, endExclusive).
 * The epsilon absorbs float noise so e.g. 32 intervals expressed as 32/6
 * hours counts as exactly 32.
 */
export function windowIntervals(window: ScenarioWindow): number {
  return Math.floor((windowEndHours(window) - windowStartHours(window)) * INTERVALS_PER_HOUR + 1e-9);
}

/** Half-open interval intersection on the same time axis. */
export function windowsOverlap(a: ScenarioWindow, b: ScenarioWindow): boolean {
  return windowStartHours(a) < windowEndHours(b) && windowStartHours(b) < windowEndHours(a);
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function computableWindow(value: unknown): ScenarioWindow | null {
  if (value === null || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const { startDay, startHour, endDay, endHour } = raw;
  if (
    !isFiniteNumber(startDay) ||
    !isFiniteNumber(startHour) ||
    !isFiniteNumber(endDay) ||
    !isFiniteNumber(endHour)
  ) {
    return null;
  }
  return { startDay, startHour, endDay, endHour };
}

interface RuleIssue {
  [key: string]: unknown;
  code: 'custom';
  path: (string | number)[];
  message: string;
  params: { code: ScenarioErrorCode };
  input: unknown;
}

interface RuleIssueCtx {
  addIssue(issue: RuleIssue): void;
}

interface InjectionRuleInput {
  window: unknown;
  magnitude: unknown;
}

/**
 * Cross-field rules for one injection: archetype minimum window length and
 * the DQ2 gap rules. Paths are relative to the injection node (Zod prefixes
 * them with the node path, e.g. `injections[2].window`).
 */
function addInjectionRuleIssues(
  value: InjectionRuleInput,
  archetype: InjectionArchetype,
  ctx: RuleIssueCtx,
): void {
  const window = computableWindow(value.window);
  if (window === null) return;
  // An inverted window is reported by ScenarioWindowZ; skip derived checks.
  if (windowEndHours(window) <= windowStartHours(window)) return;

  const intervals = windowIntervals(window);
  const minimum = MIN_WINDOW_INTERVALS[archetype];
  if (intervals < minimum) {
    ctx.addIssue({
      code: 'custom',
      input: value,
      path: ['window'],
      params: { code: 'window_too_short' },
      message: `${archetype} requires a window of at least ${minimum} 10-minute intervals, got ${intervals}`,
    });
    return;
  }

  if (archetype !== 'DQ2') return;
  const magnitude = value.magnitude;
  if (magnitude === null || typeof magnitude !== 'object') return;
  const gaps = (magnitude as Record<string, unknown>).gapLengths;
  if (!Array.isArray(gaps)) return;

  let sum = 0;
  for (let index = 0; index < gaps.length; index += 1) {
    const gap = gaps[index];
    if (!isFiniteNumber(gap)) continue;
    sum += gap;
    if (gap > intervals) {
      ctx.addIssue({
        code: 'custom',
        input: value,
        path: ['magnitude', 'gapLengths', index],
        params: { code: 'gap_exceeds_window' },
        message: `gapLengths[${index}] = ${gap} does not fit inside the ${intervals}-interval window`,
      });
    }
  }
  if (sum > intervals) {
    ctx.addIssue({
      code: 'custom',
      input: value,
      path: ['magnitude', 'gapLengths'],
      params: { code: 'gaps_exceed_window' },
      message: `sum(gapLengths) = ${sum} exceeds the ${intervals}-interval window`,
    });
  }
}

function injectionRuleCheck(archetype: InjectionArchetype) {
  return (value: InjectionRuleInput, ctx: RuleIssueCtx): void => {
    addInjectionRuleIssues(value, archetype, ctx);
  };
}

interface OverlapRuleInput {
  id: unknown;
  turbineId: unknown;
  window: unknown;
}

/** Rejects overlapping windows on the same turbine; the error names both ids. */
function addOverlapRuleIssues(injections: readonly OverlapRuleInput[], ctx: RuleIssueCtx): void {
  const spans: { index: number; id: string; turbineId: string; window: ScenarioWindow }[] = [];
  for (let index = 0; index < injections.length; index += 1) {
    const item = injections[index];
    const window = computableWindow(item.window);
    if (window === null || typeof item.turbineId !== 'string') continue;
    spans.push({
      index,
      id: typeof item.id === 'string' ? item.id : `#${index}`,
      turbineId: item.turbineId,
      window,
    });
  }
  for (let a = 0; a < spans.length; a += 1) {
    for (let b = a + 1; b < spans.length; b += 1) {
      const first = spans[a];
      const second = spans[b];
      if (first.turbineId !== second.turbineId) continue;
      if (!windowsOverlap(first.window, second.window)) continue;
      ctx.addIssue({
        code: 'custom',
        input: injections,
        path: ['injections', second.index, 'window'],
        params: { code: 'window_overlap' },
        message: `window overlaps injection "${first.id}" on ${first.turbineId}; windows on one turbine must not overlap`,
      });
    }
  }
}

function bandedNumber(band: { min: number; max: number }): z.ZodNumber {
  return z.number().min(band.min).max(band.max);
}

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

export const ScenarioWindowZ = z
  .strictObject({
    startDay: z.int().min(WINDOW_BOUNDS.dayMin).max(WINDOW_BOUNDS.dayMax),
    startHour: z.number().min(WINDOW_BOUNDS.hourMin).max(WINDOW_BOUNDS.hourMax),
    endDay: z.int().min(WINDOW_BOUNDS.dayMin).max(WINDOW_BOUNDS.dayMax),
    endHour: z.number().min(WINDOW_BOUNDS.hourMin).max(WINDOW_BOUNDS.hourMax),
  })
  .superRefine((value, ctx) => {
    const window = computableWindow(value);
    if (window !== null && windowEndHours(window) <= windowStartHours(window)) {
      ctx.addIssue({
        code: 'custom',
        input: value,
        path: [],
        params: { code: 'window_inverted' },
        message: 'window end (endDay/endHour) must be after its start; the end is exclusive',
      });
    }
  });

const TurbineIdZ = z.enum(TURBINE_IDS);

const injectionBaseShape = {
  id: z.string().min(1),
  turbineId: TurbineIdZ,
  window: ScenarioWindowZ,
  excludeFromBaseline: z.boolean().optional(),
};

export const R1MagnitudeZ = z.strictObject({
  oilResidualC: bandedNumber(MAGNITUDE_BANDS.R1.oilResidualC),
  vibAddMmS: bandedNumber(MAGNITUDE_BANDS.R1.vibAddMmS),
});

export const R2MagnitudeZ = z.strictObject({
  asymDeg: bandedNumber(MAGNITUDE_BANDS.R2.asymDeg),
  pmcRatio: bandedNumber(MAGNITUDE_BANDS.R2.pmcRatio),
});

export const R3MagnitudeZ = z.strictObject({
  biasDeg: bandedNumber(MAGNITUDE_BANDS.R3.biasDeg),
  spikeDeg: bandedNumber(MAGNITUDE_BANDS.R3.spikeDeg),
});

export const R4MagnitudeZ = z.strictObject({
  deficitPct: bandedNumber(MAGNITUDE_BANDS.R4.deficitPct),
});

export const DQ1MagnitudeZ = z.strictObject({
  frozenWdDeg: bandedNumber(MAGNITUDE_BANDS.DQ1.frozenWdDeg),
  nacelleOffsetDeg: bandedNumber(MAGNITUDE_BANDS.DQ1.nacelleOffsetDeg),
});

export const DQ2MagnitudeZ = z.strictObject({
  gapLengths: z
    .array(z.int().min(MAGNITUDE_BANDS.DQ2.gapLengths.min).max(MAGNITUDE_BANDS.DQ2.gapLengths.max))
    .min(MAGNITUDE_BANDS.DQ2.gapCount.min)
    .max(MAGNITUDE_BANDS.DQ2.gapCount.max),
});

export const XC1MagnitudeZ = z.strictObject({
  capFraction: bandedNumber(MAGNITUDE_BANDS.XC1.capFraction),
});

export const MN1MagnitudeZ = z.strictObject({});

export const BEN1MagnitudeZ = z.strictObject({
  recipe: z.enum(BEN1_RECIPES),
});

const R1InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('R1'), magnitude: R1MagnitudeZ })
  .superRefine(injectionRuleCheck('R1'));

const R2InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('R2'), magnitude: R2MagnitudeZ })
  .superRefine(injectionRuleCheck('R2'));

const R3InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('R3'), magnitude: R3MagnitudeZ })
  .superRefine(injectionRuleCheck('R3'));

const R4InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('R4'), magnitude: R4MagnitudeZ })
  .superRefine(injectionRuleCheck('R4'));

const DQ1InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('DQ1'), magnitude: DQ1MagnitudeZ })
  .superRefine(injectionRuleCheck('DQ1'));

const DQ2InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('DQ2'), magnitude: DQ2MagnitudeZ })
  .superRefine(injectionRuleCheck('DQ2'));

const XC1InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('XC1'), magnitude: XC1MagnitudeZ })
  .superRefine(injectionRuleCheck('XC1'));

const MN1InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('MN1'), magnitude: MN1MagnitudeZ })
  .superRefine(injectionRuleCheck('MN1'));

const BEN1InjectionZ = z
  .strictObject({ ...injectionBaseShape, archetype: z.literal('BEN1'), magnitude: BEN1MagnitudeZ })
  .superRefine(injectionRuleCheck('BEN1'));

export const InjectionZ = z.discriminatedUnion('archetype', [
  R1InjectionZ,
  R2InjectionZ,
  R3InjectionZ,
  R4InjectionZ,
  DQ1InjectionZ,
  DQ2InjectionZ,
  XC1InjectionZ,
  MN1InjectionZ,
  BEN1InjectionZ,
]);

export const FleetZ = z.strictObject({
  turbines: z.literal(FLEET_FIXED.turbines),
  days: z.literal(FLEET_FIXED.days),
  intervalMin: z.literal(FLEET_FIXED.intervalMin),
  startDate: z.literal(FLEET_FIXED.startDate),
});

export const PresetScenarioConfigZ = z.strictObject({
  version: z.literal(SCENARIO_VERSION),
  preset: z.literal(PRESET_NAME),
});

export const CustomScenarioConfigZ = z
  .strictObject({
    version: z.literal(SCENARIO_VERSION),
    seed: z.int().min(0).max(SEED_MAX),
    fleet: FleetZ,
    injections: z.array(InjectionZ).max(MAX_INJECTIONS),
  })
  .superRefine((value, ctx) => {
    addOverlapRuleIssues(value.injections, ctx);
  });

export const ScenarioConfigZ = z.union([PresetScenarioConfigZ, CustomScenarioConfigZ]);

// ---------------------------------------------------------------------------
// Types (inferred from the schemas above)
// ---------------------------------------------------------------------------

export type TurbineId = (typeof TURBINE_IDS)[number];
export type InjectionArchetype = (typeof ARCHETYPES)[number];
export type Ben1Recipe = (typeof BEN1_RECIPES)[number];

export type R1Magnitude = z.infer<typeof R1MagnitudeZ>;
export type R2Magnitude = z.infer<typeof R2MagnitudeZ>;
export type R3Magnitude = z.infer<typeof R3MagnitudeZ>;
export type R4Magnitude = z.infer<typeof R4MagnitudeZ>;
export type DQ1Magnitude = z.infer<typeof DQ1MagnitudeZ>;
export type DQ2Magnitude = z.infer<typeof DQ2MagnitudeZ>;
export type XC1Magnitude = z.infer<typeof XC1MagnitudeZ>;
export type MN1Magnitude = z.infer<typeof MN1MagnitudeZ>;
export type BEN1Magnitude = z.infer<typeof BEN1MagnitudeZ>;

export type Injection = z.infer<typeof InjectionZ>;
export type Fleet = z.infer<typeof FleetZ>;
export type PresetScenarioConfig = z.infer<typeof PresetScenarioConfigZ>;
export type CustomScenarioConfig = z.infer<typeof CustomScenarioConfigZ>;
export type ScenarioConfig = z.infer<typeof ScenarioConfigZ>;

// ---------------------------------------------------------------------------
// Issue → field error mapping
// ---------------------------------------------------------------------------

const PRESET_MIXED_KEYS = ['seed', 'fleet', 'injections'];

function formatPath(segments: readonly PropertyKey[]): string {
  let out = '';
  for (const segment of segments) {
    if (typeof segment === 'number') {
      out += `[${segment}]`;
    } else {
      out += out === '' ? String(segment) : `.${String(segment)}`;
    }
  }
  return out;
}

function joinPath(segments: readonly PropertyKey[], key: string): string {
  return formatPath([...segments, key]);
}

function mapIssue(issue: z.core.$ZodIssue): ScenarioFieldError[] {
  const path = formatPath(issue.path);
  const segments = issue.path.map((segment) => String(segment));
  const last = segments.length > 0 ? segments[segments.length - 1] : '';

  if (issue.code === 'custom') {
    const code = typeof issue.params?.code === 'string' ? issue.params.code : 'invalid_value';
    return [{ path, code: code as ScenarioErrorCode, message: issue.message }];
  }

  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => {
      const mixed = PRESET_MIXED_KEYS.includes(key);
      return {
        path: joinPath(issue.path, key),
        code: (mixed ? 'preset_mixed_with_custom' : 'unknown_field') as ScenarioErrorCode,
        message: mixed
          ? `"${key}" cannot be combined with preset:"${PRESET_NAME}"; use one config style`
          : `unknown field "${key}"`,
      };
    });
  }

  if (issue.code === 'invalid_union' && issue.discriminator === 'archetype') {
    // The issue sits on the `archetype` field itself (bad or absent value).
    return [{ path, code: 'invalid_archetype', message: issue.message }];
  }

  if (issue.code === 'invalid_union') {
    const nested = issue.errors.flat().flatMap(mapIssue);
    return nested.length > 0 ? nested : [{ path, code: 'invalid_type', message: issue.message }];
  }

  // Zod strips `input` from reported issues, so a missing field is identified
  // by its default en message suffix ("received undefined"), not by value.
  const missing =
    issue.code === 'invalid_type' && path !== '' && issue.message.endsWith('received undefined');
  if (missing) {
    return [{ path, code: 'missing_field', message: `field "${path}" is required` }];
  }
  if (issue.code === 'invalid_type') {
    return [{ path, code: 'invalid_type', message: issue.message }];
  }

  if (path === 'seed') return [{ path, code: 'seed_out_of_range', message: issue.message }];
  if (path === 'version') return [{ path, code: 'invalid_version', message: issue.message }];
  if (path === 'preset') return [{ path, code: 'invalid_preset', message: issue.message }];
  if (path === 'injections') {
    return [{ path, code: issue.code === 'too_big' ? 'too_many_injections' : 'invalid_value', message: issue.message }];
  }
  if (path === 'fleet' || path.startsWith('fleet.')) {
    return [{ path, code: 'invalid_fleet', message: issue.message }];
  }
  if (last === 'turbineId') return [{ path, code: 'invalid_turbine', message: issue.message }];
  if (last === 'archetype') return [{ path, code: 'invalid_archetype', message: issue.message }];
  if (segments.includes('window')) return [{ path, code: 'window_out_of_bounds', message: issue.message }];
  if (segments.includes('magnitude')) return [{ path, code: 'magnitude_out_of_band', message: issue.message }];
  return [{ path, code: 'invalid_value', message: issue.message }];
}

// ---------------------------------------------------------------------------
// Public validation entry point
// ---------------------------------------------------------------------------

/**
 * Validates an unknown value against the scenario config contract.
 * Never throws: invalid input always yields `{ ok: false, errors }` with one
 * entry per problem, each naming the offending field path and a stable code.
 */
export function validateScenarioConfig(input: unknown): ScenarioValidationResult {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      errors: [{ path: '', code: 'invalid_type', message: 'scenario config must be a plain object' }],
    };
  }
  const record = input as Record<string, unknown>;
  const schema = 'preset' in record ? PresetScenarioConfigZ : CustomScenarioConfigZ;
  const parsed = schema.safeParse(input);
  if (parsed.success) {
    return { ok: true, config: parsed.data };
  }
  return { ok: false, errors: parsed.error.issues.flatMap(mapIssue) };
}
