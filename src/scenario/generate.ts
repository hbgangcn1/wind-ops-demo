/**
 * generate.ts — the generateScenario orchestrator (Todo 5).
 *
 * `generateScenario(config)` is a pure, synchronous, browser-safe function
 * that turns a validated {@link ScenarioConfig} into a complete
 * {@link ScenarioBundle}. No fs, no Node globals, no files written; the only
 * non-deterministic field in the returned bundle is `durationMs`.
 *
 * Two paths:
 *   - `preset:'default'` resolves to the legacy preset path
 *     (src/scenario/preset.ts + the preset artifact builders + the legacy
 *     summary mode), reproducing the shipped public/data artifacts
 *     field-by-field.
 *   - A custom config runs base weather/seed → base series → generic
 *     injections (src/scenario/inject.ts) → dynamic baselines/calendar →
 *     `convergeAll(..., 'generated')` → `linkWorkOrdersToEvents` + the
 *     generated artifact builders → Zod validators → diagnostics → bundle.
 *
 * A corrupted config throws {@link ScenarioValidationError} carrying the
 * field-level error array (the same `ScenarioFieldError[]` the codec reports
 * as `issues`).
 */

import type {
  BaselineSet,
  CalendarEntry,
  DataCard,
  EventRecord,
  Manifest,
  RawAlarm,
  TurbineMetadata,
  TurbineSeries,
  WorkOrder,
} from '../domain/types';
import { convergeAll } from '../domain/converge';
import type { SummaryMode } from '../domain/converge';
import {
  validateAlarms,
  validateBaselines,
  validateCalendar,
  validateDataCard,
  validateDemoScript,
  validateEvents,
  validateFleetSummary,
  validateScadaSeries,
  validateWorkOrders,
} from '../data/schema';
import type { Injection, ScenarioConfig, ScenarioFieldError } from './config';
import { FLEET_FIXED, validateScenarioConfig } from './config';
import { canonicalJson } from './codec';
import { generateBaseWeather, TOTAL_INTERVALS, TURBINE_IDS } from './weather';
import { generateBaseTurbine } from './base';
import { applyInjections, computeGeneratedBaselines } from './inject';
import { buildTurbineMetadata, generatePresetRaw } from './preset';
import {
  computeConvergenceFunnel,
  generateDataCard,
  generateDemoScript,
  generateFleetSummary,
  generateWorkOrders,
  linkWorkOrdersToEvents,
  PRESET_DATA_END_MS,
} from './artifacts';
import type {
  ArtifactContext,
  ConvergenceFunnel,
  DemoScriptArtifact,
  FleetSummaryArtifact,
} from './artifacts';
import { diagnoseScenario } from './diagnostics';
import type { ScenarioDiagnostic } from './diagnostics';

// ---------------------------------------------------------------------------
// Bundle contract
// ---------------------------------------------------------------------------

export type ScenarioMode = 'preset' | 'generated';

/**
 * Shaped like public/data/manifest.json. The preset branch is exact-equal to
 * the shipped manifest (no extra keys); the generated branch adds the config
 * and provenance alongside its analogous counts/seed.
 */
export interface ScenarioManifest extends Manifest {
  config?: ScenarioConfig;
  provenance?: {
    mode: ScenarioMode;
    scenarioId: string;
    generator: 'generateScenario';
  };
}

export interface ScenarioBundle {
  config: ScenarioConfig;
  /** Deterministic FNV-1a 32-bit hex of the canonical config JSON. */
  scenarioId: string;
  mode: ScenarioMode;
  scada: TurbineSeries[];
  baselines: BaselineSet[];
  calendar: CalendarEntry[];
  turbines: TurbineMetadata[];
  alarms: RawAlarm[];
  events: EventRecord[];
  workOrders: WorkOrder[];
  fleetSummary: FleetSummaryArtifact;
  dataCard: DataCard;
  demoScript: DemoScriptArtifact;
  manifest: ScenarioManifest;
  diagnostics: ScenarioDiagnostic[];
  /** The only non-deterministic bundle field. */
  durationMs: number;
}

