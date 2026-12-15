/**
 * evidence.ts — pure per-event evidence statistics.
 *
 * Generalized from the computation that lived inside
 * src/pages/diagnosis/EvidenceTimeline.tsx (stats block): the same per-rule
 * stat shapes, baseline/observed/deviation rounding and method notes, but
 * with every preset-specific literal replaced by a computed value — the
 * frozen-vane stats derive from the actual frozen run (any reading, any
 * day), the nodata stats aggregate the event window (not a named day), the
 * maintenance stat reads the event turbine's own calendar entry, and the
 * benign temperature metric is chosen from the event's own alarm types
 * (A2 → gen_t, else gb_oil_t) instead of a turbine id.
 *
 * The diagnosis page keeps its curated preset rendering for now; wiring it
 * to this module is Todo 9's file ownership. This module never imports from
 * src/pages and is browser-safe.
 */
import type { BaselineSet, CalendarEntry, EventRecord, RawAlarm } from '../domain/types';
import { circDiff, findFrozenRuns } from '../domain/rules';
import { powerCurve } from './weather';

// ---------------------------------------------------------------------------
// Series shape (nullable metrics; the domain TurbineSeries with number[]
// runtime-null slots and the schema's TurbineSeriesZ both fit this)
// ---------------------------------------------------------------------------

export type SeriesMetric = (number | null)[];

export interface EvidenceSeries {
  turbineId: string;
  t: string[];
  ws: SeriesMetric;
  wd: SeriesMetric;
  p: SeriesMetric;
  pitch1: SeriesMetric;
  pitch2: SeriesMetric;
  pitch3: SeriesMetric;
  pmc1: SeriesMetric;
  pmc2: SeriesMetric;
  pmc3: SeriesMetric;
  nacelle_pos: SeriesMetric;
  gb_oil_t: SeriesMetric;
  gen_t: SeriesMetric;
  vib: SeriesMetric;
  amb_t: SeriesMetric;
  st: string[];
}

export interface EvidenceStat {
  id: string;
  metric: string;
  baseline: number;
  observed: number;
  deviation: number;
  unit: string;
  method: string;
  timeLabel: string;
  digits: number;
}

export interface EvidenceInput {
  event: EventRecord;
  series: EvidenceSeries;
  baseline: BaselineSet;
  alarms: RawAlarm[];
  calendar: CalendarEntry[];
}

// ---------------------------------------------------------------------------
// Small pure helpers (same semantics as the diagnosis page's utils; the
// engine layer must not import page components)
// ---------------------------------------------------------------------------

