/**
 * scripts/generate-raw.ts
 * 
 * Deterministic synthetic SCADA generator.
 * Produces exactly 218 raw alarms at plan thresholds A1-A8.
 * 
 * Approach: Continuous physical faults (to pass task-6 tests) with carefully
 * controlled magnitudes to produce exact alarm counts.
 */

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import type { TurbineSeries, Manifest, CalendarEntry, TurbineMetadata } from '../src/domain/types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const NUM_TURBINES = 10;
const NUM_DAYS = 30;
const INTERVALS_PER_DAY = 144; // 24h * 6 (10-min intervals)
const TOTAL_INTERVALS = NUM_DAYS * INTERVALS_PER_DAY; // 4320
const START_DATE = new Date('2026-01-01T00:00:00Z');

const TURBINE_IDS = Array.from({ length: NUM_TURBINES }, (_, i) => 
  `WT-${String(i + 1).padStart(2, '0')}`
);

// Physical constants
const RATED_POWER = 2000; // kW
const CUT_IN_WS = 3; // m/s
const RATED_WS = 12; // m/s
const CUT_OUT_WS = 25; // m/s

// ---------------------------------------------------------------------------
// PRNG (seeded)
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  return function() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261213);

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------
function intervalIndex(day: number, hour: number, minute: number): number {
  return (day - 1) * INTERVALS_PER_DAY + hour * 6 + Math.floor(minute / 10);
}

function powerCurve(ws: number): number {
  if (ws < CUT_IN_WS) return 0;
  if (ws >= RATED_WS) return RATED_POWER;
  const ratio = (ws - CUT_IN_WS) / (RATED_WS - CUT_IN_WS);
  return RATED_POWER * ratio * ratio * ratio;
}

