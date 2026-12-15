/**
 * random.ts — deterministic random scenario configs.
 *
 * `randomScenarioConfig(seed)` fills the full slot layout (up to 4 confirmed
 * fault slots R1-R4 on distinct turbines, 2 data-quality slots DQ1/DQ2, one
 * curtailment XC1, one maintenance MN1 and two benign BEN1 slots), randomly
 * empties 0-3 of the ten slots, then samples windows and magnitudes from a
 * PRNG stream derived from the seed. The same seed always reproduces the
 * same config; the stream is separate from the weather rng (which consumes
 * the raw seed) and from the R2 jitter stream in inject.ts.
 *
 * Windows land on the 6-interval grid (integer hours, integer hour counts)
 * inside day >= 4 and end by day-30 23:00, are non-overlapping per turbine
 * (every remaining slot gets a distinct turbine), respect every archetype's
 * minimum length (R4 >= 24 intervals) and keep magnitudes inside the config
 * bands so the result always passes validateScenarioConfig.
 *
 * Browser-safe (no Node globals).
 */
import {
  BEN1_RECIPES,
  FLEET_FIXED,
  SCENARIO_VERSION,
  TURBINE_IDS,
} from './config';
import type { CustomScenarioConfig, Injection, TurbineId } from './config';
import { INTERVALS_PER_DAY, mulberry32 } from './weather';

/** Salt of the randomizer stream (kept distinct from the weather seed). */
const RANDOM_STREAM_SALT = 0x5f3759df;

const HORIZON_INTERVALS = 30 * INTERVALS_PER_DAY; // 4320
/** Latest exclusive window end: day-30 23:00 = interval 4314. */
const MAX_END_INTERVAL = HORIZON_INTERVALS - 6;
/** Random windows never start before day 4. */
const MIN_START_INTERVAL = 3 * INTERVALS_PER_DAY;

interface SlotSpec {
  id: string;
  archetype: Injection['archetype'];
  /** Window length sampled as 6 * (min + rng() * span), in intervals. */
  lengthMin: number;
  lengthSpan: number;
}

/** The ten slot types, in canonical (pre-shuffle) order. */
const SLOTS: SlotSpec[] = [
  { id: 'inj-r1', archetype: 'R1', lengthMin: 2, lengthSpan: 6 }, // 12..48
  { id: 'inj-r2', archetype: 'R2', lengthMin: 1, lengthSpan: 3 }, // 6..24
  { id: 'inj-r3', archetype: 'R3', lengthMin: 6, lengthSpan: 5 }, // 36..66
  { id: 'inj-r4', archetype: 'R4', lengthMin: 4, lengthSpan: 6 }, // 24..60
  { id: 'inj-dq1', archetype: 'DQ1', lengthMin: 3, lengthSpan: 3 }, // 18..36
  { id: 'inj-dq2', archetype: 'DQ2', lengthMin: 0, lengthSpan: 0 }, // from gaps
  { id: 'inj-xc1', archetype: 'XC1', lengthMin: 1, lengthSpan: 3 }, // 6..24
  { id: 'inj-mn1', archetype: 'MN1', lengthMin: 1, lengthSpan: 3 }, // 6..24
  { id: 'inj-ben1-a', archetype: 'BEN1', lengthMin: 1, lengthSpan: 1 }, // 6..12
  { id: 'inj-ben1-b', archetype: 'BEN1', lengthMin: 1, lengthSpan: 1 }, // 6..12
];

const MAX_EMPTIED_SLOTS = 3;

// ---------------------------------------------------------------------------
// Sampling helpers
// ---------------------------------------------------------------------------

function pickInt(rng: () => number, minInclusive: number, maxInclusive: number): number {
  return minInclusive + Math.floor(rng() * (maxInclusive - minInclusive + 1));
}

function pickBand(rng: () => number, min: number, span: number, digits: number): number {
  return Number((min + span * rng()).toFixed(digits));
}

/** Fisher-Yates shuffle (copies the input). */
function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = out[i];
    out[i] = out[j];
    out[j] = swap;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Window and magnitude sampling
// ---------------------------------------------------------------------------

/**
 * Interval range -> config window. Both ends are multiples of 6 intervals,
 * so startHour/endHour are always integers within 0..23.
 */
function toWindow(start: number, count: number): Injection['window'] {
  const end = start + count;
  return {
    startDay: Math.floor(start / INTERVALS_PER_DAY) + 1,
    startHour: (start % INTERVALS_PER_DAY) / 6,
    endDay: Math.floor(end / INTERVALS_PER_DAY) + 1,
    endHour: (end % INTERVALS_PER_DAY) / 6,
  };
}

function sampleWindow(rng: () => number, count: number): Injection['window'] {
  const slots = Math.floor((MAX_END_INTERVAL - count - MIN_START_INTERVAL) / 6) + 1;
  const start = MIN_START_INTERVAL + 6 * pickInt(rng, 0, Math.max(0, slots - 1));
  return toWindow(start, count);
}

