/**
 * scenario-repository.ts — in-memory loader adapter for a generated bundle
 * (Todo 6).
 *
 * `createScenarioRepository(bundle)` returns the SAME loader contract as the
 * preset fetchers in src/data/repository.ts: same names, same signatures
 * (optional AbortSignal), same return shapes (FleetOverviewData,
 * TurbineDiagnosisData, …). The only difference is the source: a
 * ScenarioBundle already generated in memory — no fetch, no network, no
 * DOM. Aborted signals reject with an AbortError DOMException, mirroring the
 * fetch-backed loaders.
 */
import { validateAlarms } from './schema';
import type { RawAlarmZ } from './schema';
import type { EventRecord, WorkOrder } from '../domain/types';
import type { ScenarioBundle } from '../scenario/generate';
import type {
  DataCardData,
  DemoScript,
  FleetOverviewData,
  FleetSummary,
  TurbineDiagnosisData,
} from './repository';

/** The loader contract shared by the preset repository and generated bundles. */
export interface ScenarioLoaders {
  loadFleetSummary(signal?: AbortSignal): Promise<FleetSummary>;
  loadEvents(signal?: AbortSignal): Promise<EventRecord[]>;
  loadWorkOrders(signal?: AbortSignal): Promise<WorkOrder[]>;
  loadDataCard(signal?: AbortSignal): Promise<DataCardData>;
  loadDemoScript(signal?: AbortSignal): Promise<DemoScript>;
  loadAlarms(signal?: AbortSignal): Promise<RawAlarmZ[]>;
  loadFleetOverview(signal?: AbortSignal): Promise<FleetOverviewData>;
  loadTurbineDiagnosis(turbineId: string, signal?: AbortSignal): Promise<TurbineDiagnosisData>;
}

// ---------------------------------------------------------------------------
// Abort handling
// ---------------------------------------------------------------------------

function rejectIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new DOMException('场景数据加载已被取消。', 'AbortError');
  }
}

/**
 * Serves an in-memory read through the same async surface as the fetch
 * loaders: entry abort check, one microtask (so a synchronous abort after
 * the call is still respected), then the value.
 */
async function serve<T>(read: () => T, signal?: AbortSignal): Promise<T> {
  rejectIfAborted(signal);
  await Promise.resolve();
  rejectIfAborted(signal);
  return read();
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Binds the loader contract to a generated bundle. Every turbine-facing
 * loader filters by `turbineId` exactly like the preset loaders; the
 * remaining data (events, alarms, work orders, calendar) is served whole,
 * also like the preset loaders.
 */
export function createScenarioRepository(bundle: ScenarioBundle): ScenarioLoaders {
  // Narrow the domain alarm type to the shipped schema shape (alarmType as
  // the A1..A8 union) through the same validator the preset loader uses.
  const alarms: RawAlarmZ[] = validateAlarms(bundle.alarms);

  return {
    loadFleetSummary: (signal?: AbortSignal) => serve(() => bundle.fleetSummary, signal),

    loadEvents: (signal?: AbortSignal) => serve(() => bundle.events, signal),

    loadWorkOrders: (signal?: AbortSignal) => serve(() => bundle.workOrders, signal),

    loadDataCard: (signal?: AbortSignal) => serve(() => bundle.dataCard, signal),

    loadDemoScript: (signal?: AbortSignal) => serve(() => bundle.demoScript, signal),

    loadAlarms: (signal?: AbortSignal) => serve(() => alarms, signal),

    loadFleetOverview: (signal?: AbortSignal) =>
      serve(
        () => ({
          summary: bundle.fleetSummary,
          events: bundle.events,
          workOrders: bundle.workOrders,
        }),
        signal,
      ),

    loadTurbineDiagnosis: (turbineId: string, signal?: AbortSignal) =>
      serve(
        () => {
          const scada = bundle.scada.find((series) => series.turbineId === turbineId);
          if (!scada) {
            throw new Error(`无法加载 scada/${turbineId}.json（当前场景缺少该机组数据）。`);
          }
          const baseline = bundle.baselines.find((candidate) => candidate.turbineId === turbineId);
          if (!baseline) {
            throw new Error(`${turbineId} 缺少基线数据，无法形成对照。`);
          }
          return {
            events: bundle.events,
            alarms,
            scada,
            baseline,
            workOrders: bundle.workOrders,
            calendar: bundle.calendar,
          };
        },
        signal,
      ),
  };
}
