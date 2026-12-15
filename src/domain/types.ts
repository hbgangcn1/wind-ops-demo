/**
 * Domain types for wind-ops-demo
 * These types define the entities used throughout the application
 */

export interface Turbine {
  turbineId: string;
  model: string;
  hubHeight: number; // meters
  ratedPower: number; // kW
  cutInWindSpeed: number; // m/s
  ratedWindSpeed: number; // m/s
  cutOutWindSpeed: number; // m/s
  commissionDate: string; // ISO date
}

/** Fleet metadata as shipped in public/data/turbines.json (id-keyed). */
export interface TurbineMetadata {
  id: string;
  model: string;
  hubHeight: number; // meters
  ratedPower: number; // kW
  cutInWindSpeed: number; // m/s
  ratedWindSpeed: number; // m/s
  cutOutWindSpeed: number; // m/s
}

export interface ScadaPoint {
  t: string; // ISO timestamp
  ws: number; // wind speed, m/s
  wd: number; // wind direction, degrees
  p: number; // active power, kW
  pitch1: number; // blade 1 pitch angle, degrees
  pitch2: number; // blade 2 pitch angle, degrees
  pitch3: number; // blade 3 pitch angle, degrees
  pmc1: number; // blade 1 pitch motor current, A
  pmc2: number; // blade 2 pitch motor current, A
  pmc3: number; // blade 3 pitch motor current, A
  nacelle_pos: number; // nacelle position, degrees
  gb_oil_t: number; // gearbox oil temperature, °C
  gen_t: number; // generator winding temperature, °C
  vib: number; // vibration, mm/s
  amb_t: number; // ambient temperature, °C
  st: string; // status: run|stop|curtail|maintenance|nodata|fault
}

export interface TurbineSeries {
  turbineId: string;
  t: string[];
  ws: number[];
  wd: number[];
  p: number[];
  pitch1: number[];
  pitch2: number[];
  pitch3: number[];
  pmc1: number[];
  pmc2: number[];
  pmc3: number[];
  nacelle_pos: number[];
  gb_oil_t: number[];
  gen_t: number[];
  vib: number[];
  amb_t: number[];
  st: string[];
}

export interface RawAlarm {
  alarmId: string;
  turbineId: string;
  timestamp: string; // ISO timestamp
  alarmType: string; // A1-A8, DQ1-DQ2, XC1, MN1, BEN1
  severity: 'high' | 'medium' | 'low';
  metric: string;
  value: number;
  threshold: number;
  status: 'active' | 'cleared';
}

export type Classification =
  | 'confirmed_anomaly'
  | 'data_quality'
  | 'external_constraint'
  | 'maintenance'
  | 'dismissed_benign';

export interface EventRecord {
  eventId: string;
  classification: Classification;
  turbineId: string;
  startTime: string; // ISO timestamp
  endTime: string; // ISO timestamp
  raw_alarm_ids: string[];
  evidence: string[]; // Array of alarm IDs that serve as evidence
  work_order_id: string | null;
  rule_id: string;
  rule_summary: string;
  description: string;
}

export interface Evidence {
  evidenceId: string;
  metric: string;
  baseline: number;
  observed: number;
  deviation: number;
  method: string;
  timestamps: string[];
}

export interface Alternative {
  candidate: string;
  supporting: string[];
  contradicting: string[];
  strength: '高' | '中' | '低';
}

export interface WorkOrder {
  workOrderId: string;
  status: 'draft' | 'accepted' | 'rejected' | 'completed';
  priority: 'P1' | 'P2' | 'P3';
  turbineId: string;
  component: string;
  symptom: string;
  evidenceSummary: string;
  inspectionSteps: {
    step: number;
    action: string;
    expectedResult: string;
  }[];
  tools: string[];
  spareParts: string[];
  estimatedDowntime: string;
  safetyNotes: string[];
  owner: string;
  dueTime: string; // ISO timestamp
  aiDraftLabel: string; // "AI 草稿，需人工确认"
}

export interface DataCard {
  seed: number;
  coverage: {
    turbines: number;
    days: number;
    intervalMin: number;
    intervalsPerTurbine: number;
    totalTimestamps: number;
  };
  windRegime: string;
  injections: {
    turbineId: string;
    faultType: string;
    startTime: string;
    endTime: string;
    description: string;
  }[];
  baselineMethod: string;
  alarmPolicy: string;
  funnel: {
    rawAlarms: number;
    events: number;
    nonBenign: number;
    confirmed: number;
  };
  healthFormula: string;
  limitations: string[];
  noAccuracyClaims: boolean;
  llmRole: string;
}

export interface BaselineSet {
  turbineId: string;
  fitWindow: {
    startTime: string;
    endTime: string;
  };
  baselines: Record<string, { mean: number; std: number }>;
}

export interface CalendarEntry {
  id: string;
  turbineId: string;
  type: 'maintenance' | 'curtailment' | 'data_quality' | 'fault' | 'other';
  startTime: string; // ISO timestamp
  endTime: string; // ISO timestamp
  description: string;
}

export interface Manifest {
  seed: number;
  version: string;
  counts: {
    turbines: number;
    days: number;
    interval_min: number;
    intervals_per_turbine: number;
    total_timestamps: number;
    raw_alarms?: number;
    events?: number;
    confirmed_anomalies?: number;
  };
  turbines: string[];
  timeRange: {
    start: string;
    end: string;
  };
  files: Record<string, string>;
}