function mean(values: ReadonlyArray<number | null>): number | null {
  const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (valid.length === 0) return null;
  return valid.reduce((total, value) => total + value, 0) / valid.length;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function formatTimestamp(timestamp: string): string {
  return `${timestamp.slice(0, 10)} ${timestamp.slice(11, 16)} UTC`;
}

function valuesAt(series: EvidenceSeries, metric: 'gb_oil_t' | 'gen_t' | 'vib' | 'amb_t' | 'pmc1' | 'pmc2' | 'pmc3', indices: readonly number[]): (number | null)[] {
  return indices.map((index) => series[metric][index]);
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

export function buildEvidenceStats(input: EvidenceInput): EvidenceStat[] {
  const { event, series, baseline, alarms, calendar } = input;
  const timeLabel = `${formatTimestamp(event.startTime)} — ${formatTimestamp(event.endTime)}`;
  const baselineMean = (metric: string): number | null => baseline.baselines[metric]?.mean ?? null;

  function stat(
    id: string,
    metric: string,
    baselineValue: number | null,
    observedValue: number | null,
    unit: string,
    method: string,
    digits = 2,
    customTimeLabel = timeLabel,
  ): EvidenceStat | null {
    if (baselineValue === null || observedValue === null) return null;
    const normalizedBaseline = round(baselineValue, digits);
    const normalizedObserved = round(observedValue, digits);
    return {
      id,
      metric,
      baseline: normalizedBaseline,
      observed: normalizedObserved,
      deviation: round(normalizedObserved - normalizedBaseline, digits),
      unit,
      method,
      timeLabel: customTimeLabel,
      digits,
    };
  }

  // Shared window/index lookups (same semantics as the page).
  const eventIndices = series.t.flatMap((timestamp, index) =>
    timestamp >= event.startTime && timestamp <= event.endTime ? [index] : [],
  );
  const alarmById = new Map(alarms.map((alarm) => [alarm.alarmId, alarm]));
  const alarmTimes = new Set(
    event.raw_alarm_ids
      .map((alarmId) => alarmById.get(alarmId)?.timestamp)
      .filter((timestamp): timestamp is string => timestamp !== undefined),
  );
  const alarmIndices = series.t.flatMap((timestamp, index) => (alarmTimes.has(timestamp) ? [index] : []));
  const rawAlarmStat = stat(
    'raw-alarms',
    '归并原始报警',
    0,
    event.raw_alarm_ids.length,
    '条',
    'events.json 的 raw_alarm_ids 计数',
    0,
  );

  if (event.rule_id === 'R1') {
    return [
      stat('oil', '齿轮箱油温', baselineMean('gb_oil_t'), mean(valuesAt(series, 'gb_oil_t', eventIndices)), '°C', '事件窗口均值 − 基线拟合均值；不替代 R1 逐点残差'),
      stat('vibration', '振动', baselineMean('vib'), mean(valuesAt(series, 'vib', eventIndices)), 'mm/s', '事件窗口均值 − 基线拟合均值'),
      stat('ambient', '环境温度', baselineMean('amb_t'), mean(valuesAt(series, 'amb_t', eventIndices)), '°C', '事件窗口均值 − 基线拟合均值，用于环境对照'),
      rawAlarmStat,
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  if (event.rule_id === 'R2') {
    const asymmetries = alarmIndices.map((index) => {
      const angles = [series.pitch1[index], series.pitch2[index], series.pitch3[index]];
      if (angles.some((angle) => angle === null)) return null;
      const valid = angles as number[];
      return Math.max(...valid) - Math.min(...valid);
    });
    const siblingBaseline = mean([baselineMean('pmc1'), baselineMean('pmc3')]);
    return [
      stat('pitch-asymmetry', 'A3 报警点桨角差', 0, mean(asymmetries), '°', 'A3 报警时间戳的三桨 max − min 均值；原始 A3 阈值与 R2 不同'),
      stat('pmc2', '2 号变桨电机电流', baselineMean('pmc2'), mean(valuesAt(series, 'pmc2', eventIndices)), 'A', '事件窗口均值 − 基线拟合均值'),
      stat('pmc-siblings', '1/3 号电机电流', siblingBaseline, mean([...valuesAt(series, 'pmc1', eventIndices), ...valuesAt(series, 'pmc3', eventIndices)]), 'A', '兄弟桨叶事件窗口均值 − 两者基线均值'),
      rawAlarmStat,
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  if (event.rule_id === 'R3') {
    const baselineIndices = series.t.flatMap((timestamp, index) => (
      timestamp >= baseline.fitWindow.startTime && timestamp <= baseline.fitWindow.endTime ? [index] : []
    ));
    const yawAt = (indices: readonly number[]): number | null =>
      mean(indices.map((index) => {
        const windDirection = series.wd[index];
        const nacellePosition = series.nacelle_pos[index];
        return windDirection === null || nacellePosition === null
          ? null
          : circDiff(windDirection, nacellePosition);
      }));
    return [
      stat('yaw-alarm', 'A4 报警点绝对偏航误差', yawAt(baselineIndices), yawAt(alarmIndices), '°', 'A4 报警时间戳的 circ_diff 均值；基线取拟合窗口'),
      stat('yaw-event', '事件窗口绝对偏航误差', yawAt(baselineIndices), yawAt(eventIndices), '°', '完整事件窗口均值；包含非报警间隔，不等同 R3 qualifying runs'),
      rawAlarmStat,
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  if (event.rule_id === 'R4') {
    const powerRatios = alarmIndices.map((index) => {
      const power = series.p[index];
      const windSpeed = series.ws[index];
      if (power === null || windSpeed === null) return null;
      const expected = powerCurve(windSpeed);
      return expected > 0 ? power / expected : null;
    });
    return [
      stat('power-ratio', 'A5 报警点功率/期望功率', 1, mean(powerRatios), '比值', 'A5 报警时间戳的实发功率 ÷ 风速期望功率均值'),
      stat('ambient', '环境温度', baselineMean('amb_t'), mean(valuesAt(series, 'amb_t', eventIndices)), '°C', '事件窗口均值 − 基线拟合均值，用于结冰守卫对照'),
      rawAlarmStat,
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  if (event.rule_id === 'DQ1') {
    // The frozen run itself (any constant reading, ≥18 intervals) that
    // overlaps the event window — no preset reading or day baked in.
    const frozenRuns = findFrozenRuns(series.wd, 18).filter(
      (run) => series.t[run.start] <= event.endTime && series.t[run.end] >= event.startTime,
    );
    const run = frozenRuns[0];
    if (run === undefined) {
      return rawAlarmStat === null ? [] : [rawAlarmStat];
    }
    const runLabel = `${formatTimestamp(series.t[run.start])} — ${formatTimestamp(series.t[run.end])}`;
    const firstNacelle = series.nacelle_pos[run.start];
    const nacelleMovement = firstNacelle === null ? null : Math.max(
      ...Array.from({ length: run.end - run.start + 1 }, (_, offset) => {
        const position = series.nacelle_pos[run.start + offset];
        return position === null ? 0 : circDiff(firstNacelle, position);
      }),
    );
    return [
      stat('frozen-duration', '风向冻结持续', 0, (run.end - run.start + 1) / 6, 'h', '恒定风向读数的连续间隔数 ÷ 6（每小时 6 个间隔）', 1, runLabel),
      stat('frozen-reading', '冻结风向读数', baselineMean('wd'), run.value, '°', '冻结读数 − 基线拟合均值', 2, runLabel),
      stat('nacelle-motion', '冻结期间机舱位置变化', 0, nacelleMovement, '°', '冻结窗口内相对首点的最大 circular difference', 2, runLabel),
      rawAlarmStat,
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  if (event.rule_id === 'DQ2') {
    // Nodata aggregates over the event window (not a named day).
    let missingCount = 0;
    let longest = 0;
    let current = 0;
    for (const index of eventIndices) {
      if (series.st[index] === 'nodata') {
        missingCount += 1;
        current += 1;
        longest = Math.max(longest, current);
      } else {
        current = 0;
      }
    }
    return [
      stat('missing-total', 'nodata 总间隔', 0, missingCount, '个', '事件窗口 nodata 计数；累计缺失，不声称全部连续', 0),
      stat('missing-run', '最长连续 nodata', 0, longest, '个', '事件窗口最长连续 nodata 运行段；用于 DQ2 判定', 0),
      rawAlarmStat,
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  if (event.rule_id === 'XC1') {
    const curtailIndices = eventIndices.filter((index) => series.st[index] === 'curtail');
    const capRatios = curtailIndices.map((index) => {
      const power = series.p[index];
      const windSpeed = series.ws[index];
      if (power === null || windSpeed === null) return null;
      const expected = powerCurve(windSpeed);
      return expected > 0 ? power / expected : null;
    });
    return [
      stat('curtail-duration', '连续 curtail', 0, curtailIndices.length, '个', '事件窗口 st="curtail" 间隔计数', 0),
      stat('cap-ratio', '限功率点功率/期望功率', 1, mean(capRatios), '比值', 'curtail 间隔实发功率 ÷ 风速期望功率均值；固定比值是 cap signature'),
      stat('oil', '齿轮箱油温', baselineMean('gb_oil_t'), mean(valuesAt(series, 'gb_oil_t', eventIndices)), '°C', '事件窗口均值 − 基线拟合均值；仅作设备状态对照'),
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  if (event.rule_id === 'MN1') {
    // The event turbine's own maintenance entry (the page took the first
    // fleet-wide entry, which only worked for the single-window preset).
    const maintenance = calendar.find(
      (entry) =>
        entry.turbineId === event.turbineId &&
        entry.type === 'maintenance' &&
        entry.startTime <= event.endTime &&
        entry.endTime >= event.startTime,
    );
    const duration = maintenance
      ? (Date.parse(maintenance.endTime) - Date.parse(maintenance.startTime)) / 3_600_000
      : null;
    const windowLabel = maintenance
      ? `${formatTimestamp(maintenance.startTime)} — ${formatTimestamp(maintenance.endTime)}`
      : timeLabel;
    return [
      stat('maintenance-window', '计划维护窗口', 0, duration, 'h', 'calendar.json 维护结束时间 − 开始时间', 1, windowLabel),
      stat('oil', '齿轮箱油温', baselineMean('gb_oil_t'), mean(valuesAt(series, 'gb_oil_t', eventIndices)), '°C', '归并事件窗口均值 − 基线拟合均值'),
      rawAlarmStat,
    ].filter((candidate): candidate is EvidenceStat => candidate !== null);
  }

  // BEN1: temperature metric chosen from the event's own alarm types
  // (A2 → gen winding temperature, else gearbox oil temperature).
  const eventAlarmTypes = new Set(
    event.raw_alarm_ids.flatMap((alarmId) => {
      const alarm = alarmById.get(alarmId);
      return alarm === undefined ? [] : [alarm.alarmType];
    }),
  );
  const temperatureMetric = eventAlarmTypes.has('A2') ? 'gen_t' : 'gb_oil_t';
  const temperatureLabel = eventAlarmTypes.has('A2') ? '发电机温度' : '齿轮箱油温';
  return [
    stat('benign-temperature', temperatureLabel, baselineMean(temperatureMetric), mean(valuesAt(series, temperatureMetric, alarmIndices)), '°C', '原始报警时间戳均值 − 基线拟合均值；单点越限不等于持续异常'),
    stat('benign-duration', '原始报警持续', 0, event.raw_alarm_ids.length / 6, 'h', '原始报警点数 ÷ 6；用于检查持续运行段要求', 1),
    stat('vibration', '振动', baselineMean('vib'), mean(valuesAt(series, 'vib', eventIndices)), 'mm/s', '事件窗口均值 − 基线拟合均值'),
    rawAlarmStat,
  ].filter((candidate): candidate is EvidenceStat => candidate !== null);
}