/**
 * Structured failure carrying the field-level config error array (the same
 * entries the codec reports as `ScenarioCodecError.issues`).
 */
export class ScenarioValidationError extends Error {
  readonly errors: ScenarioFieldError[];

  constructor(errors: ScenarioFieldError[], message = 'scenario config failed validation') {
    super(message);
    this.name = 'ScenarioValidationError';
    this.errors = errors;
  }
}

// ---------------------------------------------------------------------------
// Deterministic scenario id
// ---------------------------------------------------------------------------

/** FNV-1a 32-bit over the UTF-8 bytes of the codec canonical config JSON. */
function fnv1a32Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------
// Shared pipeline tail (converge → artifacts → validated outputs)
// ---------------------------------------------------------------------------

interface CoreInput {
  mode: ScenarioMode;
  summaryMode: SummaryMode;
  config: ScenarioConfig;
  scada: TurbineSeries[];
  baselines: BaselineSet[];
  calendar: CalendarEntry[];
  injections: Injection[];
  scenarioEnd: number;
}

interface ScenarioCore {
  mode: ScenarioMode;
  scada: TurbineSeries[];
  baselines: BaselineSet[];
  calendar: CalendarEntry[];
  alarms: RawAlarm[];
  events: EventRecord[];
  workOrders: WorkOrder[];
  fleetSummary: FleetSummaryArtifact;
  dataCard: DataCard;
  demoScript: DemoScriptArtifact;
  funnel: ConvergenceFunnel;
}

function confirmedCount(events: EventRecord[]): number {
  return events.filter((event) => event.classification === 'confirmed_anomaly').length;
}

function buildCore(input: CoreInput): ScenarioCore {
  const { alarms, events } = convergeAll(input.scada, input.baselines, input.calendar, input.summaryMode);
  const funnel = computeConvergenceFunnel(events);
  const ctx: ArtifactContext = {
    mode: input.mode,
    config: input.config,
    events,
    allSeries: input.scada,
    baselines: input.baselines,
    calendar: input.calendar,
    injections: input.injections,
    funnel,
    scenarioEnd: input.scenarioEnd,
  };
  const workOrders = generateWorkOrders(ctx);
  linkWorkOrdersToEvents(events, workOrders);
  return {
    mode: input.mode,
    scada: input.scada,
    baselines: input.baselines,
    calendar: input.calendar,
    alarms,
    events,
    workOrders,
    fleetSummary: generateFleetSummary(ctx),
    dataCard: generateDataCard(ctx),
    demoScript: generateDemoScript(ctx),
    funnel,
  };
}

/** Zod self-check of every generated artifact before it enters the bundle. */
function validateOutputs(core: ScenarioCore): void {
  for (const series of core.scada) validateScadaSeries(series);
  validateBaselines(core.baselines);
  validateCalendar(core.calendar);
  validateAlarms(core.alarms);
  validateEvents(core.events);
  validateWorkOrders(core.workOrders);
  validateFleetSummary(core.fleetSummary);
  validateDataCard(core.dataCard);
  validateDemoScript(core.demoScript);
}

/** Generated baselines; fit starvation surfaces as a structured config error. */
function generatedBaselines(
  series: Record<string, TurbineSeries>,
  injections: Injection[]
): BaselineSet[] {
  try {
    return computeGeneratedBaselines(series, injections);
  } catch (error) {
    throw new ScenarioValidationError(
      [
        {
          path: 'injections',
          code: 'invalid_value',
          message: error instanceof Error ? error.message : String(error),
        },
      ],
      'generated scenario could not fit baselines'
    );
  }
}

// ---------------------------------------------------------------------------
// generateScenario
// ---------------------------------------------------------------------------

/**
 * Pure synchronous scenario generation. Throws
 * {@link ScenarioValidationError} for a corrupted config (the field-level
 * `ScenarioFieldError[]` rides on `errors`).
 */
