/**
 * inject.ts — generic archetype injections over the base series.
 *
 * Each archetype must cross BOTH convergence layers:
 *   1. the raw alarm layer (A1–A8 thresholds in src/domain/rules.ts), and
 *   2. the confirmation rule layer (R1–R4 / DQ1 / DQ2 / XC1 / MN1 in
 *      src/domain/converge.ts),
 * while avoiding the guard detectors that would divert the event to another
 * classification (pitch_frozen, vane_frozen, temp_frozen, anemo_frozen,
 * fleet heatwave, cap signature).
 *
 * The mechanics mirror the preset blocks in preset.ts (same thresholds, same
 * block shapes) but are parameterized by the injection window/magnitude and
 * work on any turbine, including turbines whose natural series never crosses
 * an alarm threshold. Determinism: the only rng input is the pitch-jitter
 * stream derived from the scenario seed (see JITTER_STREAM_SALT).
 *
 * Also hosts the generated-mode baseline fit masks: every interval minus the
 * windows flagged `excludeFromBaseline` (default true for everything except
 * BEN1), with a minimum of 144 valid fit intervals per turbine, and
 * null-excluding mean/std (the preset keeps its legacy masks/null-as-zero in
 * preset.ts).
 *
 * Browser-safe (no Node globals).
 */
import type { BaselineSet, CalendarEntry, TurbineSeries } from '../domain/types';
import type { Injection } from './config';
import { INTERVALS_PER_HOUR, windowIntervals, windowStartHours } from './config';
import { computeBaselines } from './baselines';
import type { FitMasks } from './baselines';
import {
  CUT_IN_WS,
  TOTAL_INTERVALS,
  TURBINE_IDS,
  mulberry32,
  powerCurve,
} from './weather';

// ---------------------------------------------------------------------------
// Injection design constants (mirrors of the rule thresholds they must cross)
// ---------------------------------------------------------------------------

/** A1 threshold is 75°C; the R1 trigger block sits just above it. */
const A1_BLOCK_OIL_TEMP = 76;
/** Length of every raw-alarm trigger block, in intervals. */
const BLOCK_INTERVALS = 6;
/** R2 pitch jitter bound (degrees): keeps pitch2 varying under the pitch_frozen guard. */
const PITCH_JITTER_DEG = 0.4;
/** R4 clamps wind speed into 3..11 m/s so the whole window is Region 2. */
const R4_WS_MAX = 11;
/**
 * Tiny per-interval noise bound (°C for temperatures, ° for pitch angles).
 * Used by R1 (floored oil values) and R2 (non-deviating pitch channels) to
 * keep injected values distinct: the value-frozen guards (temp_frozen /
 * pitch_frozen) reject runs of ≥18 exactly-equal readings, and the base
 * generator holds its channels exactly constant on low-offset turbines or
 * during low-load stretches. The noise is an irrational-index stream (never
 * repeats) and stays far below every threshold it must not cross.
 */
const CHANNEL_NOISE = 0.05;
const CHANNEL_NOISE_PHASE = 0.6180339887498949;
/** R3 separates its three qualifying runs by >6 intervals so they cannot merge. */
const R3_GAP_INTERVALS = 7;
/** Salt of the seed-derived R2 jitter stream (distinct from the weather seed). */
const JITTER_STREAM_SALT = 0x9e3779b9;
/** Minimum fit intervals per turbine for generated baselines (one full day). */
export const MIN_BASELINE_INTERVALS = 144;

