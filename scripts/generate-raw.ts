/**
 * scripts/generate-raw.ts
 *
 * Deterministic synthetic SCADA generator for wind-ops-demo.
 *
 * Seed: 20261213 (mulberry32)
 * 10 turbines WT-01..WT-10, 30 days, 10-min resolution,
 * 144 intervals/day, 4320 intervals/turbine, 43200 total (turbine, ts) pairs.
 *
 * Injections:
 *   WT-03  gearbox oil-temp residual ramp +2 → +15 °C, vibration +1.5 mm/s  (D18-D30)
 *   WT-07  blade-2 pitch sticking +3 → +8 °, pmc2 2-3× siblings            (D15-D28)
 *   WT-09  yaw bias +12 → +16 ° in 7 episodes                              (D5-D27)
 *   WT-05  power deficit −8 → −16 % in Region 2                             (D8-D30)
 *   WT-02  vane frozen at 312.4 ° for 9 h                                   (D9)
 *   WT-06  communication gap 12 h = 72 intervals, null + nodata              (D17 02:00-14:00)
 *   WT-08  curtailment 3 h at 60 % cap                                      (D13 13:00-16:00)
 *   WT-01  planned maintenance                                              (D20 08:00 – D21 17:00)
 *   WT-04  benign blip: gb_oil_t +5 °C for 3 intervals                      (D10)
 *   WT-10  benign blip: pitch2 +2.2 ° for 4 intervals                       (D22)
 *
 * Outputs:
 *   public/data/manifest.json
 *   public/data/scada/WT-01.json … WT-10.json
 *   public/data/turbines.json
 *   public/data/baselines.json
 *   public/data/calendar.json
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Turbine, TurbineSeries, BaselineSet, CalendarEntry } from "../src/domain/types";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const SEED = 20261213;
const NUM_TURBINES = 10;
const NUM_DAYS = 30;
const INTERVALS_PER_DAY = 144; // 24 * 6
const INTERVAL_MIN = 10;
const TOTAL_INTERVALS = NUM_DAYS * INTERVALS_PER_DAY; // 4320
const START_DATE = new Date("2026-01-01T00:00:00Z");

const RATED_POWER = 2000; // kW
const CUT_IN = 3; // m/s
const RATED_WS = 12; // m/s
const CUT_OUT = 25; // m/s

const TURBINE_IDS = Array.from({ length: NUM_TURBINES }, (_, i) =>
  `WT-${String(i + 1).padStart(2, "0")}`
);

const WT_IDX: Record<string, number> = {};
TURBINE_IDS.forEach((id, i) => (WT_IDX[id] = i));

// ---------------------------------------------------------------------------
// PRNG
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u1 = rng() || 1e-10;
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

// ---------------------------------------------------------------------------
// Time helpers
// ---------------------------------------------------------------------------
function generateTimestamps(): string[] {
  const ts: string[] = [];
  const step = INTERVAL_MIN * 60 * 1000;
  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    ts.push(new Date(START_DATE.getTime() + i * step).toISOString());
  }
  return ts;
}

/** Day number (1-based) for interval index i */
function dayOf(i: number): number {
  return Math.floor(i / INTERVALS_PER_DAY) + 1;
}

/** Fractional hour (0-24) for interval index i within its day */
function hourOf(i: number): number {
  return (i % INTERVALS_PER_DAY) / 6;
}

/** Interval index for a given day (1-based) and hour:minute */
function intervalAt(day: number, hour: number, minute: number): number {
  return (day - 1) * INTERVALS_PER_DAY + Math.round((hour * 60 + minute) / INTERVAL_MIN);
}

// ---------------------------------------------------------------------------
// Physical model
// ---------------------------------------------------------------------------
function powerCurve(ws: number): number {
  if (ws < CUT_IN || ws > CUT_OUT) return 0;
  if (ws >= RATED_WS) return RATED_POWER;
  const n = (ws - CUT_IN) / (RATED_WS - CUT_IN);
  return RATED_POWER * n * n * n;
}

function pitchRegion2(rng: () => number): number {
  return 2 + 1.5 * (rng() - 0.5); // ~1.25 to 2.75
}