/** DQ2 gaps (2-5 entries of 6-20 intervals); the window length follows from them. */
function sampleDq2Gaps(rng: () => number): { gapLengths: number[]; count: number } {
  const gapCount = pickInt(rng, 2, 5);
  const gapLengths: number[] = [];
  for (let g = 0; g < gapCount; g += 1) {
    gapLengths.push(pickInt(rng, 6, 20));
  }
  const totalGaps = gapLengths.reduce((sum, gap) => sum + gap, 0);
  // Room for the two-interval separators inside inject.ts, rounded up to the
  // 6-interval grid; the config only demands sum(gaps) <= windowIntervals.
  const raw = Math.max(totalGaps + 2 * (gapCount - 1), 12);
  const count = 6 * Math.ceil(raw / 6);
  return { gapLengths, count };
}

/**
 * Samples one slot's injection. Rng draw order is fixed per archetype
 * (magnitudes, then window length for non-DQ2, then window start) so the
 * output stays a pure function of the seed.
 */
function sampleInjection(rng: () => number, slot: SlotSpec, turbineId: TurbineId): Injection {
  const dq2 = slot.archetype === 'DQ2' ? sampleDq2Gaps(rng) : null;
  const count = dq2 ? dq2.count : windowCount(rng, slot);
  const window = sampleWindow(rng, count);
  switch (slot.archetype) {
    case 'R1':
      return {
        id: slot.id,
        archetype: 'R1',
        turbineId,
        window,
        magnitude: { oilResidualC: pickBand(rng, 10, 2, 1), vibAddMmS: pickBand(rng, 1.5, 1.5, 1) },
      };
    case 'R2':
      return {
        id: slot.id,
        archetype: 'R2',
        turbineId,
        window,
        magnitude: { asymDeg: pickBand(rng, 2.6, 1.4, 1), pmcRatio: pickBand(rng, 2, 1, 1) },
      };
    case 'R3':
      return {
        id: slot.id,
        archetype: 'R3',
        turbineId,
        window,
        magnitude: { biasDeg: pickBand(rng, 11, 4, 1), spikeDeg: pickBand(rng, 22, 8, 1) },
      };
    case 'R4':
      return {
        id: slot.id,
        archetype: 'R4',
        turbineId,
        window,
        magnitude: { deficitPct: -pickBand(rng, 12, 16, 1) },
      };
    case 'DQ1':
      return {
        id: slot.id,
        archetype: 'DQ1',
        turbineId,
        window,
        magnitude: { frozenWdDeg: pickInt(rng, 0, 359), nacelleOffsetDeg: pickInt(rng, 21, 30) },
      };
    case 'DQ2':
      return {
        id: slot.id,
        archetype: 'DQ2',
        turbineId,
        window,
        magnitude: { gapLengths: dq2!.gapLengths },
      };
    case 'XC1':
      return {
        id: slot.id,
        archetype: 'XC1',
        turbineId,
        window,
        magnitude: { capFraction: pickBand(rng, 0.55, 0.13, 2) },
      };
    case 'MN1':
      return { id: slot.id, archetype: 'MN1', turbineId, window, magnitude: {} };
    case 'BEN1':
      return {
        id: slot.id,
        archetype: 'BEN1',
        turbineId,
        window,
        magnitude: { recipe: BEN1_RECIPES[pickInt(rng, 0, BEN1_RECIPES.length - 1)] },
      };
  }
}

function windowCount(rng: () => number, slot: SlotSpec): number {
  return 6 * pickInt(rng, slot.lengthMin, slot.lengthMin + slot.lengthSpan);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Deterministic random scenario: same seed in, same config out. The result
 * is always a valid custom config (validateScenarioConfig passes).
 */
export function randomScenarioConfig(seed: number): CustomScenarioConfig {
  const rng = mulberry32((seed ^ RANDOM_STREAM_SALT) >>> 0);

  // 1. Slot layout: shuffle the ten slots, empty 0-3 of them.
  const order = shuffled(SLOTS, rng);
  const emptied = Math.min(MAX_EMPTIED_SLOTS, pickInt(rng, 0, MAX_EMPTIED_SLOTS));
  const active = order.slice(emptied);

  // 2. Distinct turbines per remaining slot (non-overlap per turbine for free).
  const turbines = shuffled<TurbineId>(TURBINE_IDS, rng);

  // 3. Sample each injection. The rng draw order is slot order — fixed by the
  //    shuffle above — so the config is a pure function of the seed.
  const injections: Injection[] = active.map((slot, slotIndex) =>
    sampleInjection(rng, slot, turbines[slotIndex]),
  );

  return {
    version: SCENARIO_VERSION,
    seed,
    fleet: FLEET_FIXED,
    injections,
  };
}