/** Metrics nulled by DQ2 (everything except the timestamp/status channels). */
const NULLABLE_METRICS = [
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

const NULL_AS_NUMBER = null as unknown as number;

// ---------------------------------------------------------------------------
// Window arithmetic (config window -> interval range on the 4320 grid)
// ---------------------------------------------------------------------------

interface IntervalRange {
  start: number;
  count: number;
}

function windowRange(injection: Injection): IntervalRange {
  const start = Math.round(windowStartHours(injection.window) * INTERVALS_PER_HOUR);
  return { start, count: windowIntervals(injection.window) };
}

/**
 * Whether an injection's window leaves the baseline fit set.
 * Default: true for every archetype except BEN1 (short blips stay in the
 * fit); an explicit `excludeFromBaseline` always wins.
 */
export function baselineExcluded(injection: Injection): boolean {
  return injection.excludeFromBaseline ?? injection.archetype !== 'BEN1';
}

// ---------------------------------------------------------------------------
// R1 — gearbox overheating (A1 block + ≥12-interval residual run)
// ---------------------------------------------------------------------------

/**
 * Mean gb_oil_t over this turbine's baseline fit intervals (nulls excluded),
 * computed from the current series state. Used as a floor so every window
 * interval keeps residual ≥ oilResidualC: an additive-only injection would
 * dip below +8°C during low-load (night lull) intervals and break the
 * ≥12-consecutive-interval requirement of R1.
 */
function oilBaselineProxy(series: TurbineSeries, injections: Injection[], turbineId: string): number {
  const excluded = new Uint8Array(TOTAL_INTERVALS);
  for (const injection of injections) {
    if (injection.turbineId !== turbineId || !baselineExcluded(injection)) continue;
    const { start, count } = windowRange(injection);
    for (let i = start; i < start + count; i++) excluded[i] = 1;
  }
  let sum = 0;
  let n = 0;
  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    if (excluded[i] === 1) continue;
    const value = series.gb_oil_t[i];
    if (value == null) continue;
    sum += value;
    n += 1;
  }
  return n > 0 ? sum / n : 45;
}

function applyR1(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'R1' },
  injections: Injection[],
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const proxy = oilBaselineProxy(s, injections, injection.turbineId);
  const magnitude = injection.magnitude;
  for (let j = 0; j < count; j++) {
    const i = start + j;
    // Floor at the fit-mean proxy so the residual is at least oilResidualC
    // on every interval (an additive-only injection dips below +8°C in
    // low-load night stretches and breaks the ≥12-consecutive requirement),
    // plus per-interval noise: a long floored stretch would otherwise hold
    // the exact same value for ≥18 intervals and trip the temp_frozen guard.
    let oil =
      Math.max(s.gb_oil_t[i], proxy) +
      magnitude.oilResidualC +
      channelNoise(j, CHANNEL_NOISE);
    if (j < BLOCK_INTERVALS) oil = Math.max(oil, A1_BLOCK_OIL_TEMP);
    s.gb_oil_t[i] = oil;
    s.vib[i] += magnitude.vibAddMmS;
  }
}

// ---------------------------------------------------------------------------
// R2 — pitch asymmetry with motor current (A3 block + one long qualifying run)
// ---------------------------------------------------------------------------

/** Deterministic, never-repeating per-index noise in (0, bound). */
function channelNoise(index: number, bound: number): number {
  return bound * (((index + 1) * CHANNEL_NOISE_PHASE) % 1);
}

function applyR2(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'R2' },
  jitterRng: () => number,
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const magnitude = injection.magnitude;
  for (let j = 0; j < count; j++) {
    const i = start + j;
    // Guard avoidance: sub-threshold noise on the non-deviating channels so
    // no blade stays value-constant for ≥18 intervals (pitch_frozen guard).
    s.pitch1[i] = s.pitch1[i] + channelNoise(j, CHANNEL_NOISE);
    s.pitch3[i] = s.pitch3[i] + channelNoise(j, CHANNEL_NOISE);
    // Deviating blade: offset + seed-derived jitter (0..0.4°) — never frozen.
    s.pitch2[i] = s.pitch1[i] + magnitude.asymDeg + PITCH_JITTER_DEG * jitterRng();
    const siblingAvg = (s.pmc1[i] + s.pmc3[i]) / 2;
    s.pmc2[i] = siblingAvg * magnitude.pmcRatio;
    // A3 trigger block: ws=8.5 keeps the raw-alarm gate (ws ≥ 8) open for a
    // ≥6-interval run; power follows the curve so no A5 is emitted.
    if (j < BLOCK_INTERVALS) {
      s.ws[i] = 8.5;
      s.p[i] = powerCurve(8.5);
    }
  }
}