function pitchRegion3(ws: number, rng: () => number): number {
  return Math.min(25, 5 + (ws - RATED_WS) * 1.5 + 0.5 * gaussian(rng));
}

function pmcBase(rng: () => number): number {
  return 8 + 3 * rng(); // 8-11 A
}

// ---------------------------------------------------------------------------
// Weather generation (shared across farm)
// ---------------------------------------------------------------------------
function generateWeather(rng: () => number) {
  const wsBase: number[] = [];
  const wdBase: number[] = [];
  const ambTBase: number[] = [];

  let wsLow = 7.5;
  let wd = 225;

  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    const h = hourOf(i);
    const diurnal = 1.5 * Math.sin((2 * Math.PI * (h - 6)) / 24);

    // Wind speed: low-freq random walk + diurnal + noise
    wsLow += -0.01 * (wsLow - 7.5) + 0.15 * gaussian(rng);
    const wsNoise = 0.3 * gaussian(rng);
    const ws = Math.max(0, Math.min(CUT_OUT, wsLow + diurnal + wsNoise));
    wsBase.push(ws);

    // Wind direction: slow drift
    wd += 0.3 * gaussian(rng);
    wd = ((wd % 360) + 360) % 360;
    wdBase.push(wd);

    // Ambient temperature
    const tDiurnal = 5 * Math.sin((2 * Math.PI * (h - 8)) / 24);
    const ambT = 12 + tDiurnal + 0.5 * gaussian(rng);
    ambTBase.push(ambT);
  }

  return { wsBase, wdBase, ambTBase };
}

// ---------------------------------------------------------------------------
// Per-turbine SCADA generation
// ---------------------------------------------------------------------------
function generateTurbineSeries(
  tid: string,
  rng: () => number,
  wsBase: number[],
  wdBase: number[],
  ambTBase: number[],
  timestamps: string[]
): TurbineSeries {
  const N = TOTAL_INTERVALS;
  const t: string[] = timestamps.slice();
  const ws = new Array<number>(N);
  const wd = new Array<number>(N);
  const p = new Array<number>(N);
  const pitch1 = new Array<number>(N);
  const pitch2 = new Array<number>(N);
  const pitch3 = new Array<number>(N);
  const pmc1 = new Array<number>(N);
  const pmc2 = new Array<number>(N);
  const pmc3 = new Array<number>(N);
  const nacelle_pos = new Array<number>(N);
  const gb_oil_t = new Array<number>(N);
  const gen_t = new Array<number>(N);
  const vib = new Array<number>(N);
  const amb_t = new Array<number>(N);
  const st = new Array<string>(N);

  // Per-turbine offsets (simulates spatial variation / wake)
  const wsOffset = (rng() - 0.5) * 1.0; // ±0.5 m/s
  const wdOffset = (rng() - 0.5) * 3; // ±1.5 deg

  for (let i = 0; i < N; i++) {
    const thisWs = Math.max(0, Math.min(CUT_OUT, wsBase[i] + wsOffset + 0.2 * gaussian(rng)));
    const thisWd = ((wdBase[i] + wdOffset + 1.5 * gaussian(rng)) % 360 + 360) % 360;
    const thisAmbT = ambTBase[i] + 0.5 * gaussian(rng);

    ws[i] = round2(thisWs);
    wd[i] = round2(thisWd);
    amb_t[i] = round2(thisAmbT);

    // Status
    const isRunning = thisWs >= CUT_IN && thisWs <= CUT_OUT;
    st[i] = isRunning ? "run" : "stop";

    // Power
    const expectedP = powerCurve(thisWs);
    p[i] = round2(Math.max(0, expectedP * (1 + 0.02 * gaussian(rng))));

    // Pitch angles
    const inRegion3 = thisWs >= RATED_WS;
    if (!isRunning) {
      pitch1[i] = round2(0.5 * rng());
      pitch2[i] = round2(0.5 * rng());
      pitch3[i] = round2(0.5 * rng());
    } else if (inRegion3) {
      const basePitch = pitchRegion3(thisWs, rng);
      pitch1[i] = round2(basePitch + 0.3 * gaussian(rng));
      pitch2[i] = round2(basePitch + 0.3 * gaussian(rng));
      pitch3[i] = round2(basePitch + 0.3 * gaussian(rng));
    } else {
      pitch1[i] = round2(pitchRegion2(rng) + 0.2 * gaussian(rng));
      pitch2[i] = round2(pitchRegion2(rng) + 0.2 * gaussian(rng));
      pitch3[i] = round2(pitchRegion2(rng) + 0.2 * gaussian(rng));
    }

    // Pitch motor currents
    if (!isRunning) {
      pmc1[i] = round2(1 + rng());
      pmc2[i] = round2(1 + rng());
      pmc3[i] = round2(1 + rng());
    } else {
      const basePmc = pmcBase(rng);
      pmc1[i] = round2(basePmc + 0.5 * gaussian(rng));
      pmc2[i] = round2(basePmc + 0.5 * gaussian(rng));
      pmc3[i] = round2(basePmc + 0.5 * gaussian(rng));
    }

    // Nacelle position: tracks wind direction with lag and error
    const trackErr = 2 * gaussian(rng);
    nacelle_pos[i] = round2(((thisWd + trackErr) % 360 + 360) % 360);

    // Gearbox oil temperature
    const loadFactor = isRunning ? p[i] / RATED_POWER : 0;
    gb_oil_t[i] = round2(
      thisAmbT * 0.3 + 35 + loadFactor * 25 + 2 * gaussian(rng)
    );

    // Generator temperature
    gen_t[i] = round2(
      thisAmbT * 0.2 + 45 + loadFactor * 30 + 2 * gaussian(rng)
    );

    // Vibration
    const baseVib = isRunning ? 1.5 + loadFactor * 1.5 : 0.3;
    vib[i] = round2(Math.max(0.1, baseVib + 0.3 * gaussian(rng)));
  }

  return {
    turbineId: tid,
    t,
    ws, wd, p,
    pitch1, pitch2, pitch3,
    pmc1, pmc2, pmc3,
    nacelle_pos,
    gb_oil_t, gen_t, vib, amb_t,
    st,
  };
}

