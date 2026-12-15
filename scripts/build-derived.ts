/**
 * build-derived.ts — thin fs shell over the pure artifact builders.
 *
 * Pipeline:
 * 1. Load SCADA data for all turbines
 * 2. Run convergence (alarms → events)
 * 3. Generate fleet-summary, work-orders, data-card, demo-script via
 *    src/scenario/artifacts.ts (preset mode: byte-identical to the shipped
 *    public/data artifacts)
 * 4. Validate all artifacts with Zod
 * 5. Write to public/data/
 * 6. Update manifest.json with derived counts
 *
 * All generation logic is pure and browser-safe in src/scenario/; this shell
 * only performs file IO and keeps the path/CLI contract
 * (`bun run data:build`, run from the repo root).
 */

import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { TurbineSeries, BaselineSet, CalendarEntry } from '../src/domain/types';
import { convergeAll } from '../src/domain/converge';
import {
  validateAlarms,
  validateEvents,
  validateWorkOrders,
  validateFleetSummary,
  validateDataCard,
  validateDemoScript,
} from '../src/data/schema';
import {
  computeConvergenceFunnel,
  generateDataCard,
  generateDemoScript,
  generateFleetSummary,
  generateWorkOrders,
  linkWorkOrdersToEvents,
  PRESET_DATA_END_MS,
  type ArtifactContext,
} from '../src/scenario/artifacts';
import { DEFAULT_PRESET } from '../src/scenario/preset';

// ---------------------------------------------------------------------------
// Load data
// ---------------------------------------------------------------------------

const DATA_DIR = join(process.cwd(), 'public', 'data');

function loadTurbineSeries(turbineId: string): TurbineSeries {
  const path = join(DATA_DIR, 'scada', `${turbineId}.json`);
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function loadBaselines(): BaselineSet[] {
  const path = join(DATA_DIR, 'baselines.json');
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function loadCalendar(): CalendarEntry[] {
  const path = join(DATA_DIR, 'calendar.json');
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function loadManifest(): any {
  const path = join(DATA_DIR, 'manifest.json');
  return JSON.parse(readFileSync(path, 'utf-8'));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  console.log('Building derived artifacts...');

  // Load data
  const turbineIds = Array.from({ length: 10 }, (_, i) => `WT-${String(i + 1).padStart(2, '0')}`);
  const allSeries = turbineIds.map(loadTurbineSeries);
  const baselines = loadBaselines();
  const calendar = loadCalendar();

  // Run convergence
  const { alarms, events } = convergeAll(allSeries, baselines, calendar);

  console.log(`✓ Generated ${alarms.length} raw alarms`);
  console.log(`✓ Converged to ${events.length} events`);

  const ctx: ArtifactContext = {
    mode: 'preset',
    config: DEFAULT_PRESET,
    events,
    allSeries,
    baselines,
    calendar,
    injections: [],
    funnel: computeConvergenceFunnel(events),
    scenarioEnd: PRESET_DATA_END_MS,
  };

  // Generate work orders and link them to their events
  const workOrders = generateWorkOrders(ctx);
  console.log(`✓ Generated ${workOrders.length} work orders`);
  linkWorkOrdersToEvents(events, workOrders);

  // Generate fleet summary, data card and demo script
  const fleetSummary = generateFleetSummary(ctx);
  const dataCard = generateDataCard(ctx);
  const demoScript = generateDemoScript(ctx);

  // Validate all artifacts
  console.log('Validating artifacts...');
  validateAlarms(alarms);
  validateEvents(events);
  validateWorkOrders(workOrders);
  validateFleetSummary(fleetSummary);
  validateDataCard(dataCard);
  validateDemoScript(demoScript);
  console.log('✓ All artifacts validated');

  // Write artifacts
  writeFileSync(join(DATA_DIR, 'alarms.json'), JSON.stringify(alarms, null, 2));
  writeFileSync(join(DATA_DIR, 'events.json'), JSON.stringify(events, null, 2));
  writeFileSync(join(DATA_DIR, 'work-orders.json'), JSON.stringify(workOrders, null, 2));
  writeFileSync(join(DATA_DIR, 'fleet-summary.json'), JSON.stringify(fleetSummary, null, 2));
  writeFileSync(join(DATA_DIR, 'data-card.json'), JSON.stringify(dataCard, null, 2));
  writeFileSync(join(DATA_DIR, 'demo-script.json'), JSON.stringify(demoScript, null, 2));

  // Update manifest
  const manifest = loadManifest();
  manifest.counts.raw_alarms = alarms.length;
  manifest.counts.events = events.length;
  manifest.counts.confirmed_anomalies = events.filter((e) => e.classification === 'confirmed_anomaly').length;
  writeFileSync(join(DATA_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log('✓ All artifacts written to public/data/');
  console.log(`✓ Manifest updated: ${alarms.length} alarms, ${events.length} events, ${manifest.counts.confirmed_anomalies} confirmed`);
}

main();