// ---------------------------------------------------------------------------
// R3 — yaw bias with sign consistency (3 runs, A4 spikes inside each run)
// ---------------------------------------------------------------------------

function applyR3(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'R3' },
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const magnitude = injection.magnitude;
  const runLength = Math.max(BLOCK_INTERVALS, Math.floor((count - 2 * R3_GAP_INTERVALS) / 3));
  let cursor = 0;
  for (let run = 0; run < 3 && cursor < count; run += 1) {
    // Each run: a >=6-interval A4 spike block followed by the sustained bias.
    // Both exceed the R3 qualifying floor (>5°), so mean abs error stays > 10°
    // with one sign throughout (the bias/spike offsets never wrap 360°).
    const runEnd = Math.min(cursor + runLength, count);
    for (let j = cursor; j < runEnd; j += 1) {
      const i = start + j;
      const offset = j - cursor < BLOCK_INTERVALS ? magnitude.spikeDeg : magnitude.biasDeg;
      s.nacelle_pos[i] = (s.wd[i] + offset) % 360;
    }
    cursor = runEnd;
    // Non-qualifying gap (> 6 intervals at zero error): R3 merges runs with
    // a gap of <= 6, so the three runs can never collapse into one.
    const gapEnd = Math.min(cursor + R3_GAP_INTERVALS, count);
    for (let j = cursor; j < gapEnd; j += 1) {
      const i = start + j;
      s.nacelle_pos[i] = s.wd[i];
    }
    cursor = gapEnd;
  }
}

// ---------------------------------------------------------------------------
// R4 — Region 2 power deficit (A5 block + ≥12 deficit intervals, no cap)
// ---------------------------------------------------------------------------

function applyR4(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'R4' },
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const magnitude = injection.magnitude;
  for (let j = 0; j < count; j += 1) {
    const i = start + j;
    // Clamp into Region 2: every window interval counts toward the ≥12
    // requirement, and power follows the curve exactly (no anemo-frozen:
    // p is a pure function of ws, so a clamped-constant stretch cannot show
    // the power variation the guard requires).
    const ws = Math.min(Math.max(s.ws[i], CUT_IN_WS), R4_WS_MAX);
    s.ws[i] = ws;
    const expected = powerCurve(ws);
    // Deficit fraction stays in [0.72, 0.88] — never below the 0.70
    // cap-signature threshold (that signature belongs to XC1 alone).
    s.p[i] = expected * (1 + magnitude.deficitPct / 100);
    if (j < BLOCK_INTERVALS) {
      // A5 trigger block: 0.75 × expected crosses the 0.85 raw threshold.
      s.p[i] = expected * 0.75;
    }
  }
}

// ---------------------------------------------------------------------------
// DQ1 — frozen wind vane with visible nacelle motion (A4 block)
// ---------------------------------------------------------------------------

function applyDQ1(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'DQ1' },
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const magnitude = injection.magnitude;
  for (let j = 0; j < count; j += 1) {
    const i = start + j;
    s.wd[i] = magnitude.frozenWdDeg;
    if (j < BLOCK_INTERVALS) {
      // Yaw error = nacelleOffsetDeg (> 20°) emits A4 while the vane reads
      // a constant; the rest of the window returns the nacelle to the frozen
      // reading so the position step (range > 5°) proves the vane froze.
      s.nacelle_pos[i] = (magnitude.frozenWdDeg + magnitude.nacelleOffsetDeg) % 360;
    } else {
      s.nacelle_pos[i] = magnitude.frozenWdDeg;
    }
  }
}