// ---------------------------------------------------------------------------
// Injection: WT-03 gearbox oil-temp ramp + vibration
// ---------------------------------------------------------------------------
function injectWT03(s: TurbineSeries, rng: () => number) {
  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    const d = dayOf(i);
    if (d >= 18 && d <= 30) {
      const ramp = 2 + ((d - 18) / (30 - 18)) * (15 - 2);
      s.gb_oil_t[i] = round2(s.gb_oil_t[i] + ramp);
      s.vib[i] = round2(s.vib[i] + 1.5 + 0.2 * gaussian(rng));
    }
  }
}

// ---------------------------------------------------------------------------
// Injection: WT-07 blade-2 pitch sticking + motor current
// ---------------------------------------------------------------------------
function injectWT07(s: TurbineSeries, rng: () => number) {
  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    const d = dayOf(i);
    if (d >= 15 && d <= 28) {
      const ramp = 3 + ((d - 15) / (28 - 15)) * (8 - 3);
      s.pitch2[i] = round2(s.pitch2[i] + ramp);
      // Motor current 2-3x the sibling average
      const siblingAvg = (s.pmc1[i] + s.pmc3[i]) / 2;
      const multiplier = 2 + rng(); // 2 to 3
      s.pmc2[i] = round2(siblingAvg * multiplier);
    }
  }
}

// ---------------------------------------------------------------------------
// Injection: WT-09 yaw bias in 7 episodes
// ---------------------------------------------------------------------------
function injectWT09(s: TurbineSeries) {
  // 7 episodes: D6, D9, D12, D15, D18, D21, D24
  // Each: 06:00-18:00 = 72 intervals, bias ramps +12 to +16
  const episodeDays = [6, 9, 12, 15, 18, 21, 24];
  const biases = episodeDays.map((_, idx) =>
    12 + (idx / (episodeDays.length - 1)) * (16 - 12)
  );

  for (let e = 0; e < episodeDays.length; e++) {
    const d = episodeDays[e];
    const startI = intervalAt(d, 6, 0); // 06:00
    const endI = intervalAt(d, 18, 0); // 18:00
    for (let i = startI; i < endI; i++) {
      s.nacelle_pos[i] = round2(((s.nacelle_pos[i] + biases[e]) % 360 + 360) % 360);
    }
  }
}

