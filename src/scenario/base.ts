/**
 * base.ts — clean-turbine SCADA series derived from the shared weather.
 *
 * Deterministic given the weather arrays and the turbine id (no rng here).
 * Moved verbatim from scripts/generate-raw.ts.
 */
import type { TurbineSeries } from '../domain/types';
import { CUT_OUT_WS, RATED_POWER, RATED_WS, TOTAL_INTERVALS, powerCurve } from './weather';

// ---------------------------------------------------------------------------
// Generate base SCADA for one turbine
// ---------------------------------------------------------------------------
export function generateBaseTurbine(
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
