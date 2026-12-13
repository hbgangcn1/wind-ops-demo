/**
 * tests/data/derived.test.ts — Test derived artifacts (alarms.json, events.json, etc.).
 */

import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const DATA_DIR = join(__dirname, '../../public/data');

function loadJSON(filename: string): any {
  return JSON.parse(readFileSync(join(DATA_DIR, filename), 'utf-8'));
}

describe('Derived artifact counts', () => {
  test('alarms.json has 218 alarms', () => {
    const alarms = loadJSON('alarms.json');
    expect(alarms.length).toBe(218);
  });

  test('events.json has 14 events', () => {
    const events = loadJSON('events.json');
    expect(events.length).toBe(14);
  });

  test('manifest has correct derived counts', () => {
    const manifest = loadJSON('manifest.json');
    expect(manifest.counts.raw_alarms).toBe(218);
    expect(manifest.counts.events).toBe(14);
    expect(manifest.counts.confirmed_anomalies).toBe(4);
  });

  test('event histogram matches expected distribution', () => {
    const events = loadJSON('events.json');
    const histogram: Record<string, number> = {};
    for (const evt of events) {
      histogram[evt.classification] = (histogram[evt.classification] ?? 0) + 1;
    }
    expect(histogram).toEqual({
      confirmed_anomaly: 4,
      data_quality: 2,
      external_constraint: 1,
      maintenance: 1,
      dismissed_benign: 6,
    });
  });
});

describe('Work orders', () => {
  test('work-orders.json exists and has work orders', () => {
    const workOrders = loadJSON('work-orders.json');
    expect(workOrders.length).toBeGreaterThan(0);
  });

  test('each work order has required fields', () => {
    const workOrders = loadJSON('work-orders.json');
    for (const wo of workOrders) {
      expect(wo.workOrderId).toBeDefined();
      expect(wo.status).toBeDefined();
      expect(wo.priority).toBeDefined();
      expect(wo.turbineId).toBeDefined();
      expect(wo.component).toBeDefined();
      expect(wo.symptom).toBeDefined();
      expect(wo.aiDraftLabel).toBe('AI 草稿，需人工确认');
    }
  });
});

describe('Fleet summary', () => {
  test('fleet-summary.json exists', () => {
    const summary = loadJSON('fleet-summary.json');
    expect(summary).toBeDefined();
    expect(summary.availability).toBeDefined();
    expect(summary.confirmedAnomalies).toBe(4);
  });

  test('farm grid has 10 turbines', () => {
    const summary = loadJSON('fleet-summary.json');
    expect(summary.farmGrid.length).toBe(10);
  });

  test('health scores are reasonable', () => {
    const summary = loadJSON('fleet-summary.json');
    for (const turbine of summary.farmGrid) {
      expect(turbine.healthScore).toBeGreaterThanOrEqual(0);
      expect(turbine.healthScore).toBeLessThanOrEqual(100);
    }
  });

  test('priority queue has top turbines', () => {
    const summary = loadJSON('fleet-summary.json');
    expect(summary.priorityQueue.length).toBeGreaterThan(0);
    expect(summary.priorityQueue.length).toBeLessThanOrEqual(3);
  });
});

describe('Data card', () => {
  test('data-card.json exists and has required fields', () => {
    const card = loadJSON('data-card.json');
    expect(card.seed).toBe(20261213);
    expect(card.coverage.turbines).toBe(10);
    expect(card.coverage.days).toBe(30);
    expect(card.noAccuracyClaims).toBe(true);
  });

  test('injection table has 8 entries', () => {
    const card = loadJSON('data-card.json');
    expect(card.injections.length).toBe(8);
  });

  test('funnel matches 218/14/8/4', () => {
    const card = loadJSON('data-card.json');
    expect(card.funnel.rawAlarms).toBe(218);
    expect(card.funnel.events).toBe(14);
    expect(card.funnel.confirmed).toBe(4);
  });
});

describe('Demo script', () => {
  test('demo-script.json exists', () => {
    const script = loadJSON('demo-script.json');
    expect(script).toBeDefined();
    expect(script.steps).toBeDefined();
  });

  test('demo script has 3 steps', () => {
    const script = loadJSON('demo-script.json');
    expect(script.steps.length).toBe(3);
  });
});

describe('Alarm partition', () => {
  test('every alarm ID in events is valid', () => {
    const alarms = loadJSON('alarms.json');
    const events = loadJSON('events.json');
    const alarmIds = new Set(alarms.map((a: any) => a.alarmId));
    for (const evt of events) {
      for (const alarmId of evt.raw_alarm_ids) {
        expect(alarmIds.has(alarmId)).toBe(true);
      }
    }
  });

  test('no duplicate alarm IDs across events', () => {
    const events = loadJSON('events.json');
    const allAlarmIds = events.flatMap((e: any) => e.raw_alarm_ids);
    const uniqueIds = new Set(allAlarmIds);
    expect(uniqueIds.size).toBe(allAlarmIds.length);
  });
});

describe('Baseline fit set', () => {
  test('WT-03 baseline fit window excludes fault period', () => {
    const baselines = loadJSON('baselines.json');
    const wt03 = baselines.find((b: any) => b.turbineId === 'WT-03');
    expect(wt03).toBeDefined();
    // WT-03 fault starts at D18, so fit window should end before that
    const fitEnd = new Date(wt03.fitWindow.endTime);
    const faultStart = new Date('2026-01-18T00:00:00Z');
    expect(fitEnd.getTime()).toBeLessThan(faultStart.getTime());
  });

  test('WT-05 baseline fit window excludes deficit period', () => {
    const baselines = loadJSON('baselines.json');
    const wt05 = baselines.find((b: any) => b.turbineId === 'WT-05');
    expect(wt05).toBeDefined();
    const fitEnd = new Date(wt05.fitWindow.endTime);
    const deficitStart = new Date('2026-01-08T00:00:00Z');
    expect(fitEnd.getTime()).toBeLessThan(deficitStart.getTime());
  });
});