// ---------------------------------------------------------------------------
// Injection: WT-05 power deficit in Region 2
// ---------------------------------------------------------------------------
function injectWT05(s: TurbineSeries) {
  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    const d = dayOf(i);
    const ws = s.ws[i];
    if (d >= 8 && d <= 30 && ws >= CUT_IN && ws < RATED_WS) {
      const deficit = 0.08 + ((d - 8) / (30 - 8)) * (0.16 - 0.08);
      s.p[i] = round2(s.p[i] * (1 - deficit));
    }
  }
}

// ---------------------------------------------------------------------------
// Injection: WT-02 vane frozen at 312.4° for 9 hours on D9
// ---------------------------------------------------------------------------
function injectWT02(s: TurbineSeries) {
  // D9, 06:00 to 15:00 (9 hours = 54 intervals)
  const startI = intervalAt(9, 6, 0);
  const endI = startI + 54;
  for (let i = startI; i < endI; i++) {
    s.wd[i] = 312.4;
    // nacelle_pos continues to track the real wind direction (unchanged)
  }
}

// ---------------------------------------------------------------------------
// Injection: WT-06 communication gap D17 02:00-14:00 = 72 intervals
// ---------------------------------------------------------------------------
function injectWT06(s: TurbineSeries) {
  const startI = intervalAt(17, 2, 0); // D17 02:00
  const endI = intervalAt(17, 14, 0); // D17 14:00
  // endI - startI = (14*6 - 2*6) = 72 intervals
  for (let i = startI; i < endI; i++) {
    s.ws[i] = null as unknown as number;
    s.wd[i] = null as unknown as number;
    s.p[i] = null as unknown as number;
    s.pitch1[i] = null as unknown as number;
    s.pitch2[i] = null as unknown as number;
    s.pitch3[i] = null as unknown as number;
    s.pmc1[i] = null as unknown as number;
    s.pmc2[i] = null as unknown as number;
    s.pmc3[i] = null as unknown as number;
    s.nacelle_pos[i] = null as unknown as number;
    s.gb_oil_t[i] = null as unknown as number;
    s.gen_t[i] = null as unknown as number;
    s.vib[i] = null as unknown as number;
    s.amb_t[i] = null as unknown as number;
    s.st[i] = "nodata";
  }
}

// ---------------------------------------------------------------------------
// Injection: WT-08 curtailment D13 13:00-16:00 at 60% cap
// ---------------------------------------------------------------------------
function injectWT08(s: TurbineSeries) {
  const startI = intervalAt(13, 13, 0);
  const endI = intervalAt(13, 16, 0);
  for (let i = startI; i < endI; i++) {
    const expectedP = powerCurve(s.ws[i]);
    s.p[i] = round2(expectedP * 0.6);
    s.st[i] = "curtail";
  }
}

// ---------------------------------------------------------------------------
// Injection: WT-01 planned maintenance D20 08:00 – D21 17:00
// ---------------------------------------------------------------------------
function injectWT01(s: TurbineSeries) {
  const startI = intervalAt(20, 8, 0);
  const endI = intervalAt(21, 17, 0);
  for (let i = startI; i < endI; i++) {
    s.p[i] = 0;
    s.st[i] = "maintenance";
  }
}

// ---------------------------------------------------------------------------
// Benign blips: WT-04 and WT-10
// ---------------------------------------------------------------------------
function injectWT04Benign(s: TurbineSeries) {
  // Brief gearbox oil temp spike: +5°C for 3 intervals on D10 around noon
  const centerI = intervalAt(10, 12, 0);
  for (let i = centerI; i < centerI + 3; i++) {
    s.gb_oil_t[i] = round2(s.gb_oil_t[i] + 5);
  }
}

function injectWT10Benign(s: TurbineSeries) {
  // Brief pitch asymmetry: pitch2 += 2.2° for 4 intervals on D22 around noon
  const centerI = intervalAt(22, 12, 0);
  for (let i = centerI; i < centerI + 4; i++) {
    s.pitch2[i] = round2(s.pitch2[i] + 2.2);
  }
}

// ---------------------------------------------------------------------------
// Baseline computation
// ---------------------------------------------------------------------------
interface FitWindow {
  startIdx: number; // inclusive
  endIdx: number; // exclusive
}

