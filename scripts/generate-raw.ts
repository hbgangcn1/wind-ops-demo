/**
 * scripts/generate-raw.ts
 *
 * Thin fs shell over the pure preset generator (src/scenario/preset.ts).
 * Writes exactly the same files as before the extraction: same content, same
 * JSON.stringify(x, null, 2) formatting, same manifest preservation. The
 * deterministic generator itself is browser-safe and lives in src/scenario/.
 */

import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { generatePresetRaw } from '../src/scenario/preset';
import { TURBINE_IDS } from '../src/scenario/weather';

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main() {
  console.log('Generating synthetic SCADA data...');

  const { series, baselines, calendar, turbines, manifest } = generatePresetRaw();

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

  // Preserve derived-artifact counts (written by scripts/build-derived.ts)
  // when the manifest already exists.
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
