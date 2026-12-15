/**
 * diagnostics.ts — intended vs actual per injection.
 *
 * For every injection in a custom config, `diagnoseScenario` compares what
 * the archetype was designed to reach (rule + classification) against what
 * the two convergence layers actually produced inside the injection window:
 * raw alarms emitted per type, events formed, the matched event, its actual
 * classification, and a machine-readable `reason` when the intended rule was
 * not reached. The scenario-lab UI (Todo 7) renders this table verbatim, so
 * reasons form a closed, stable vocabulary:
 *
 *   ok                                intended rule matched
 *   classification_only:<rule>        classification matched, rule differs
 *   no_alarms                         zero raw alarms inside the window
 *   no_events                         alarms present, no event overlaps
 *   classification_mismatch:<class>   overlapping events, none intended
 *
 * Browser-safe (no Node globals).
 */
import type { Classification, EventRecord, RawAlarm } from '../domain/types';
import type {
  CustomScenarioConfig,
  Injection,
  InjectionArchetype,
  ScenarioWindow,
  TurbineId,
} from './config';
import type { ScenarioConfig } from './config';
import { windowEndHours, windowStartHours } from './config';

export type AlarmTypeKey = 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7' | 'A8';

const ALARM_TYPES: AlarmTypeKey[] = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'];

const HOUR_MS = 3_600_000;

/** Intended rule and classification per archetype (the injector's contract). */
const INTENDED: Record<InjectionArchetype, { rule: string; classification: Classification }> = {
  R1: { rule: 'R1', classification: 'confirmed_anomaly' },
  R2: { rule: 'R2', classification: 'confirmed_anomaly' },
  R3: { rule: 'R3', classification: 'confirmed_anomaly' },
  R4: { rule: 'R4', classification: 'confirmed_anomaly' },
  DQ1: { rule: 'DQ1', classification: 'data_quality' },
  DQ2: { rule: 'DQ2', classification: 'data_quality' },
  XC1: { rule: 'XC1', classification: 'external_constraint' },
  MN1: { rule: 'MN1', classification: 'maintenance' },
  BEN1: { rule: 'BEN1', classification: 'dismissed_benign' },
};

export interface ScenarioDiagnostic {
  injectionId: string;
  archetype: InjectionArchetype;
  turbineId: TurbineId;
  window: ScenarioWindow;
  magnitude: Injection['magnitude'];
  intendedRule: string;
  intendedClassification: Classification;
  alarmsEmitted: Record<AlarmTypeKey, number>;
  eventsFormed: string[];
  matchedEventId: string | null;
  actualClassification: Classification | null;
  reason: string;
}

/** Structural subset of the scenario bundle (Todo 5) that diagnostics needs. */
export interface DiagnosticBundle {
  alarms: RawAlarm[];
  events: EventRecord[];
}

interface WindowTimes {
  startMs: number;
  endMs: number;
}

function windowTimes(config: CustomScenarioConfig, window: ScenarioWindow): WindowTimes {
  const horizonStart = Date.parse(config.fleet.startDate);
  return {
    startMs: horizonStart + windowStartHours(window) * HOUR_MS,
    // Exclusive end: the last window interval starts 10 minutes earlier.
    endMs: horizonStart + windowEndHours(window) * HOUR_MS,
  };
}

function alarmInWindow(alarm: RawAlarm, turbineId: string, times: WindowTimes): boolean {
  if (alarm.turbineId !== turbineId) return false;
  const ts = Date.parse(alarm.timestamp);
  return ts >= times.startMs && ts < times.endMs;
}

function eventOverlapsWindow(event: EventRecord, turbineId: string, times: WindowTimes): boolean {
  if (event.turbineId !== turbineId) return false;
  return (
    Date.parse(event.startTime) < times.endMs && Date.parse(event.endTime) >= times.startMs
  );
}

function diagnoseInjection(
  config: CustomScenarioConfig,
  injection: Injection,
  bundle: DiagnosticBundle,
): ScenarioDiagnostic {
  const intended = INTENDED[injection.archetype];
  const times = windowTimes(config, injection.window);

  const alarmsEmitted: Record<AlarmTypeKey, number> = {
    A1: 0, A2: 0, A3: 0, A4: 0, A5: 0, A6: 0, A7: 0, A8: 0,
  };
  for (const alarm of bundle.alarms) {
    if (!alarmInWindow(alarm, injection.turbineId, times)) continue;
    alarmsEmitted[alarm.alarmType as AlarmTypeKey] += 1;
  }
  const alarmTotal = ALARM_TYPES.reduce((sum, type) => sum + alarmsEmitted[type], 0);

  const overlapping = bundle.events.filter((event) =>
    eventOverlapsWindow(event, injection.turbineId, times),
  );
  const eventsFormed = overlapping.map((event) => event.eventId);

  // Prefer a rule match, fall back to a classification match.
  const byRule = overlapping.find((event) => event.rule_id === intended.rule);
  const byClassification = overlapping.find(
    (event) => event.classification === intended.classification,
  );
  const matched = byRule ?? byClassification ?? null;

  let reason: string;
  if (byRule !== undefined) {
    reason = 'ok';
  } else if (byClassification !== undefined) {
    reason = `classification_only:${byClassification.rule_id}`;
  } else if (alarmTotal === 0) {
    reason = 'no_alarms';
  } else if (overlapping.length === 0) {
    reason = 'no_events';
  } else {
    reason = `classification_mismatch:${overlapping[0].classification}`;
  }

  return {
    injectionId: injection.id,
    archetype: injection.archetype,
    turbineId: injection.turbineId,
    window: injection.window,
    magnitude: injection.magnitude,
    intendedRule: intended.rule,
    intendedClassification: intended.classification,
    alarmsEmitted,
    eventsFormed,
    matchedEventId: matched === null ? null : matched.eventId,
    actualClassification: matched === null
      ? (overlapping.length > 0 ? overlapping[0].classification : null)
      : matched.classification,
    reason,
  };
}

/**
 * One diagnostic per config injection, in config order. The preset config
 * has no generic injections, so it yields an empty list.
 */
export function diagnoseScenario(
  config: ScenarioConfig,
  bundle: DiagnosticBundle,
): ScenarioDiagnostic[] {
  if ('preset' in config) return [];
  return config.injections.map((injection) => diagnoseInjection(config, injection, bundle));
}