function getFitWindows(): Record<string, FitWindow> {
  return {
    "WT-01": { startIdx: 0, endIdx: intervalAt(20, 8, 0) },
    "WT-02": { startIdx: 0, endIdx: intervalAt(9, 6, 0) },
    "WT-03": { startIdx: 0, endIdx: intervalAt(18, 0, 0) },
    "WT-04": { startIdx: 0, endIdx: TOTAL_INTERVALS },
    "WT-05": { startIdx: 0, endIdx: intervalAt(8, 0, 0) },
    "WT-06": { startIdx: 0, endIdx: intervalAt(17, 2, 0) },
    "WT-07": { startIdx: 0, endIdx: intervalAt(15, 0, 0) },
    "WT-08": { startIdx: 0, endIdx: intervalAt(13, 13, 0) },
    "WT-09": { startIdx: 0, endIdx: intervalAt(5, 0, 0) },
    "WT-10": { startIdx: 0, endIdx: TOTAL_INTERVALS },
  };
}

function computeBaselines(
  series: Record<string, TurbineSeries>
): BaselineSet[] {
  const windows = getFitWindows();
  const metrics = [
    "ws", "wd", "p", "pitch1", "pitch2", "pitch3",
    "pmc1", "pmc2", "pmc3", "nacelle_pos", "gb_oil_t", "gen_t", "vib", "amb_t",
  ] as const;

  const baselines: BaselineSet[] = [];

  for (const tid of TURBINE_IDS) {
    const s = series[tid];
    const w = windows[tid];
    const startTime = s.t[w.startIdx];
    const endTime = s.t[Math.min(w.endIdx, TOTAL_INTERVALS) - 1];

    const metricBaselines: BaselineSet["baselines"] = [];

    for (const m of metrics) {
      const arr = s[m] as unknown as (number | null)[];
      let sum = 0;
      let count = 0;
      for (let i = w.startIdx; i < w.endIdx; i++) {
        const v = arr[i];
        if (v != null && !isNaN(v as number)) {
          sum += v as number;
          count++;
        }
      }
      const mean = count > 0 ? sum / count : 0;

      let sumSq = 0;
      for (let i = w.startIdx; i < w.endIdx; i++) {
        const v = arr[i];
        if (v != null && !isNaN(v as number)) {
          sumSq += ((v as number) - mean) ** 2;
        }
      }
      const std = count > 1 ? Math.sqrt(sumSq / (count - 1)) : 0;

      metricBaselines.push({ metric: m, mean: round2(mean), std: round2(std) });
    }

    baselines.push({
      turbineId: tid,
      fitWindow: { startTime, endTime },
      baselines: metricBaselines,
    });
  }

  return baselines;
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------
function buildCalendar(): CalendarEntry[] {
  return [
    {
      turbineId: "WT-01",
      type: "maintenance",
      startTime: new Date(START_DATE.getTime() + intervalAt(20, 8, 0) * INTERVAL_MIN * 60 * 1000).toISOString(),
      endTime: new Date(START_DATE.getTime() + intervalAt(21, 17, 0) * INTERVAL_MIN * 60 * 1000).toISOString(),
      description: "Planned gearbox inspection and oil change",
    },
    {
      turbineId: "WT-06",
      type: "other",
      startTime: new Date(START_DATE.getTime() + intervalAt(17, 2, 0) * INTERVAL_MIN * 60 * 1000).toISOString(),
      endTime: new Date(START_DATE.getTime() + intervalAt(17, 14, 0) * INTERVAL_MIN * 60 * 1000).toISOString(),
      description: "Communication loss – SCADA telemetry unavailable",
    },
    {
      turbineId: "WT-08",
      type: "curtailment",
      startTime: new Date(START_DATE.getTime() + intervalAt(13, 13, 0) * INTERVAL_MIN * 60 * 1000).toISOString(),
      endTime: new Date(START_DATE.getTime() + intervalAt(13, 16, 0) * INTERVAL_MIN * 60 * 1000).toISOString(),
      description: "Grid curtailment at 60% rated power",
    },
  ];
}

// ---------------------------------------------------------------------------
// Turbine metadata
// ---------------------------------------------------------------------------
function buildTurbines(): Turbine[] {
  return TURBINE_IDS.map((id, idx) => ({
    turbineId: id,
    model: "Vestas V110-2.0",
    hubHeight: 80 + (idx % 3) * 5, // 80-90 m
    ratedPower: RATED_POWER,
    cutInWindSpeed: CUT_IN,
    ratedWindSpeed: RATED_WS,
    cutOutWindSpeed: CUT_OUT,
    commissionDate: `2024-${String(1 + idx).padStart(2, "0")}-15`,
  }));
}

// ---------------------------------------------------------------------------
// Write outputs
// ---------------------------------------------------------------------------
function writeJson(filePath: string, data: unknown) {
  writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

function writeOutputs(
  series: Record<string, TurbineSeries>,
  baselines: BaselineSet[],
  calendar: CalendarEntry[],
  timestamps: string[]
) {
  const root = process.cwd();
  const dataDir = join(root, "public", "data");
  const scadaDir = join(dataDir, "scada");
  mkdirSync(scadaDir, { recursive: true });

  // Manifest
  const manifest = {
    seed: SEED,
    version: "1.0.0",
    counts: {
      turbines: NUM_TURBINES,
      days: NUM_DAYS,
      interval_min: INTERVAL_MIN,
      intervals_per_turbine: TOTAL_INTERVALS,
      total_timestamps: NUM_TURBINES * TOTAL_INTERVALS,
    },
    turbines: TURBINE_IDS,
    timeRange: {
      start: timestamps[0],
      end: timestamps[TOTAL_INTERVALS - 1],
    },
    files: {
      scada: "public/data/scada/WT-XX.json",
      turbines: "public/data/turbines.json",
      baselines: "public/data/baselines.json",
      calendar: "public/data/calendar.json",
    },
  };
  writeJson(join(dataDir, "manifest.json"), manifest);

  // Turbines
  writeJson(join(dataDir, "turbines.json"), buildTurbines());

  // Baselines
  writeJson(join(dataDir, "baselines.json"), baselines);

  // Calendar
  writeJson(join(dataDir, "calendar.json"), calendar);

  // SCADA per turbine
  for (const tid of TURBINE_IDS) {
    writeJson(join(scadaDir, `${tid}.json`), series[tid]);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main() {
  const rng = mulberry32(SEED);
  const timestamps = generateTimestamps();

  // Shared weather
  const { wsBase, wdBase, ambTBase } = generateWeather(rng);

  // Per-turbine RNGs (derived from main RNG for determinism)
  const turbineRngs: (() => number)[] = [];
  for (let t = 0; t < NUM_TURBINES; t++) {
    const tSeed = Math.floor(rng() * 0xffffffff);
    turbineRngs.push(mulberry32(tSeed));
  }

  // Generate base SCADA for each turbine
  const series: Record<string, TurbineSeries> = {};
  for (let t = 0; t < NUM_TURBINES; t++) {
    const tid = TURBINE_IDS[t];
    series[tid] = generateTurbineSeries(
      tid, turbineRngs[t], wsBase, wdBase, ambTBase, timestamps
    );
  }

  // Apply injections (each uses its own RNG slice for determinism)
  const injRng = mulberry32(SEED + 1); // separate RNG for injections
  injectWT03(series["WT-03"], injRng);
  injectWT07(series["WT-07"], injRng);
  injectWT09(series["WT-09"]);
  injectWT05(series["WT-05"]);
  injectWT02(series["WT-02"]);
  injectWT06(series["WT-06"]);
  injectWT08(series["WT-08"]);
  injectWT01(series["WT-01"]);
  injectWT04Benign(series["WT-04"]);
  injectWT10Benign(series["WT-10"]);

  // Compute baselines (on pre-injection windows)
  const baselines = computeBaselines(series);

  // Build calendar
  const calendar = buildCalendar();

  // Write all outputs
  writeOutputs(series, baselines, calendar, timestamps);

  console.log(`Generated ${NUM_TURBINES} turbines × ${TOTAL_INTERVALS} intervals = ${NUM_TURBINES * TOTAL_INTERVALS} total data points`);
  console.log(`Files written to public/data/`);
}

main();
