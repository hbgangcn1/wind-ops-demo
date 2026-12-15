/**
 * weather.ts — fleet constants, seeded PRNG and base weather generation.
 *
 * Browser-safe (no Node globals). Moved verbatim from scripts/generate-raw.ts:
 * preset output depends byte-for-byte on the rng draw order inside
 * `generateBaseWeather`, so the expression order here must not be changed.
 * The rng is created per call (no module-level state), so two calls with the
 * same seed always produce the same weather.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
export const NUM_TURBINES = 10;
export const NUM_DAYS = 30;
export const INTERVALS_PER_DAY = 144; // 24h * 6 (10-min intervals)
export const TOTAL_INTERVALS = NUM_DAYS * INTERVALS_PER_DAY; // 4320
export const START_DATE = new Date('2026-01-01T00:00:00Z');

// Mirrors the validation catalog TURBINE_IDS in ./config.ts; kept as a plain
// string[] here because manifest.json expects a mutable array shape.
export const TURBINE_IDS = Array.from({ length: NUM_TURBINES }, (_, i) =>
  `WT-${String(i + 1).padStart(2, '0')}`
);

// Physical constants
export const RATED_POWER = 2000; // kW
export const CUT_IN_WS = 3; // m/s
export const RATED_WS = 12; // m/s
export const CUT_OUT_WS = 25; // m/s

// ---------------------------------------------------------------------------
// PRNG (seeded)
// ---------------------------------------------------------------------------
export function mulberry32(seed: number): () => number {
  return function() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------
export function intervalIndex(day: number, hour: number, minute: number): number {
  return (day - 1) * INTERVALS_PER_DAY + hour * 6 + Math.floor(minute / 10);
}

export function powerCurve(ws: number): number {
  if (ws < CUT_IN_WS) return 0;
  if (ws >= RATED_WS) return RATED_POWER;
  const ratio = (ws - CUT_IN_WS) / (RATED_WS - CUT_IN_WS);
  return RATED_POWER * ratio * ratio * ratio;
}

// ---------------------------------------------------------------------------
// Base weather generation (shared across all turbines)
// ---------------------------------------------------------------------------
export interface BaseWeather {
  timestamps: string[];
  wsBase: number[];
  wdBase: number[];
  ambTBase: number[];
}

export function generateBaseWeather(seed: number): BaseWeather {
  const rng = mulberry32(seed);
  const timestamps: string[] = [];
  const wsBase: number[] = [];
  const wdBase: number[] = [];
  const ambTBase: number[] = [];

  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    const dayOffset = Math.floor(i / INTERVALS_PER_DAY);
    const intervalInDay = i % INTERVALS_PER_DAY;
    const hour = Math.floor(intervalInDay / 6);
    const minute = (intervalInDay % 6) * 10;

    const ts = new Date(START_DATE);
    ts.setUTCDate(ts.getUTCDate() + dayOffset);
    ts.setUTCHours(hour, minute, 0, 0);
    timestamps.push(ts.toISOString());

    // Wind speed: 5-15 m/s with daily variation
    const dailyPhase = (intervalInDay / INTERVALS_PER_DAY) * 2 * Math.PI;
    const baseWs = 8 + 3 * Math.sin(dailyPhase) + 2 * (rng() - 0.5);
    wsBase.push(Math.max(0, Math.min(CUT_OUT_WS, baseWs)));

    // Wind direction: slow drift
    const baseWd = 225 + 30 * Math.sin(dailyPhase * 0.3) + 20 * (rng() - 0.5);
    wdBase.push(((baseWd % 360) + 360) % 360);

    // Ambient temperature: 5-20°C with daily cycle
    const baseTemp = 12 + 5 * Math.sin(dailyPhase - Math.PI / 2) + 2 * (rng() - 0.5);
    ambTBase.push(baseTemp);
  }

  return { timestamps, wsBase, wdBase, ambTBase };
}
