import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { TurbineSeries, BaselineSet, CalendarEntry } from '../../src/domain/types';

const ROOT = join(__dirname, '../..');
const DATA_DIR = join(ROOT, 'public/data');

interface Manifest {
  seed: number;
  version: string;
  counts: {
    turbines: number;
    days: number;
    interval_min: number;
    intervals_per_turbine: number;
    total_timestamps: number;
  };
  turbines: string[];
  timeRange: {
    start: string;
    end: string;
  };
  files: Record<string, string>;
}

function loadScada(turbineId: string): TurbineSeries {
  return JSON.parse(readFileSync(join(DATA_DIR, `scada/${turbineId}.json`), 'utf-8'));
}

function loadManifest(): Manifest {
  return JSON.parse(readFileSync(join(DATA_DIR, 'manifest.json'), 'utf-8'));
}

function loadBaselines(): BaselineSet[] {
  return JSON.parse(readFileSync(join(DATA_DIR, 'baselines.json'), 'utf-8'));
}

function loadCalendar(): CalendarEntry[] {
  return JSON.parse(readFileSync(join(DATA_DIR, 'calendar.json'), 'utf-8'));
}

describe('Data Generator', () => {
  describe('Manifest and counts', () => {
    test('manifest has correct counts', () => {
      const manifest = loadManifest();
      expect(manifest.counts.turbines).toBe(10);
      expect(manifest.counts.days).toBe(30);
      expect(manifest.counts.interval_min).toBe(10);
      expect(manifest.counts.intervals_per_turbine).toBe(4320);
      expect(manifest.counts.total_timestamps).toBe(43200);
    });

    test('all 10 turbines present', () => {
      const manifest = loadManifest();
      expect(manifest.turbines).toHaveLength(10);
      for (let i = 1; i <= 10; i++) {
        const tid = `WT-${String(i).padStart(2, '0')}`;
        expect(manifest.turbines).toContain(tid);
      }
    });

    test('time range spans 30 days', () => {
      const manifest = loadManifest();
      const startDate = new Date(manifest.timeRange.start);
      const endDate = new Date(manifest.timeRange.end);
      
      // Should span exactly 30 days minus 10 minutes
      const daysDiff = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
      expect(Math.round(daysDiff)).toBe(30);
    });
  });

  describe('Determinism', () => {
    test('generator produces identical output on re-run', async () => {
      // Load current hashes
      const { createHash } = await import('crypto');
      const hashes1: Record<string, string> = {};
      for (let i = 1; i <= 10; i++) {
        const tid = `WT-${String(i).padStart(2, '0')}`;
        const data = readFileSync(join(DATA_DIR, `scada/${tid}.json`));
        hashes1[tid] = createHash('sha256').update(data).digest('hex');
      }

      // Re-run generator
      const proc = Bun.spawn(['bun', 'run', 'scripts/generate-raw.ts'], {
        cwd: ROOT,
      });
      await proc.exited;
      expect(proc.exitCode).toBe(0);

      // Compare hashes
      for (let i = 1; i <= 10; i++) {
        const tid = `WT-${String(i).padStart(2, '0')}`;
        const data = readFileSync(join(DATA_DIR, `scada/${tid}.json`));
        const hash2 = createHash('sha256').update(data).digest('hex');
        expect(hashes1[tid]).toBe(hash2);
      }
    });
  });

  describe('Injections', () => {
    test('WT-06 has exactly 72 nodata intervals', () => {
      const wt06 = loadScada('WT-06');
      const nodataCount = wt06.st.filter(s => s === 'nodata').length;
      expect(nodataCount).toBe(72);
    });

    test('WT-02 vane frozen for 54 intervals (9 hours)', () => {
      const wt02 = loadScada('WT-02');
      // Frozen vane at 312.4 degrees
      const frozenCount = wt02.wd.filter(w => w === 312.4).length;
      expect(frozenCount).toBe(54);
    });

    test('WT-08 curtailment for 18 intervals (3 hours)', () => {
      const wt08 = loadScada('WT-08');
      const curtailCount = wt08.st.filter(s => s === 'curtail').length;
      expect(curtailCount).toBe(18);
    });

    test('WT-01 maintenance for 198 intervals (33 hours)', () => {
      const wt01 = loadScada('WT-01');
      const maintenanceCount = wt01.st.filter(s => s === 'maintenance').length;
      expect(maintenanceCount).toBe(198);
    });

    test('WT-03 gearbox oil temperature elevated during D18-D30', () => {
      const wt03 = loadScada('WT-03');
      const intervalsPerDay = 144;
      
      // Check day 18-30 (indices 17*144 to 30*144)
      const startIdx = 17 * intervalsPerDay;
      const endIdx = 30 * intervalsPerDay;
      
      // Average gearbox oil temp in fault window should be higher
      const faultTemps = wt03.gb_oil_t.slice(startIdx, endIdx);
      const normalTemps = wt03.gb_oil_t.slice(0, 17 * intervalsPerDay);
      
      const avgFault = faultTemps.reduce((a, b) => a + b, 0) / faultTemps.length;
      const avgNormal = normalTemps.reduce((a, b) => a + b, 0) / normalTemps.length;
      
      // Fault window should be at least 5°C higher on average
      expect(avgFault - avgNormal).toBeGreaterThan(5);
    });

    test('WT-03 vibration elevated during D18-D30', () => {
      const wt03 = loadScada('WT-03');
      const intervalsPerDay = 144;
      
      const startIdx = 17 * intervalsPerDay;
      const endIdx = 30 * intervalsPerDay;
      
      const faultVib = wt03.vib.slice(startIdx, endIdx);
      const normalVib = wt03.vib.slice(0, 17 * intervalsPerDay);
      
      const avgFault = faultVib.reduce((a, b) => a + b, 0) / faultVib.length;
      const avgNormal = normalVib.reduce((a, b) => a + b, 0) / normalVib.length;
      
      // Vibration should be elevated by ~1.5 mm/s
      expect(avgFault - avgNormal).toBeGreaterThan(1.0);
    });

    test('WT-07 pitch2 sticking during D15-D28', () => {
      const wt07 = loadScada('WT-07');
      const intervalsPerDay = 144;
      
      const startIdx = 14 * intervalsPerDay;
      const endIdx = 28 * intervalsPerDay;
      
      // During fault window, pitch2 should be consistently higher than pitch1/pitch3
      let pitch2Higher = 0;
      for (let i = startIdx; i < endIdx; i++) {
        if (wt07.pitch2[i] > wt07.pitch1[i] + 2 &&
            wt07.pitch2[i] > wt07.pitch3[i] + 2) {
          pitch2Higher++;
        }
      }
      
      // At least 80% of intervals should show pitch2 sticking
      const totalIntervals = endIdx - startIdx;
      expect(pitch2Higher / totalIntervals).toBeGreaterThan(0.8);
    });

    test('WT-07 pmc2 elevated during D15-D28', () => {
      const wt07 = loadScada('WT-07');
      const intervalsPerDay = 144;
      
      const startIdx = 14 * intervalsPerDay;
      const endIdx = 28 * intervalsPerDay;
      
      // pmc2 should be 2-3x sibling average
      let elevated = 0;
      for (let i = startIdx; i < endIdx; i++) {
        const siblingAvg = (wt07.pmc1[i] + wt07.pmc3[i]) / 2;
        if (wt07.pmc2[i] > siblingAvg * 1.8) {
          elevated++;
        }
      }
      
      const totalIntervals = endIdx - startIdx;
      expect(elevated / totalIntervals).toBeGreaterThan(0.7);
    });

    test('WT-09 yaw bias during episodes', () => {
      const wt09 = loadScada('WT-09');
      
      // Check at least one episode (D6 06:00-18:00)
      const intervalsPerDay = 144;
      const episodeStart = 5 * intervalsPerDay + 36; // Day 6, 06:00
      const episodeEnd = 5 * intervalsPerDay + 108;  // Day 6, 18:00
      
      // Calculate average yaw error during episode
      let totalError = 0;
      let count = 0;
      for (let i = episodeStart; i < episodeEnd; i++) {
        const error = Math.abs(wt09.nacelle_pos[i] - wt09.wd[i]);
        const normalizedError = error > 180 ? 360 - error : error;
        totalError += normalizedError;
        count++;
      }
      
      const avgError = totalError / count;
      
      // Average yaw error should be elevated (~12° bias in first episode)
      expect(avgError).toBeGreaterThan(10);
    });

    test('WT-05 power deficit in Region 2 during D8-D30', () => {
      const wt05 = loadScada('WT-05');
      const intervalsPerDay = 144;
      
      const startIdx = 7 * intervalsPerDay;
      const endIdx = 30 * intervalsPerDay;
      
      // Find intervals in Region 2 (wind speed 3-12 m/s)
      let deficitCount = 0;
      let region2Count = 0;
      
      for (let i = startIdx; i < endIdx; i++) {
        const ws = wt05.ws[i];
        if (ws >= 3 && ws <= 12) {
          region2Count++;
          
          // Expected power from wind speed (simplified power curve)
          const normalized = (ws - 3) / (12 - 3);
          const expectedPower = 2000 * normalized * normalized * normalized;
          const actualPower = wt05.p[i];
          
          // Check if power is deficit (at least 5% lower)
          if (actualPower < expectedPower * 0.95) {
            deficitCount++;
          }
        }
      }
      
      // At least 60% of Region 2 intervals should show power deficit
      expect(deficitCount / region2Count).toBeGreaterThan(0.6);
    });
  });

  describe('Baseline fit set', () => {
    test('baselines exclude post-injection windows', () => {
      const baselines = loadBaselines();
      
      // WT-03 baseline should be fit on D1-D17 only (before D18)
      const wt03Baseline = baselines.find(b => b.turbineId === 'WT-03');
      expect(wt03Baseline).toBeDefined();
      const wt03EndDate = new Date(wt03Baseline!.fitWindow.endTime);
      const d18Start = new Date('2026-01-18T00:00:00Z');
      expect(wt03EndDate < d18Start).toBe(true);
      
      // WT-07 baseline should be fit on D1-D14 only (before D15)
      const wt07Baseline = baselines.find(b => b.turbineId === 'WT-07');
      expect(wt07Baseline).toBeDefined();
      const wt07EndDate = new Date(wt07Baseline!.fitWindow.endTime);
      const d15Start = new Date('2026-01-15T00:00:00Z');
      expect(wt07EndDate < d15Start).toBe(true);
      
      // WT-09 baseline should be fit on D1-D4 only (before D5)
      const wt09Baseline = baselines.find(b => b.turbineId === 'WT-09');
      expect(wt09Baseline).toBeDefined();
      const wt09EndDate = new Date(wt09Baseline!.fitWindow.endTime);
      const d5Start = new Date('2026-01-05T00:00:00Z');
      expect(wt09EndDate < d5Start).toBe(true);
      
      // WT-05 baseline should be fit on D1-D7 only (before D8)
      const wt05Baseline = baselines.find(b => b.turbineId === 'WT-05');
      expect(wt05Baseline).toBeDefined();
      const wt05EndDate = new Date(wt05Baseline!.fitWindow.endTime);
      const d8Start = new Date('2026-01-08T00:00:00Z');
      expect(wt05EndDate < d8Start).toBe(true);
    });

    test('clean turbines use full 30-day window', () => {
      const baselines = loadBaselines();
      
      // WT-04 and WT-10 should use full window
      const wt04Baseline = baselines.find(b => b.turbineId === 'WT-04');
      expect(wt04Baseline).toBeDefined();
      const wt04Start = new Date(wt04Baseline!.fitWindow.startTime);
      const wt04End = new Date(wt04Baseline!.fitWindow.endTime);
      expect(wt04Start.toISOString()).toContain('2026-01-01');
      expect(wt04End.toISOString()).toContain('2026-01-30');
      
      const wt10Baseline = baselines.find(b => b.turbineId === 'WT-10');
      expect(wt10Baseline).toBeDefined();
      const wt10Start = new Date(wt10Baseline!.fitWindow.startTime);
      const wt10End = new Date(wt10Baseline!.fitWindow.endTime);
      expect(wt10Start.toISOString()).toContain('2026-01-01');
      expect(wt10End.toISOString()).toContain('2026-01-30');
    });
  });

  describe('Calendar entries', () => {
    test('WT-01 maintenance window exists', () => {
      const calendar = loadCalendar();
      const wt01Entry = calendar.find(e => e.turbineId === 'WT-01' && e.type === 'maintenance');
      expect(wt01Entry).toBeDefined();
      
      const startTime = new Date(wt01Entry!.startTime);
      const endTime = new Date(wt01Entry!.endTime);
      
      // Should be D20 08:00 to D21 17:00
      expect(startTime.toISOString()).toContain('2026-01-20T08:00');
      expect(endTime.toISOString()).toContain('2026-01-21T17:00');
    });

    test('WT-06 communication gap exists', () => {
      const calendar = loadCalendar();
      const wt06Entry = calendar.find(e => e.turbineId === 'WT-06');
      expect(wt06Entry).toBeDefined();
      
      const startTime = new Date(wt06Entry!.startTime);
      const endTime = new Date(wt06Entry!.endTime);
      
      // Should be D17 02:00 to 14:00
      expect(startTime.toISOString()).toContain('2026-01-17T02:00');
      expect(endTime.toISOString()).toContain('2026-01-17T14:00');
    });

    test('WT-08 curtailment exists', () => {
      const calendar = loadCalendar();
      const wt08Entry = calendar.find(e => e.turbineId === 'WT-08' && e.type === 'curtailment');
      expect(wt08Entry).toBeDefined();
      
      const startTime = new Date(wt08Entry!.startTime);
      const endTime = new Date(wt08Entry!.endTime);
      
      // Should be D13 13:00 to 16:00
      expect(startTime.toISOString()).toContain('2026-01-13T13:00');
      expect(endTime.toISOString()).toContain('2026-01-13T16:00');
    });
  });

  describe('Data structure', () => {
    test('all turbines have 4320 intervals', () => {
      for (let i = 1; i <= 10; i++) {
        const tid = `WT-${String(i).padStart(2, '0')}`;
        const scada = loadScada(tid);
        expect(scada.turbineId).toBe(tid);
        expect(scada.t.length).toBe(4320);
        expect(scada.ws.length).toBe(4320);
        expect(scada.p.length).toBe(4320);
        expect(scada.gb_oil_t.length).toBe(4320);
        expect(scada.st.length).toBe(4320);
      }
    });

    test('all required fields present', () => {
      const wt01 = loadScada('WT-01');
      const stringFields = ['turbineId'];
      const arrayFields = [
        't', 'ws', 'wd', 'p',
        'pitch1', 'pitch2', 'pitch3',
        'pmc1', 'pmc2', 'pmc3',
        'nacelle_pos', 'gb_oil_t', 'gen_t', 'vib', 'amb_t', 'st'
      ];
      
      for (const field of stringFields) {
        expect(wt01).toHaveProperty(field);
        expect(typeof (wt01 as any)[field]).toBe('string');
      }
      
      for (const field of arrayFields) {
        expect(wt01).toHaveProperty(field);
        expect(Array.isArray((wt01 as any)[field])).toBe(true);
      }
    });

    test('WT-04 and WT-10 have no missing data', () => {
      for (const tid of ['WT-04', 'WT-10']) {
        const scada = loadScada(tid);
        // Check a sample of fields
        expect(scada.ws.every(v => v !== null && !isNaN(v))).toBe(true);
        expect(scada.p.every(v => v !== null && !isNaN(v))).toBe(true);
        expect(scada.gb_oil_t.every(v => v !== null && !isNaN(v))).toBe(true);
      }
    });
  });
});