// ---------------------------------------------------------------------------
// DQ2 — communication gaps (nulled metrics + nodata + calendar entry)
// ---------------------------------------------------------------------------

function nullInterval(s: TurbineSeries, i: number): void {
  for (const metric of NULLABLE_METRICS) {
    (s as unknown as Record<string, number[]>)[metric][i] = NULL_AS_NUMBER;
  }
  s.st[i] = 'nodata';
}

function applyDQ2(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'DQ2' },
  addCalendar: (entry: CalendarEntry) => void,
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const gaps = injection.magnitude.gapLengths;
  const totalGap = gaps.reduce((sum, gap) => sum + gap, 0);
  // Separate the gaps by two live intervals when the window has room (each
  // entry stays an individual outage with its own A6 edges); otherwise pack
  // back-to-back — the merged run still qualifies for DQ2.
  const separator = count >= totalGap + 2 * (gaps.length - 1) ? 2 : 0;
  let cursor = 0;
  for (let g = 0; g < gaps.length; g += 1) {
    const length = Math.min(gaps[g], count - cursor);
    for (let j = cursor; j < cursor + length; j += 1) {
      nullInterval(s, start + j);
    }
    cursor += length;
    if (g < gaps.length - 1) cursor += separator;
  }
  addCalendar(calendarEntry(series, injection, 'data_quality', '通信中断（场景注入）'));
}

// ---------------------------------------------------------------------------
// XC1 — grid curtailment (constant cap fraction + calendar entry)
// ---------------------------------------------------------------------------

function applyXC1(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'XC1' },
  addCalendar: (entry: CalendarEntry) => void,
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const magnitude = injection.magnitude;
  for (let j = 0; j < count; j += 1) {
    const i = start + j;
    s.st[i] = 'curtail';
    // Floor wind speed above cut-in so expected power is positive and the
    // cap fraction always emits A5 (a deep night lull would otherwise leave
    // the window alarm-free and drop the XC1 event).
    const ws = Math.max(s.ws[i], CUT_IN_WS + 0.2);
    s.ws[i] = ws;
    s.p[i] = powerCurve(ws) * magnitude.capFraction;
  }
  addCalendar(calendarEntry(series, injection, 'curtailment', '电网限功率（场景注入）'));
}

// ---------------------------------------------------------------------------
// MN1 — scheduled maintenance (status window + calendar entry)
// ---------------------------------------------------------------------------

function applyMN1(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'MN1' },
  addCalendar: (entry: CalendarEntry) => void,
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  for (let j = 0; j < count; j += 1) {
    const i = start + j;
    s.st[i] = 'maintenance';
    s.p[i] = 0;
    s.ws[i] = 0;
  }
  addCalendar(calendarEntry(series, injection, 'maintenance', '计划维护（场景注入）'));
}

// ---------------------------------------------------------------------------
// BEN1 — shipped short recipes (below every rule minimum)
// ---------------------------------------------------------------------------

