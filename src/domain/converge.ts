/**
 * converge.ts — Merge raw alarms into events, classify, generate derived artifacts.
 *
 * Pipeline:
 * 1. Emit raw alarms (A1–A8) → 218 alarms
 * 2. Group by (turbineId, alarmType), merge with gap ≤ 48h → alarm runs
 * 3. Classify alarm runs into events (MN1, XC1, DQ2, DQ1, R1–R4, BEN1)
 * 4. Generate events.json, fleet-summary.json, work-orders.json, etc.
 */

import type {
  TurbineSeries,
  BaselineSet,
  CalendarEntry,
  RawAlarm,
  EventRecord,
  Classification,
} from './types';
import {
  emitRawAlarms,
  findCommGaps,
  detectFrozenVane,
  evaluateR1,
  evaluateR2,
  evaluateR3,
  evaluateR4,
  GAP_48H_INTERVALS,
  type RawEmission,
} from './rules';

// ---------------------------------------------------------------------------
// Alarm run (intermediate)
// ---------------------------------------------------------------------------

export interface AlarmRun {
  turbineId: string;
  alarmType: string;
  startInterval: number;
  endInterval: number;
  alarmIndices: number[];
}

/**
 * Group raw emissions by (turbineId, alarmType), sort by interval, merge with gap ≤ 48h.
 */
