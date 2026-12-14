/**
 * schema.ts — Zod v4 schemas for all derived artifacts.
 * Validates alarms.json, events.json, fleet-summary.json, work-orders.json,
 * data-card.json, demo-script.json before writing.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Raw Alarm
// ---------------------------------------------------------------------------
export const RawAlarmSchema = z.object({
  alarmId: z.string(),
  turbineId: z.string(),
  timestamp: z.string(),
  alarmType: z.enum(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']),
  severity: z.enum(['high', 'medium', 'low']),
  metric: z.string(),
  value: z.number(),
  threshold: z.number(),
  status: z.enum(['active', 'cleared']),
});
export type RawAlarmZ = z.infer<typeof RawAlarmSchema>;

// ---------------------------------------------------------------------------
// Event Record
// ---------------------------------------------------------------------------
export const ClassificationSchema = z.enum([
  'confirmed_anomaly',
  'data_quality',
  'external_constraint',
  'maintenance',
  'dismissed_benign',
]);

export const EventRecordSchema = z.object({
  eventId: z.string(),
  classification: ClassificationSchema,
  turbineId: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  raw_alarm_ids: z.array(z.string()).min(1),
  evidence: z.array(z.string()).min(1),
  work_order_id: z.string().nullable(),
  rule_id: z.string(),
  rule_summary: z.string(),
  description: z.string(),
});
export type EventRecordZ = z.infer<typeof EventRecordSchema>;

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------
export const EvidenceSchema = z.object({
  evidenceId: z.string(),
  metric: z.string(),
  baseline: z.number(),
  observed: z.number(),
  deviation: z.number(),
  method: z.string(),
  timestamps: z.array(z.string()),
});

// ---------------------------------------------------------------------------
// Work Order
// ---------------------------------------------------------------------------
export const WorkOrderSchema = z.object({
  workOrderId: z.string(),
  status: z.enum(['draft', 'accepted', 'rejected', 'completed']),
  priority: z.enum(['P1', 'P2', 'P3']),
  turbineId: z.string(),
  component: z.string(),
  symptom: z.string(),
  evidenceSummary: z.string(),
  inspectionSteps: z.array(
    z.object({
      step: z.number(),
      action: z.string(),
      expectedResult: z.string(),
    })
  ),
  tools: z.array(z.string()),
  spareParts: z.array(z.string()),
  estimatedDowntime: z.string(),
  safetyNotes: z.array(z.string()),
  owner: z.string(),
  dueTime: z.string(),
  aiDraftLabel: z.string(),
});
export type WorkOrderZ = z.infer<typeof WorkOrderSchema>;

// ---------------------------------------------------------------------------
// Fleet Summary
// ---------------------------------------------------------------------------
export const TurbineHealthSchema = z.object({
  turbineId: z.string(),
  healthScore: z.number(),
  eventCount: z.number(),
  confirmedAnomalies: z.number(),
  currentPower: z.number(),
  status: z.string(),
});

export const FleetSummarySchema = z.object({
  availability: z.number(),
  confirmedAnomalies: z.number(),
  estimatedLostEnergyMWh: z.number(),
  workOrderCount: z.number(),
  priorityQueue: z.array(
    z.object({
      turbineId: z.string(),
      reason: z.string(),
      lostEnergyMWh: z.number(),
    })
  ),
  convergenceFunnel: z.object({
    rawAlarms: z.number(),
    events: z.number(),
    nonBenign: z.number(),
    confirmed: z.number(),
  }),
  farmGrid: z.array(TurbineHealthSchema),
  dataQualityBanner: z.array(
    z.object({
      turbineId: z.string(),
      issue: z.string(),
    })
  ),
  notTodayList: z.array(
    z.object({
      turbineId: z.string(),
      reason: z.string(),
    })
  ),
});

// ---------------------------------------------------------------------------
// Data Card
// ---------------------------------------------------------------------------
export const DataCardSchema = z.object({
  seed: z.number(),
  coverage: z.object({
    turbines: z.number(),
    days: z.number(),
    intervalMin: z.number(),
    intervalsPerTurbine: z.number(),
    totalTimestamps: z.number(),
  }),
  windRegime: z.string(),
  injections: z.array(
    z.object({
      turbineId: z.string(),
      faultType: z.string(),
      startTime: z.string(),
      endTime: z.string(),
      description: z.string(),
    })
  ),
  baselineMethod: z.string(),
  alarmPolicy: z.string(),
  funnel: z.object({
    rawAlarms: z.number(),
    events: z.number(),
    nonBenign: z.number(),
    confirmed: z.number(),
  }),
  healthFormula: z.string(),
  limitations: z.array(z.string()),
  noAccuracyClaims: z.boolean(),
  llmRole: z.string(),
});

// ---------------------------------------------------------------------------
// Demo Script
// ---------------------------------------------------------------------------
export const DemoScriptSchema = z.object({
  steps: z.array(
    z.object({
      step: z.number(),
      route: z.string(),
      title: z.string(),
      description: z.string(),
    })
  ),
});

// ---------------------------------------------------------------------------
// Manifest (extended with derived counts)
// ---------------------------------------------------------------------------
export const ManifestSchema = z.object({
  seed: z.number(),
  version: z.string(),
  counts: z.object({
    turbines: z.number(),
    days: z.number(),
    interval_min: z.number(),
    intervals_per_turbine: z.number(),
    total_timestamps: z.number(),
    raw_alarms: z.number().optional(),
    events: z.number().optional(),
    confirmed_anomalies: z.number().optional(),
  }),
  turbines: z.array(z.string()),
  timeRange: z.object({
    start: z.string(),
    end: z.string(),
  }),
  files: z.record(z.string(), z.string()),
});

// ---------------------------------------------------------------------------
// Diagnosis SCADA, baselines, and calendar
// ---------------------------------------------------------------------------
const nullableNumberArray = z.array(z.number().nullable());

export const TurbineSeriesSchema = z.object({
  turbineId: z.string(),
  t: z.array(z.string()),
  ws: nullableNumberArray,
  wd: nullableNumberArray,
  p: nullableNumberArray,
  pitch1: nullableNumberArray,
  pitch2: nullableNumberArray,
  pitch3: nullableNumberArray,
  pmc1: nullableNumberArray,
  pmc2: nullableNumberArray,
  pmc3: nullableNumberArray,
  nacelle_pos: nullableNumberArray,
  gb_oil_t: nullableNumberArray,
  gen_t: nullableNumberArray,
  vib: nullableNumberArray,
  amb_t: nullableNumberArray,
  st: z.array(z.string()),
});
export type TurbineSeriesZ = z.infer<typeof TurbineSeriesSchema>;

export const BaselineSetSchema = z.object({
  turbineId: z.string(),
  fitWindow: z.object({
    startTime: z.string(),
    endTime: z.string(),
  }),
  baselines: z.record(
    z.string(),
    z.object({ mean: z.number(), std: z.number() }),
  ),
});
export type BaselineSetZ = z.infer<typeof BaselineSetSchema>;

export const CalendarEntrySchema = z.object({
  id: z.string(),
  turbineId: z.string(),
  type: z.enum(['maintenance', 'curtailment', 'data_quality', 'fault', 'other']),
  startTime: z.string(),
  endTime: z.string(),
  description: z.string(),
});
export type CalendarEntryZ = z.infer<typeof CalendarEntrySchema>;

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------
export function validateAlarms(data: unknown): RawAlarmZ[] {
  return z.array(RawAlarmSchema).parse(data);
}

export function validateEvents(data: unknown): EventRecordZ[] {
  return z.array(EventRecordSchema).parse(data);
}

export function validateWorkOrders(data: unknown): WorkOrderZ[] {
  return z.array(WorkOrderSchema).parse(data);
}

export function validateFleetSummary(data: unknown): z.infer<typeof FleetSummarySchema> {
  return FleetSummarySchema.parse(data);
}

export function validateDataCard(data: unknown): z.infer<typeof DataCardSchema> {
  return DataCardSchema.parse(data);
}

export function validateDemoScript(data: unknown): z.infer<typeof DemoScriptSchema> {
  return DemoScriptSchema.parse(data);
}

export function validateScadaSeries(data: unknown): TurbineSeriesZ {
  return TurbineSeriesSchema.parse(data);
}

export function validateBaselines(data: unknown): BaselineSetZ[] {
  return z.array(BaselineSetSchema).parse(data);
}

export function validateCalendar(data: unknown): CalendarEntryZ[] {
  return z.array(CalendarEntrySchema).parse(data);
}