function applyBEN1(
  series: Record<string, TurbineSeries>,
  injection: Injection & { archetype: 'BEN1' },
): void {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  const recipeLength = injection.magnitude.recipe === 'A3' ? 4 : 6;
  const length = Math.min(recipeLength, count);
  for (let j = 0; j < length; j += 1) {
    const i = start + j;
    switch (injection.magnitude.recipe) {
      case 'A1':
        s.gb_oil_t[i] = 78;
        break;
      case 'A2':
        s.gen_t[i] = 115;
        break;
      case 'A3':
        s.ws[i] = 8.5;
        s.p[i] = powerCurve(8.5);
        s.pitch2[i] = s.pitch1[i] + 2.5;
        break;
      case 'A4':
        s.nacelle_pos[i] = (s.wd[i] + 25) % 360;
        break;
      case 'A5': {
        const ws = Math.max(s.ws[i], CUT_IN_WS + 0.2);
        s.ws[i] = ws;
        s.p[i] = powerCurve(ws) * 0.75;
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Calendar entries
// ---------------------------------------------------------------------------

function calendarEntry(
  series: Record<string, TurbineSeries>,
  injection: Injection,
  type: CalendarEntry['type'],
  description: string,
): CalendarEntry {
  const s = series[injection.turbineId];
  const { start, count } = windowRange(injection);
  // End timestamp = first interval after the window (same convention as the
  // preset calendar; classifyEvents treats it as the exclusive end).
  return {
    id: `${injection.id}-${type}`,
    turbineId: injection.turbineId,
    type,
    startTime: s.t[start],
    endTime: s.t[start + count],
    description,
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Applies every injection in config order and returns the calendar entries
 * the injections add (DQ2/XC1/MN1). Pure: mutates the passed series only.
 */
export function applyInjections(
  series: Record<string, TurbineSeries>,
  injections: Injection[],
  seed: number,
): CalendarEntry[] {
  const calendar: CalendarEntry[] = [];
  const addCalendar = (entry: CalendarEntry) => {
    calendar.push(entry);
  };
  // Separate seed-derived stream: R2 jitter must not touch the weather rng
  // order (the preset golden depends on it) and must stay deterministic.
  const jitterRng = mulberry32((seed ^ JITTER_STREAM_SALT) >>> 0);

  for (const injection of injections) {
    switch (injection.archetype) {
      case 'R1':
        applyR1(series, injection, injections);
        break;
      case 'R2':
        applyR2(series, injection, jitterRng);
        break;
      case 'R3':
        applyR3(series, injection);
        break;
      case 'R4':
        applyR4(series, injection);
        break;
      case 'DQ1':
        applyDQ1(series, injection);
        break;
      case 'DQ2':
        applyDQ2(series, injection, addCalendar);
        break;
      case 'XC1':
        applyXC1(series, injection, addCalendar);
        break;
      case 'MN1':
        applyMN1(series, injection, addCalendar);
        break;
      case 'BEN1':
        applyBEN1(series, injection);
        break;
    }
  }
  return calendar;
}

// ---------------------------------------------------------------------------
// Generated baselines (dynamic fit masks)
// ---------------------------------------------------------------------------

/** Fit mask per turbine: 1 = interval used for baseline fitting. */
export function buildGeneratedFitMasks(injections: Injection[]): FitMasks {
  const masks: FitMasks = {};
  for (const turbineId of TURBINE_IDS) {
    const mask = new Uint8Array(TOTAL_INTERVALS).fill(1);
    for (const injection of injections) {
      if (injection.turbineId !== turbineId || !baselineExcluded(injection)) continue;
      const { start, count } = windowRange(injection);
      for (let i = start; i < start + count && i < TOTAL_INTERVALS; i += 1) {
        mask[i] = 0;
      }
    }
    masks[turbineId] = mask;
  }
  return masks;
}

/**
 * Baselines for a generated scenario: every interval minus the
 * excludeFromBaseline windows, null-excluding mean/std, and at least
 * MIN_BASELINE_INTERVALS valid fit intervals per turbine (throws a named
 * validation error otherwise).
 */
export function computeGeneratedBaselines(
  series: Record<string, TurbineSeries>,
  injections: Injection[],
): BaselineSet[] {
  const masks = buildGeneratedFitMasks(injections);
  for (const turbineId of TURBINE_IDS) {
    let fitCount = 0;
    for (let i = 0; i < TOTAL_INTERVALS; i += 1) {
      if (masks[turbineId][i] === 1) fitCount += 1;
    }
    if (fitCount < MIN_BASELINE_INTERVALS) {
      throw new Error(
        `baseline validation error: ${turbineId} has only ${fitCount} valid fit intervals, ` +
          `need >= ${MIN_BASELINE_INTERVALS} (windows flagged excludeFromBaseline cover the horizon)`,
      );
    }
  }
  return computeBaselines(series, masks, { nullAsZero: false });
}