export function mergeAlarmRuns(emissions: RawEmission[]): AlarmRun[] {
  const groups = new Map<string, RawEmission[]>();
  for (const e of emissions) {
    const key = `${e.turbineId}|${e.alarmType}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }

  const runs: AlarmRun[] = [];
  for (const [key, ems] of groups) {
    const [turbineId, alarmType] = key.split('|');
    ems.sort((a, b) => a.intervalIndex - b.intervalIndex);

    let currentRun: RawEmission[] = [ems[0]];
    for (let i = 1; i < ems.length; i++) {
      const gap = ems[i].intervalIndex - ems[i - 1].intervalIndex;
      if (gap <= GAP_48H_INTERVALS) {
        currentRun.push(ems[i]);
      } else {
        runs.push({
          turbineId,
          alarmType,
          startInterval: currentRun[0].intervalIndex,
          endInterval: currentRun[currentRun.length - 1].intervalIndex,
          alarmIndices: currentRun.map((e) => e.intervalIndex),
        });
        currentRun = [ems[i]];
      }
    }
    runs.push({
      turbineId,
      alarmType,
      startInterval: currentRun[0].intervalIndex,
      endInterval: currentRun[currentRun.length - 1].intervalIndex,
      alarmIndices: currentRun.map((e) => e.intervalIndex),
    });
  }

  return runs;
}

// ---------------------------------------------------------------------------
// Event classification
// ---------------------------------------------------------------------------

interface ClassifiedEvent {
  turbineId: string;
  classification: Classification;
  alarmRuns: AlarmRun[];
  ruleId?: string;
  startTime: string;
  endTime: string;
}

/**
 * Pipeline behavior mode. `'legacy'` (the default) reproduces the shipped
 * preset `events.json` byte-for-byte: old ≥6-interval R1 summary copy and no
 * run ownership (kept only for preset compatibility). `'generated'` is the
 * corrected generated-scenario contract: the corrected R1 predicate (≥12
 * consecutive intervals against the per-turbine baseline mean) and strictly
 * partitioned alarm-run ownership — every alarm run (and therefore every raw
 * alarm) is referenced by exactly one event. Every other rule keeps the same
 * copy in both modes.
 */
export type SummaryMode = 'legacy' | 'generated';

/**
 * Converge all alarm runs into classified events.
 *
 * `summaryMode: 'generated'` partitions run ownership: rules claim runs in
 * classification order (MN1, XC1, DQ2, DQ1, R1, R2, R3, R4, BEN1) and a run
 * already claimed by an earlier event can never be attached to a later one;
 * each rule only claims runs overlapping its detected evidence intervals, and
 * BEN1 takes only what remains. `'legacy'` keeps the shipped preset behavior
 * byte-identical (including its historical double-claims).
 */
export function classifyEvents(
  runs: AlarmRun[],
  allSeries: TurbineSeries[],
  baselines: BaselineSet[],
  calendar: CalendarEntry[],
  summaryMode: SummaryMode = 'legacy'
): ClassifiedEvent[] {
  const events: ClassifiedEvent[] = [];
  const partitioned = summaryMode === 'generated';
  // Run ownership: in generated mode each run belongs to exactly one event
  // (the earliest rule that matches it); in legacy mode the set only feeds
  // the BEN1 remainder and matches the old `classifiedRuns` semantics.
  const claimedRuns = new Set<AlarmRun>();
  const claim = (candidates: AlarmRun[]): AlarmRun[] => {
    const picked = partitioned
      ? candidates.filter((run) => !claimedRuns.has(run))
      : candidates;
    for (const run of picked) claimedRuns.add(run);
    return picked;
  };
  const seriesByTurbine = new Map(allSeries.map((s) => [s.turbineId, s]));
  const baselinesByTurbine = new Map(baselines.map((b) => [b.turbineId, b]));

  // Group runs by turbine
  const runsByTurbine = new Map<string, AlarmRun[]>();
  for (const run of runs) {
    if (!runsByTurbine.has(run.turbineId)) runsByTurbine.set(run.turbineId, []);
    runsByTurbine.get(run.turbineId)!.push(run);
  }

  for (const [turbineId, turbineRuns] of runsByTurbine) {
    const series = seriesByTurbine.get(turbineId)!;
    const baseline = baselinesByTurbine.get(turbineId);

    // Check calendar events
    const maintWindows = calendar.filter(
      (c) => c.turbineId === turbineId && c.type === 'maintenance'
    );
    const curtailWindows = calendar.filter(
      (c) => c.turbineId === turbineId && c.type === 'curtailment'
    );

    // MN1: if calendar maintenance exists, all A8 runs → MN1
    if (maintWindows.length > 0) {
      const a8Runs = claim(turbineRuns.filter((r) => r.alarmType === 'A8'));
      if (a8Runs.length > 0) {
        const allIndices = a8Runs.flatMap((r) => r.alarmIndices);
        events.push({
          turbineId,
          classification: 'maintenance',
          alarmRuns: a8Runs,
          ruleId: 'MN1',
          startTime: series.t[Math.min(...allIndices)],
          endTime: series.t[Math.max(...allIndices)],
        });
      }
    }

    // XC1: curtailment → A5 runs during curtailment → XC1
    for (const cw of curtailWindows) {
      const cwStart = series.t.findIndex((t) => t >= cw.startTime);
      const cwEnd = series.t.findIndex((t) => t > cw.endTime) - 1;
      const a5Runs = claim(
        turbineRuns.filter(
          (r) =>
            r.alarmType === 'A5' &&
            r.startInterval <= cwEnd &&
            r.endInterval >= cwStart
        )
      );
      if (a5Runs.length > 0) {
        const allIndices = a5Runs.flatMap((r) => r.alarmIndices);
        events.push({
          turbineId,
          classification: 'external_constraint',
          alarmRuns: a5Runs,
          ruleId: 'XC1',
          startTime: series.t[Math.min(...allIndices)],
          endTime: series.t[Math.max(...allIndices)],
        });
      }
    }

    // DQ2: comm gaps ≥ 6 consecutive nodata → A6 runs → DQ2
    const commGaps = findCommGaps(series, 6);
    if (commGaps.length > 0) {
      const a6Runs = turbineRuns.filter((r) => r.alarmType === 'A6');
      const dq2Runs = claim(
        a6Runs.filter(
          (r) =>
            commGaps.some(
              (g) => r.startInterval <= g.end && r.endInterval >= g.start
            )
        )
      );
      if (dq2Runs.length > 0) {
        const allIndices = dq2Runs.flatMap((r) => r.alarmIndices);
        events.push({
          turbineId,
          classification: 'data_quality',
          alarmRuns: dq2Runs,
          ruleId: 'DQ2',
          startTime: series.t[Math.min(...allIndices)],
          endTime: series.t[Math.max(...allIndices)],
        });
      }
    }

    // DQ1: frozen vane → A4 runs overlapping with frozen period → DQ1
    const frozenVane = detectFrozenVane(series);
    if (frozenVane.length > 0) {
      const a4Runs = turbineRuns.filter((r) => r.alarmType === 'A4');
      const dq1Runs = claim(
        a4Runs.filter(
          (r) =>
            frozenVane.some(
              (fv) => r.startInterval <= fv.end && r.endInterval >= fv.start
            )
        )
      );
      if (dq1Runs.length > 0) {
        const allIndices = dq1Runs.flatMap((r) => r.alarmIndices);
        events.push({
          turbineId,
          classification: 'data_quality',
          alarmRuns: dq1Runs,
          ruleId: 'DQ1',
          startTime: series.t[Math.min(...allIndices)],
          endTime: series.t[Math.max(...allIndices)],
        });
      }
    }

    // R1: gearbox overheating
    if (baseline) {
      const r1Result = evaluateR1(series, baseline, allSeries);
      if (r1Result.triggered) {
        const r1Runs = claim(
          turbineRuns.filter(
            (r) =>
              (r.alarmType === 'A1' || r.alarmType === 'A7') &&
              r1Result.intervals.some(
                (i) => i >= r.startInterval && i <= r.endInterval
              )
          )
        );
        if (r1Runs.length > 0) {
          const allIndices = r1Runs.flatMap((r) => r.alarmIndices);
          events.push({
            turbineId,
            classification: 'confirmed_anomaly',
            alarmRuns: r1Runs,
            ruleId: 'R1',
            startTime: series.t[Math.min(...allIndices)],
            endTime: series.t[Math.max(...allIndices)],
          });
        }
      }
    }

    // R2: pitch asymmetry
    if (baseline) {
      const r2Result = evaluateR2(series, baseline);
      if (r2Result.triggered) {
        const r2Runs = claim(
          turbineRuns.filter(
            (r) =>
              r.alarmType === 'A3' &&
              r2Result.intervals.some(
                (i) => i >= r.startInterval && i <= r.endInterval
              )
          )
        );
        if (r2Runs.length > 0) {
          const allIndices = r2Runs.flatMap((r) => r.alarmIndices);
          events.push({
            turbineId,
            classification: 'confirmed_anomaly',
            alarmRuns: r2Runs,
            ruleId: 'R2',
            startTime: series.t[Math.min(...allIndices)],
            endTime: series.t[Math.max(...allIndices)],
          });
        }
      }
    }

    // R3: yaw bias
    if (baseline) {
      const r3Result = evaluateR3(series, baseline);
      if (r3Result.triggered) {
        // Merge the qualifying A4 runs into one R3 event. Generated mode only
        // claims A4 runs overlapping the detected evidence intervals (legacy
        // kept the old all-A4 behavior so preset output stays byte-identical).
        const r3Runs = claim(
          turbineRuns.filter(
            (r) =>
              r.alarmType === 'A4' &&
              (!partitioned ||
                r3Result.intervals.some(
                  (i) => i >= r.startInterval && i <= r.endInterval
                ))
          )
        );
        if (r3Runs.length > 0) {
          const allIndices = r3Runs.flatMap((r) => r.alarmIndices);
          events.push({
            turbineId,
            classification: 'confirmed_anomaly',
            alarmRuns: r3Runs,
            ruleId: 'R3',
            startTime: series.t[Math.min(...allIndices)],
            endTime: series.t[Math.max(...allIndices)],
          });
        }
      }
    }

    // R4: Region 2 power deficit
    if (baseline) {
      const r4Result = evaluateR4(series, baseline);
      if (r4Result.triggered) {
        const r4Runs = claim(
          turbineRuns.filter(
            (r) =>
              r.alarmType === 'A5' &&
              r4Result.intervals.some(
                (i) => i >= r.startInterval && i <= r.endInterval
              )
          )
        );
        if (r4Runs.length > 0) {
          const allIndices = r4Runs.flatMap((r) => r.alarmIndices);
          events.push({
            turbineId,
            classification: 'confirmed_anomaly',
            alarmRuns: r4Runs,
            ruleId: 'R4',
            startTime: series.t[Math.min(...allIndices)],
            endTime: series.t[Math.max(...allIndices)],
          });
        }
      }
    }

    // BEN1: remaining (unclaimed) alarm runs → dismissed_benign
    // Group by (turbineId, alarmType) and merge regardless of gap
    const remainingRuns = turbineRuns.filter((r) => !claimedRuns.has(r));
    const ben1Groups = new Map<string, AlarmRun[]>();
    for (const run of remainingRuns) {
      if (!ben1Groups.has(run.alarmType)) ben1Groups.set(run.alarmType, []);
      ben1Groups.get(run.alarmType)!.push(run);
    }
    for (const [_alarmType, runs] of ben1Groups) {
      const allIndices = runs.flatMap((r) => r.alarmIndices);
      events.push({
        turbineId,
        classification: 'dismissed_benign',
        alarmRuns: runs,
        ruleId: 'BEN1',
        startTime: series.t[Math.min(...allIndices)],
        endTime: series.t[Math.max(...allIndices)],
      });
    }
  }

  return events;
}

// ---------------------------------------------------------------------------
// Full pipeline
// ---------------------------------------------------------------------------

export interface ConvergenceResult {
  alarms: RawAlarm[];
  events: EventRecord[];
}

/**
 * Full convergence pipeline: emit alarms → merge → classify → generate artifacts.
 * `summaryMode` governs rule-summary copy AND alarm-run ownership (see
 * {@link SummaryMode}); alarm ids and classification inputs are unaffected.
 */
export function convergeAll(
  allSeries: TurbineSeries[],
  baselines: BaselineSet[],
  calendar: CalendarEntry[],
  summaryMode: SummaryMode = 'legacy'
): ConvergenceResult {
  // 1. Emit raw alarms
  const allEmissions: RawEmission[] = [];
  for (const series of allSeries) {
    allEmissions.push(...emitRawAlarms(series));
  }

  // 2. Assign alarm IDs and convert to RawAlarm
  const alarms: RawAlarm[] = allEmissions.map((e, idx) => ({
    alarmId: `ALM-${String(idx + 1).padStart(4, '0')}`,
    turbineId: e.turbineId,
    timestamp: allSeries.find((s) => s.turbineId === e.turbineId)!.t[e.intervalIndex],
    alarmType: e.alarmType,
    severity: e.severity,
    metric: e.metric,
    value: e.value,
    threshold: e.threshold,
    status: 'active' as const,
  }));

  // 3. Merge into alarm runs
  const runs = mergeAlarmRuns(allEmissions);

  // 4. Classify into events
  const classified = classifyEvents(runs, allSeries, baselines, calendar, summaryMode);

  // 5. Convert to EventRecord
  const events: EventRecord[] = classified.map((ce, idx) => {
    const alarmIds = ce.alarmRuns.flatMap((r) =>
      r.alarmIndices.map((i) => {
        // Find the emission matching turbine, interval, AND alarm type
        const emissionIdx = allEmissions.findIndex(
          (e) => e.turbineId === r.turbineId && e.intervalIndex === i && e.alarmType === r.alarmType
        );
        return alarms[emissionIdx]?.alarmId ?? `ALM-?`;
      })
    );
    // Deduplicate alarm IDs (same interval may have multiple alarm types)
    const uniqueAlarmIds = Array.from(new Set(alarmIds));

    return {
      eventId: `EVT-${String(idx + 1).padStart(2, '0')}`,
      classification: ce.classification,
      turbineId: ce.turbineId,
      startTime: ce.startTime,
      endTime: ce.endTime,
      raw_alarm_ids: uniqueAlarmIds,
      evidence: uniqueAlarmIds, // Use the same alarm IDs as evidence
      work_order_id: null, // Will be set later after work orders are generated
      rule_id: ce.ruleId || 'unknown',
      rule_summary: getRuleSummary(ce.ruleId || 'unknown', summaryMode),
      description: generateEventDescription(ce),
    };
  });

  return { alarms, events };
}

function generateEventDescription(ce: ClassifiedEvent): string {
  const ruleDescriptions: Record<string, string> = {
    MN1: '计划维护窗口',
    XC1: '电网限功率',
    DQ1: '传感器冻结（数据质量）',
    DQ2: '通信中断（数据质量）',
    R1: '齿轮箱油温残差异常',
    R2: '变桨角不对称+电机电流异常',
    R3: '偏航偏差+符号一致性异常',
    R4: 'Region 2 功率残差异常',
    BEN1: '短暂波动，无规则触发',
  };
  return ruleDescriptions[ce.ruleId ?? ''] ?? '未分类事件';
}

const RULE_SUMMARIES: Record<string, string> = {
  MN1: '计划维护窗口',
  XC1: '电网限功率',
  DQ1: '风向传感器冻结 ≥3 小时',
  DQ2: '通信中断 ≥6 个连续间隔',
  R1: '齿轮箱油温残差 > +8°C 持续 ≥6 个间隔',
  R2: '变桨角不对称 >2.5° 持续 ≥6 个间隔，电机电流异常',
  R3: '偏航偏差 >10°，符号一致性 ≥80%，≥3 次运行',
  R4: 'Region 2 功率残差 < -10% 持续 ≥12 个间隔',
  BEN1: '短暂波动，无规则触发',
};

/** Corrected R1 predicate (GAP-9): ≥12 intervals against the baseline mean. */
const GENERATED_R1_SUMMARY = '齿轮箱油温残差 − 基线拟合均值 > +8°C 持续 ≥12 个间隔';

/** Rule summary copy per rule and {@link SummaryMode} (shared with UI consumers). */
export function getRuleSummary(ruleId: string, summaryMode: SummaryMode = 'legacy'): string {
  if (ruleId === 'R1' && summaryMode === 'generated') return GENERATED_R1_SUMMARY;
  return RULE_SUMMARIES[ruleId] ?? '未知规则';
}