export function generateScenario(config: ScenarioConfig): ScenarioBundle {
  const startedAt = Date.now();

  const validation = validateScenarioConfig(config);
  if (!validation.ok) throw new ScenarioValidationError(validation.errors);
  const validated = validation.config;
  const scenarioId = fnv1a32Hex(canonicalJson(validated));

  if ('preset' in validated) {
    // Legacy preset path: same pipeline as the shipped public/data build.
    const raw = generatePresetRaw();
    const core = buildCore({
      mode: 'preset',
      summaryMode: 'legacy',
      config: validated,
      scada: TURBINE_IDS.map((tid) => raw.series[tid]),
      baselines: raw.baselines,
      calendar: raw.calendar,
      injections: [],
      scenarioEnd: PRESET_DATA_END_MS,
    });
    validateOutputs(core);
    const manifest: ScenarioManifest = {
      ...raw.manifest,
      counts: {
        ...raw.manifest.counts,
        raw_alarms: core.alarms.length,
        events: core.events.length,
        confirmed_anomalies: confirmedCount(core.events),
      },
    };
    return {
      config: validated,
      scenarioId,
      mode: 'preset',
      scada: core.scada,
      baselines: core.baselines,
      calendar: core.calendar,
      turbines: raw.turbines,
      alarms: core.alarms,
      events: core.events,
      workOrders: core.workOrders,
      fleetSummary: core.fleetSummary,
      dataCard: core.dataCard,
      demoScript: core.demoScript,
      manifest,
      diagnostics: diagnoseScenario(validated, { alarms: core.alarms, events: core.events }),
      durationMs: Date.now() - startedAt,
    };
  }

  // Custom path: base weather/seed → base series → generic injections →
  // dynamic baselines/calendar → converge → artifacts → validators.
  const { timestamps, wsBase, wdBase, ambTBase } = generateBaseWeather(validated.seed);
  const seriesMap: Record<string, TurbineSeries> = {};
  for (const tid of TURBINE_IDS) {
    seriesMap[tid] = generateBaseTurbine(tid, timestamps, wsBase, wdBase, ambTBase);
  }
  const injectedCalendar = applyInjections(seriesMap, validated.injections, validated.seed);
  const baselines = generatedBaselines(seriesMap, validated.injections);
  const core = buildCore({
    mode: 'generated',
    summaryMode: 'generated',
    config: validated,
    scada: TURBINE_IDS.map((tid) => seriesMap[tid]),
    baselines,
    calendar: injectedCalendar,
    injections: validated.injections,
    scenarioEnd: Date.parse(timestamps[timestamps.length - 1]),
  });
  validateOutputs(core);
  const manifest: ScenarioManifest = {
    seed: validated.seed,
    version: '1.0.0',
    counts: {
      turbines: FLEET_FIXED.turbines,
      days: FLEET_FIXED.days,
      interval_min: FLEET_FIXED.intervalMin,
      intervals_per_turbine: TOTAL_INTERVALS,
      total_timestamps: FLEET_FIXED.turbines * TOTAL_INTERVALS,
      raw_alarms: core.alarms.length,
      events: core.events.length,
      confirmed_anomalies: confirmedCount(core.events),
    },
    turbines: [...TURBINE_IDS],
    timeRange: {
      start: timestamps[0],
      end: timestamps[timestamps.length - 1],
    },
    files: {
      scada: 'public/data/scada/{turbineId}.json',
      baselines: 'public/data/baselines.json',
      calendar: 'public/data/calendar.json',
      turbines: 'public/data/turbines.json',
    },
    config: validated,
    provenance: { mode: 'generated', scenarioId, generator: 'generateScenario' },
  };
  return {
    config: validated,
    scenarioId,
    mode: 'generated',
    scada: core.scada,
    baselines: core.baselines,
    calendar: core.calendar,
    turbines: buildTurbineMetadata(),
    alarms: core.alarms,
    events: core.events,
    workOrders: core.workOrders,
    fleetSummary: core.fleetSummary,
    dataCard: core.dataCard,
    demoScript: core.demoScript,
    manifest,
    diagnostics: diagnoseScenario(validated, { alarms: core.alarms, events: core.events }),
    durationMs: Date.now() - startedAt,
  };
}