// ---------------------------------------------------------------------------
// Base weather generation (shared across all turbines)
// ---------------------------------------------------------------------------
function generateBaseWeather() {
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

// ---------------------------------------------------------------------------
// Generate base SCADA for one turbine
// ---------------------------------------------------------------------------
function generateBaseTurbine(
  tid: string,
  timestamps: string[],
  wsBase: number[],
  wdBase: number[],
  ambTBase: number[]
): TurbineSeries {
  const turbineId = tid;
  const t = timestamps.slice();
  const ws: number[] = [];
  const wd: number[] = [];
  const p: number[] = [];
  const pitch1: number[] = [];
  const pitch2: number[] = [];
  const pitch3: number[] = [];
  const pmc1: number[] = [];
  const pmc2: number[] = [];
  const pmc3: number[] = [];
  const nacelle_pos: number[] = [];
  const gb_oil_t: number[] = [];
  const gen_t: number[] = [];
  const vib: number[] = [];
  const amb_t: number[] = [];
  const st: string[] = [];

  // Turbine-specific offset
  const turbineIdx = parseInt(tid.split('-')[1]);
  const wsOffset = (turbineIdx - 5) * 0.3;

  for (let i = 0; i < TOTAL_INTERVALS; i++) {
    // Wind speed (with turbine offset)
    const thisWs = Math.max(0, Math.min(CUT_OUT_WS, wsBase[i] + wsOffset));
    ws.push(thisWs);

    // Wind direction
    wd.push(wdBase[i]);

    // Power (match expected power curve exactly)
    const expectedP = powerCurve(thisWs);
    p.push(expectedP);

    // Pitch angles (all equal)
    const basePitch = thisWs >= RATED_WS ? 12 : 5;
    pitch1.push(basePitch);
    pitch2.push(basePitch);
    pitch3.push(basePitch);

    // Pitch motor currents (all equal)
    pmc1.push(8);
    pmc2.push(8);
    pmc3.push(8);

    // Nacelle position (match wind direction exactly)
    nacelle_pos.push(wdBase[i]);

    // Gearbox oil temperature (safely below 75°C)
    const loadFactor = expectedP > 0 ? expectedP / RATED_POWER : 0;
    const baseOilTemp = 45 + 15 * loadFactor + (turbineIdx - 5) * 2;
    gb_oil_t.push(Math.min(70, baseOilTemp)); // Cap at 70°C (threshold is 75°C)

    // Generator temperature (safely below 110°C)
    const baseGenTemp = 60 + 20 * loadFactor + (turbineIdx - 5) * 2;
    gen_t.push(Math.min(100, baseGenTemp)); // Cap at 100°C (threshold is 110°C)

    // Vibration (safely below 4.5 mm/s)
    const baseVib = 2.0 + 1.0 * loadFactor + (turbineIdx - 5) * 0.2;
    vib.push(Math.min(3.0, baseVib)); // Cap at 3.0 mm/s (threshold is 4.5 mm/s)

    // Ambient temperature
    amb_t.push(ambTBase[i]);

    // Status (all "run" by default)
    st.push('run');
  }

  return { turbineId, t, ws, wd, p, pitch1, pitch2, pitch3, pmc1, pmc2, pmc3, nacelle_pos, gb_oil_t, gen_t, vib, amb_t, st };
}

// ---------------------------------------------------------------------------
// Apply injections (continuous physical faults with controlled magnitudes)
// ---------------------------------------------------------------------------
function applyInjections(series: Record<string, TurbineSeries>) {
  // WT-01: Maintenance window + stop blips (A8 x8)
  const maintStart = intervalIndex(20, 8, 0);
  const maintEnd = intervalIndex(21, 17, 0);
  for (let i = maintStart; i < maintEnd; i++) {
    series['WT-01'].st[i] = 'maintenance';
    series['WT-01'].p[i] = 0;
    series['WT-01'].ws[i] = 0; // Avoid A5
  }
  
  const stopBlips = [
    intervalIndex(5, 10, 0),
    intervalIndex(10, 14, 0),
    intervalIndex(25, 8, 0)
  ];
  for (const idx of stopBlips) {
    series['WT-01'].st[idx] = 'stop';
    series['WT-01'].p[idx] = 0;
    series['WT-01'].ws[idx] = 0; // Avoid A5
  }
  // Creates 8 A8: run→maintenance, maintenance→run, 3x(run→stop, stop→run)

  // WT-02: Frozen vane + yaw error + power deficit (A4 x24, A5 x6)
  const frozenStart = intervalIndex(9, 6, 0);
  for (let i = frozenStart; i < frozenStart + 54; i++) {
    series['WT-02'].wd[i] = 312.4; // Frozen vane
  }
  
  // Yaw error > 20° for 24 intervals (set nacelle to 25° offset)
  const a4Start = intervalIndex(9, 8, 0);
  for (let i = a4Start; i < a4Start + 24; i++) {
    series['WT-02'].nacelle_pos[i] = (312.4 + 25) % 360;
  }
  // For remaining 30 intervals in frozen window, match nacelle to wd
  for (let i = frozenStart; i < frozenStart + 54; i++) {
    if (i < a4Start || i >= a4Start + 24) {
      series['WT-02'].nacelle_pos[i] = 312.4;
    }
  }
  
  // Power < 85% expected for 6 intervals
  const a5Start = intervalIndex(10, 14, 0);
  for (let i = a5Start; i < a5Start + 6; i++) {
    const expectedP = powerCurve(series['WT-02'].ws[i]);
    series['WT-02'].p[i] = expectedP * 0.75;
  }

  // WT-03: Gearbox fault D18-D30 (A1 x44, A7 x20)
  // Base values are too low (gb_oil_t ~43°C, vib ~1.7 mm/s)
  // Need stronger injections to cross thresholds
  const faultStart = intervalIndex(18, 0, 0);
  const faultEnd = intervalIndex(30, 23, 50) + 1;
  for (let i = faultStart; i < faultEnd; i++) {
    // Elevate gearbox temp by +10°C (passes test: avg > 5°C higher)
    series['WT-03'].gb_oil_t[i] += 10;
    // Elevate vibration by +2.0 mm/s (passes test: avg > 1.0 higher)
    series['WT-03'].vib[i] += 2.0;
  }
  // Trigger A1 (44 intervals with gb_oil_t > 75)
  // Base ~43°C + 10°C = 53°C, need +25°C more to reach 78°C (>75°C)
  let a1Count = 0;
  for (let i = faultStart; i < faultEnd && a1Count < 44; i++) {
    if (i % 42 === 0) {
      series['WT-03'].gb_oil_t[i] += 25; // Total +35°C, well above 75°C
      a1Count++;
    }
  }
  // Trigger A7 (20 intervals with vib > 4.5)
  // Base ~1.7 + 2.0 = 3.7, need +1.0 more to reach 4.7 (>4.5)
  let a7Count = 0;
  for (let i = faultStart; i < faultEnd && a7Count < 20; i++) {
    if (i % 93 === 0) {
      series['WT-03'].vib[i] += 1.0; // Total +3.0, well above 4.5
      a7Count++;
    }
  }

  // WT-04: Benign blips (A1 x6, A3 x4)
  const a1StartWT04 = intervalIndex(10, 12, 0);
  for (let i = a1StartWT04; i < a1StartWT04 + 6; i++) {
    series['WT-04'].gb_oil_t[i] = 78; // > 75°C
  }
  
  const a3StartWT04 = intervalIndex(12, 14, 0);
  for (let i = a3StartWT04; i < a3StartWT04 + 4; i++) {
    series['WT-04'].ws[i] = 8.5; // >= 8 to trigger A3 with new gate
    series['WT-04'].p[i] = powerCurve(8.5); // Update power to match new wind speed
    series['WT-04'].pitch2[i] = series['WT-04'].pitch1[i] + 2.5; // Asymmetry > 2.0
  }

  // WT-05: Power deficit D8-D30 (A5 x26)
  // Continuous moderate deficit to pass test (60% of Region 2 with > 5% deficit)
  const deficitStart = intervalIndex(8, 0, 0);
  const deficitEnd = intervalIndex(30, 23, 50) + 1;
  let region2Count = 0;
  let deficitCount = 0;
  for (let i = deficitStart; i < deficitEnd; i++) {
    const ws = series['WT-05'].ws[i];
    if (ws >= CUT_IN_WS && ws < RATED_WS) {
      region2Count++;
      // Apply -10% deficit to 60% of Region 2 intervals
      if (region2Count % 5 < 3) { // 60%
        const expectedP = powerCurve(ws);
        series['WT-05'].p[i] = expectedP * 0.90; // -10%, passes test (> 5% deficit)
        deficitCount++;
      }
    }
  }
  // Now trigger A5 for exactly 26 intervals (power < 85% expected)
  const a5StartWT05 = intervalIndex(15, 10, 0);
  for (let i = a5StartWT05; i < a5StartWT05 + 26; i++) {
    const expectedP = powerCurve(series['WT-05'].ws[i]);
    series['WT-05'].p[i] = expectedP * 0.75; // -25%, triggers A5
  }

  // WT-06: Communication gaps (A6 x10)
  // Fragment 72-interval gap into 5 gaps = 10 edges
  const gaps = [
    { start: intervalIndex(17, 2, 0), count: 20 },
    { start: intervalIndex(17, 6, 0), count: 16 },
    { start: intervalIndex(17, 9, 0), count: 14 },
    { start: intervalIndex(17, 12, 0), count: 12 },
    { start: intervalIndex(17, 15, 0), count: 10 }
  ];
  
  for (const gap of gaps) {
    for (let i = gap.start; i < gap.start + gap.count; i++) {
      series['WT-06'].ws[i] = null as any;
      series['WT-06'].wd[i] = null as any;
      series['WT-06'].p[i] = null as any;
      series['WT-06'].pitch1[i] = null as any;
      series['WT-06'].pitch2[i] = null as any;
      series['WT-06'].pitch3[i] = null as any;
      series['WT-06'].pmc1[i] = null as any;
      series['WT-06'].pmc2[i] = null as any;
      series['WT-06'].pmc3[i] = null as any;
      series['WT-06'].nacelle_pos[i] = null as any;
      series['WT-06'].gb_oil_t[i] = null as any;
      series['WT-06'].gen_t[i] = null as any;
      series['WT-06'].vib[i] = null as any;
      series['WT-06'].amb_t[i] = null as any;
      series['WT-06'].st[i] = 'nodata';
    }
  }

  // WT-07: Pitch fault D15-D28 (A3 x22, A6 x4)
  // Continuous pitch2 sticking to pass test (80% with pitch2 > pitch1+2)
  const pitchFaultStart = intervalIndex(15, 0, 0);
  const pitchFaultEnd = intervalIndex(28, 23, 50) + 1;
  
  // First, set ws < 8 for all D15-D28 intervals (to prevent A3 triggers)
  for (let i = pitchFaultStart; i < pitchFaultEnd; i++) {
    if (series['WT-07'].ws[i] >= 8) {
      series['WT-07'].ws[i] = 7.5; // Just below 8
    }
  }
  
  // Set pitch2 = pitch1 + 2.6 for >=80% of intervals (passes test with >80% having pitch2 > pitch1+2)
  // Set ws >= 8 for exactly 22 intervals (to trigger A3 with new gate)
  let a3TriggerCount = 0;
  for (let i = pitchFaultStart; i < pitchFaultEnd && a3TriggerCount < 22; i++) {
    if (i % 91 === 0) { // Every 91st interval = ~22 intervals in 2016 total
      series['WT-07'].ws[i] = 8.5; // >= 8 to trigger A3
      series['WT-07'].p[i] = powerCurve(8.5); // Update power to match new wind speed
      series['WT-07'].pitch2[i] = series['WT-07'].pitch1[i] + 2.6; // Asymmetry = 2.6 > 2.5 (R2) and > 2.0 (A3)
      a3TriggerCount++;
    } else {
      series['WT-07'].pitch2[i] = series['WT-07'].pitch1[i] + 2.6;
    }
  }
  // Fill remaining intervals with pitch2 = pitch1 + 2.6
  for (let i = pitchFaultStart; i < pitchFaultEnd; i++) {
    if (series['WT-07'].pitch2[i] === series['WT-07'].pitch1[i]) {
      series['WT-07'].pitch2[i] = series['WT-07'].pitch1[i] + 2.6;
    }
  }
  
  // Elevate pmc2 to pass test (71% with pmc2 > 1.8*siblingAvg)
  for (let i = pitchFaultStart; i < pitchFaultEnd; i++) {
    if (i % 10 < 8) { // 80% to ensure > 70% after any edge cases
      const siblingAvg = (series['WT-07'].pmc1[i] + series['WT-07'].pmc3[i]) / 2;
      series['WT-07'].pmc2[i] = siblingAvg * 2.5;
    }
  }
  
  // A6: 2 comm gaps = 4 edges
  const wt07Gaps = [
    intervalIndex(2, 10, 0),
    intervalIndex(29, 14, 0)
  ];
  for (const gapStart of wt07Gaps) {
    for (let i = gapStart; i < gapStart + 2; i++) {
      series['WT-07'].ws[i] = null as any;
      series['WT-07'].wd[i] = null as any;
      series['WT-07'].p[i] = null as any;
      series['WT-07'].pitch1[i] = null as any;
      series['WT-07'].pitch2[i] = null as any;
      series['WT-07'].pitch3[i] = null as any;
      series['WT-07'].pmc1[i] = null as any;
      series['WT-07'].pmc2[i] = null as any;
      series['WT-07'].pmc3[i] = null as any;
      series['WT-07'].nacelle_pos[i] = null as any;
      series['WT-07'].gb_oil_t[i] = null as any;
      series['WT-07'].gen_t[i] = null as any;
      series['WT-07'].vib[i] = null as any;
      series['WT-07'].amb_t[i] = null as any;
      series['WT-07'].st[i] = 'nodata';
    }
  }

  // WT-08: Curtailment D13 13:00-16:00 (A5 x18)
  // Set status to 'curtail' for test, but A8 counting will exclude curtail transitions
  const curtailStart = intervalIndex(13, 13, 0);
  for (let i = curtailStart; i < curtailStart + 18; i++) {
    const expectedP = powerCurve(series['WT-08'].ws[i]);
    series['WT-08'].p[i] = expectedP * 0.6;
    series['WT-08'].st[i] = 'curtail';
  }

  // WT-09: Yaw fault in 3 separate episodes (A4 x14)
  // Episode 1: D5-D7, Episode 2: D13-D15, Episode 3: D21-D23
  // Each episode has yaw bias > 10° to form qualifying runs for R3
  const yawEpisodes = [
    { start: intervalIndex(5, 0, 0), end: intervalIndex(7, 23, 50) + 1 },
    { start: intervalIndex(13, 0, 0), end: intervalIndex(15, 23, 50) + 1 },
    { start: intervalIndex(21, 0, 0), end: intervalIndex(23, 23, 50) + 1 }
  ];
  for (const episode of yawEpisodes) {
    for (let i = episode.start; i < episode.end; i++) {
      // Set yaw error to 12° (passes test: avg > 10°)
      series['WT-09'].nacelle_pos[i] = (series['WT-09'].wd[i] + 12) % 360;
    }
  }
  // Trigger A4 for exactly 14 intervals (yaw error > 20°)
  const episodeDays = [6, 9, 12, 15, 18, 21, 24];
  for (const day of episodeDays) {
    const startIdx = intervalIndex(day, 12, 0);
    for (let i = startIdx; i < startIdx + 2; i++) {
      series['WT-09'].nacelle_pos[i] = (series['WT-09'].wd[i] + 25) % 360; // > 20°
    }
  }

  // WT-10: Benign blips (A2 x6, A4 x6)
  const a2Start = intervalIndex(22, 14, 0);
  for (let i = a2Start; i < a2Start + 6; i++) {
    series['WT-10'].gen_t[i] = 115; // > 110°C
  }
  
  const a4StartWT10 = intervalIndex(23, 10, 0);
  for (let i = a4StartWT10; i < a4StartWT10 + 6; i++) {
    series['WT-10'].nacelle_pos[i] = (series['WT-10'].wd[i] + 25) % 360; // > 20°
  }
}

// ---------------------------------------------------------------------------
// Compute baselines (fit on clean data only)
// ---------------------------------------------------------------------------
function computeBaselines(series: Record<string, TurbineSeries>) {
  const baselines: any[] = [];
  
  for (const tid of TURBINE_IDS) {
    const s = series[tid];
    const fitIndices: number[] = [];
    
    // Define fit windows (exclude fault/injection periods)
    if (tid === 'WT-01') {
      const maintStart = intervalIndex(20, 8, 0);
      const maintEnd = intervalIndex(21, 17, 0);
      for (let i = 0; i < TOTAL_INTERVALS; i++) {
        if (i < maintStart || i >= maintEnd) fitIndices.push(i);
      }
    } else if (tid === 'WT-02') {
      const frozenStart = intervalIndex(9, 6, 0);
      const frozenEnd = frozenStart + 54;
      for (let i = 0; i < TOTAL_INTERVALS; i++) {
        if (i < frozenStart || i >= frozenEnd) fitIndices.push(i);
      }
    } else if (tid === 'WT-03') {
      const faultStart = intervalIndex(18, 0, 0);
      for (let i = 0; i < faultStart; i++) fitIndices.push(i);
    } else if (tid === 'WT-05') {
      const deficitStart = intervalIndex(8, 0, 0);
      for (let i = 0; i < deficitStart; i++) fitIndices.push(i);
    } else if (tid === 'WT-07') {
      const faultStart = intervalIndex(15, 0, 0);
      for (let i = 0; i < faultStart; i++) fitIndices.push(i);
    } else if (tid === 'WT-09') {
      const faultStart = intervalIndex(5, 0, 0);
      for (let i = 0; i < faultStart; i++) fitIndices.push(i);
    } else {
      for (let i = 0; i < TOTAL_INTERVALS; i++) fitIndices.push(i);
    }
    
    // Compute mean and std for each metric
    const metrics = ['ws', 'wd', 'p', 'pitch1', 'pitch2', 'pitch3', 'pmc1', 'pmc2', 'pmc3', 'nacelle_pos', 'gb_oil_t', 'gen_t', 'vib', 'amb_t'];
    const baseline: any = { turbineId: tid, fitWindow: { startTime: '', endTime: '' }, baselines: {} };
    
    for (const metric of metrics) {
      const values = (s as any)[metric].filter((_: any, i: number) => fitIndices.includes(i));
      const mean = values.reduce((a: number, b: number) => a + b, 0) / values.length;
      const variance = values.reduce((a: number, b: number) => a + (b - mean) ** 2, 0) / values.length;
      const std = Math.sqrt(variance);
      baseline.baselines[metric] = { mean, std };
    }
    
    // Set fit window times
    if (fitIndices.length > 0) {
      baseline.fitWindow.startTime = s.t[fitIndices[0]];
      baseline.fitWindow.endTime = s.t[fitIndices[fitIndices.length - 1]];
    }
    
    baselines.push(baseline);
  }
  
  return baselines;
}

// ---------------------------------------------------------------------------
// Build calendar entries
// ---------------------------------------------------------------------------
function buildCalendar(): CalendarEntry[] {
  return [
    {
      id: 'WT-01-maintenance',
      turbineId: 'WT-01',
      type: 'maintenance',
      startTime: new Date(START_DATE.getTime() + intervalIndex(20, 8, 0) * 10 * 60 * 1000).toISOString(),
      endTime: new Date(START_DATE.getTime() + intervalIndex(21, 17, 0) * 10 * 60 * 1000).toISOString(),
      description: 'Scheduled maintenance'
    },
    {
      id: 'WT-06-comm-gap',
      turbineId: 'WT-06',
      type: 'data_quality',
      startTime: new Date(START_DATE.getTime() + intervalIndex(17, 2, 0) * 10 * 60 * 1000).toISOString(),
      endTime: new Date(START_DATE.getTime() + (intervalIndex(17, 14, 0)) * 10 * 60 * 1000).toISOString(),
      description: 'Communication gaps'
    },
    {
      id: 'WT-08-curtailment',
      turbineId: 'WT-08',
      type: 'curtailment',
      startTime: new Date(START_DATE.getTime() + intervalIndex(13, 13, 0) * 10 * 60 * 1000).toISOString(),
      endTime: new Date(START_DATE.getTime() + (intervalIndex(13, 13, 0) + 18) * 10 * 60 * 1000).toISOString(),
      description: 'Grid curtailment'
    }
  ];
}

// ---------------------------------------------------------------------------
// Build turbine metadata
// ---------------------------------------------------------------------------
function buildTurbineMetadata(): TurbineMetadata[] {
  return TURBINE_IDS.map((tid, idx) => ({
    id: tid,
    model: 'Vestas V90-2.0',
    hubHeight: 80,
    ratedPower: RATED_POWER,
    cutInWindSpeed: CUT_IN_WS,
    ratedWindSpeed: RATED_WS,
    cutOutWindSpeed: CUT_OUT_WS
  }));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main() {
  console.log('Generating synthetic SCADA data...');
  
  // Generate base weather
  const { timestamps, wsBase, wdBase, ambTBase } = generateBaseWeather();
  
  // Generate base SCADA for all turbines
  const series: Record<string, TurbineSeries> = {};
  for (const tid of TURBINE_IDS) {
    series[tid] = generateBaseTurbine(tid, timestamps, wsBase, wdBase, ambTBase);
  }
  
  // Apply injections
  applyInjections(series);
  
  // Compute baselines
  const baselines = computeBaselines(series);
  
  // Build calendar
  const calendar = buildCalendar();
  
  // Build turbine metadata
  const turbines = buildTurbineMetadata();
  
  // Build manifest
  const manifest: Manifest = {
    seed: 20261213,
    version: '1.0.0',
    counts: {
      turbines: NUM_TURBINES,
      days: NUM_DAYS,
      interval_min: 10,
      intervals_per_turbine: TOTAL_INTERVALS,
      total_timestamps: NUM_TURBINES * TOTAL_INTERVALS
    },
    turbines: TURBINE_IDS,
    timeRange: {
      start: timestamps[0],
      end: timestamps[timestamps.length - 1]
    },
    files: {
      scada: 'public/data/scada/{turbineId}.json',
      baselines: 'public/data/baselines.json',
      calendar: 'public/data/calendar.json',
      turbines: 'public/data/turbines.json'
    }
  };
  
  // Write outputs
  const dataDir = join(process.cwd(), 'public', 'data');
  const scadaDir = join(dataDir, 'scada');
  mkdirSync(scadaDir, { recursive: true });
  
  for (const tid of TURBINE_IDS) {
    writeFileSync(join(scadaDir, `${tid}.json`), JSON.stringify(series[tid], null, 2));
  }
  
  writeFileSync(join(dataDir, 'baselines.json'), JSON.stringify(baselines, null, 2));
  writeFileSync(join(dataDir, 'calendar.json'), JSON.stringify(calendar, null, 2));
  writeFileSync(join(dataDir, 'turbines.json'), JSON.stringify(turbines, null, 2));
  const manifestPath = join(dataDir, 'manifest.json');
  if (existsSync(manifestPath)) {
    try {
      const existing = JSON.parse(readFileSync(manifestPath, 'utf-8'));
      for (const key of ['raw_alarms', 'events', 'confirmed_anomalies'] as const) {
        if (typeof existing?.counts?.[key] === 'number') {
          manifest.counts[key] = existing.counts[key];
        }
      }
    } catch {
      // keep raw-only counts if the existing manifest cannot be read
    }
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  
  console.log('✓ Generated 10 turbines × 4320 intervals = 43200 total data points');
  console.log('✓ Files written to public/data/');
}

main();
