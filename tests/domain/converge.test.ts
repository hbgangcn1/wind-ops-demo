/**
 * tests/domain/converge.test.ts — Test alarm merging and event classification.
 */

import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { TurbineSeries, BaselineSet, CalendarEntry } from '../../src/domain/types';
import { convergeAll, mergeAlarmRuns } from '../../src/domain/converge';
import { emitRawAlarms } from '../../src/domain/rules';

const DATA_DIR = join(__dirname, '../../public/data');

function loadSeries(turbineId: string): TurbineSeries {
  return JSON.parse(readFileSync(join(DATA_DIR, `scada/${turbineId}.json`), 'utf-8'));
}

function loadBaselines(): BaselineSet[] {
  return JSON.parse(readFileSync(join(DATA_DIR, 'baselines.json'), 'utf-8'));
}

function loadCalendar(): CalendarEntry[] {
  return JSON.parse(readFileSync(join(DATA_DIR, 'calendar.json'), 'utf-8'));
}

describe('Alarm merging', () => {
  test('mergeAlarmRuns groups by (turbineId, alarmType)', () => {
    const series = loadSeries('WT-01');
    const emissions = emitRawAlarms(series);
    const runs = mergeAlarmRuns(emissions);
    // WT-01 has only A8 alarms
    const a8Runs = runs.filter((r) => r.alarmType === 'A8');
    expect(a8Runs.length).toBeGreaterThan(0);
    for (const run of a8Runs) {
      expect(run.turbineId).toBe('WT-01');
    }
  });

  test('WT-06 A6 alarms merge into 1 run (all within 48h)', () => {
    const series = loadSeries('WT-06');
    const emissions = emitRawAlarms(series);
    const runs = mergeAlarmRuns(emissions);
    const a6Runs = runs.filter((r) => r.alarmType === 'A6');
    expect(a6Runs.length).toBe(1);
    expect(a6Runs[0].alarmIndices.length).toBe(10);
  });
});

describe('Full convergence pipeline', () => {
  const turbineIds = Array.from({ length: 10 }, (_, i) => `WT-${String(i + 1).padStart(2, '0')}`);
  const allSeries = turbineIds.map(loadSeries);
  const baselines = loadBaselines();
  const calendar = loadCalendar();

  test('produces exactly 218 raw alarms', () => {
    const { alarms } = convergeAll(allSeries, baselines, calendar);
    expect(alarms.length).toBe(218);
  });

  test('produces exactly 14 events', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    expect(events.length).toBe(14);
  });

  test('histogram: 4 confirmed, 2 data_quality, 1 external, 1 maintenance, 6 benign', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const histogram = {
      confirmed_anomaly: events.filter((e) => e.classification === 'confirmed_anomaly').length,
      data_quality: events.filter((e) => e.classification === 'data_quality').length,
      external_constraint: events.filter((e) => e.classification === 'external_constraint').length,
      maintenance: events.filter((e) => e.classification === 'maintenance').length,
      dismissed_benign: events.filter((e) => e.classification === 'dismissed_benign').length,
    };
    expect(histogram).toEqual({
      confirmed_anomaly: 4,
      data_quality: 2,
      external_constraint: 1,
      maintenance: 1,
      dismissed_benign: 6,
    });
  });

  test('WT-03 is confirmed (R1 gearbox)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt03 = events.filter((e) => e.turbineId === 'WT-03');
    expect(wt03.length).toBeGreaterThan(0);
    const confirmed = wt03.find((e) => e.classification === 'confirmed_anomaly');
    expect(confirmed).toBeDefined();
    expect(confirmed!.description).toContain('齿轮箱');
  });

  test('WT-04 is not confirmed (benign blips)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt04 = events.filter((e) => e.turbineId === 'WT-04');
    for (const evt of wt04) {
      expect(evt.classification).not.toBe('confirmed_anomaly');
    }
  });

  test('WT-07 is confirmed (R2 pitch)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt07 = events.filter((e) => e.turbineId === 'WT-07');
    const confirmed = wt07.find((e) => e.classification === 'confirmed_anomaly');
    expect(confirmed).toBeDefined();
    expect(confirmed!.description).toContain('变桨');
  });

  test('WT-09 is confirmed (R3 yaw)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt09 = events.filter((e) => e.turbineId === 'WT-09');
    const confirmed = wt09.find((e) => e.classification === 'confirmed_anomaly');
    expect(confirmed).toBeDefined();
    expect(confirmed!.description).toContain('偏航');
  });

  test('WT-05 is confirmed (R4 power)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt05 = events.filter((e) => e.turbineId === 'WT-05');
    const confirmed = wt05.find((e) => e.classification === 'confirmed_anomaly');
    expect(confirmed).toBeDefined();
    expect(confirmed!.description).toContain('功率');
  });

  test('WT-02 is data_quality (DQ1 frozen vane)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt02 = events.filter((e) => e.turbineId === 'WT-02');
    const dq = wt02.find((e) => e.classification === 'data_quality');
    expect(dq).toBeDefined();
    expect(dq!.description).toContain('冻结');
  });

  test('WT-06 is data_quality (DQ2 comm gap)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt06 = events.filter((e) => e.turbineId === 'WT-06');
    const dq = wt06.find((e) => e.classification === 'data_quality');
    expect(dq).toBeDefined();
    expect(dq!.description).toContain('通信');
  });

  test('WT-08 is external_constraint (XC1 curtailment)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt08 = events.filter((e) => e.turbineId === 'WT-08');
    const xc = wt08.find((e) => e.classification === 'external_constraint');
    expect(xc).toBeDefined();
    expect(xc!.description).toContain('限功率');
  });

  test('WT-01 is maintenance (MN1)', () => {
    const { events } = convergeAll(allSeries, baselines, calendar);
    const wt01 = events.filter((e) => e.turbineId === 'WT-01');
    const maint = wt01.find((e) => e.classification === 'maintenance');
    expect(maint).toBeDefined();
    expect(maint!.description).toContain('维护');
  });

  test('every alarm ID appears in exactly one event', () => {
    const { alarms, events } = convergeAll(allSeries, baselines, calendar);
    const alarmIds = new Set(alarms.map((a) => a.alarmId));
    const eventAlarmIds = events.flatMap((e) => e.raw_alarm_ids);
    const uniqueEventAlarmIds = new Set(eventAlarmIds);
    expect(uniqueEventAlarmIds.size).toBe(alarmIds.size);
  });
});
