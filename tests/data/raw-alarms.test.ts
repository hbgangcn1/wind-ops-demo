import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const dataDir = join(__dirname, '../../public/data');
const scadaDir = join(dataDir, 'scada');

const turbineIds = Array.from({ length: 10 }, (_, i) => `WT-${String(i + 1).padStart(2, '0')}`);

function powerCurve(ws: number): number {
  if (ws < 3) return 0;
  if (ws >= 12) return 2000;
  const ratio = (ws - 3) / 9;
  return 2000 * Math.pow(ratio, 3);
}

function circDiff(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return diff > 180 ? 360 - diff : diff;
}

function countAlarms(turbineId: string) {
  const data = JSON.parse(readFileSync(join(scadaDir, `${turbineId}.json`), 'utf-8'));
  const counts = { A1: 0, A2: 0, A3: 0, A4: 0, A5: 0, A6: 0, A7: 0, A8: 0 };
  
  for (let i = 0; i < data.t.length; i++) {
    // A1: gb_oil_t > 75°C
    if (data.gb_oil_t[i] != null && data.gb_oil_t[i] > 75) counts.A1++;
    
    // A2: gen_t > 110°C
    if (data.gen_t[i] != null && data.gen_t[i] > 110) counts.A2++;
    
    // A3: pitch asymmetry > 2.0° AND ws >= 8 (Region 3 gate)
    if (data.pitch1[i] != null && data.pitch2[i] != null && data.pitch3[i] != null && data.ws[i] != null && data.ws[i] >= 8) {
      const asym = Math.max(data.pitch1[i], data.pitch2[i], data.pitch3[i]) - 
                   Math.min(data.pitch1[i], data.pitch2[i], data.pitch3[i]);
      if (asym > 2.0) counts.A3++;
    }
    
    // A4: |yaw error| > 20° (absolute circular difference)
    if (data.nacelle_pos[i] != null && data.wd[i] != null && Math.abs(circDiff(data.nacelle_pos[i], data.wd[i])) > 20) counts.A4++;
    
    // A5: power < 85% of expected (exclude ws < 3)
    if (data.p[i] != null && data.ws[i] != null && data.ws[i] >= 3) {
      const expected = powerCurve(data.ws[i]);
      if (expected > 0 && data.p[i] < 0.85 * expected) counts.A5++;
    }
    
    // A6: comm edge (null transitions)
    if (i > 0) {
      const prevNull = data.ws[i-1] == null;
      const currNull = data.ws[i] == null;
      if (prevNull !== currNull) counts.A6++;
    }
    
    // A7: vib > 4.5 mm/s
    if (data.vib[i] != null && data.vib[i] > 4.5) counts.A7++;
    
    // A8: status transition (exclude nodata and curtail)
    if (i > 0) {
      const prevSt = data.st[i-1];
      const currSt = data.st[i];
      if (prevSt !== currSt && 
          prevSt !== 'nodata' && currSt !== 'nodata' && 
          prevSt !== 'curtail' && currSt !== 'curtail') {
        counts.A8++;
      }
    }
  }
  
  return counts;
}

describe('Raw Alarm Counts', () => {
  const perTurbine: Record<string, any> = {};
  let grandTotal = 0;
  
  for (const tid of turbineIds) {
    const counts = countAlarms(tid);
    const total = counts.A1 + counts.A2 + counts.A3 + counts.A4 + counts.A5 + counts.A6 + counts.A7 + counts.A8;
    perTurbine[tid] = { ...counts, total };
    grandTotal += total;
  }
  
  test('total raw alarms is exactly 218', () => {
    expect(grandTotal).toBe(218);
  });
  
  test('WT-01 has exactly 8 alarms (A8×8)', () => {
    expect(perTurbine['WT-01'].total).toBe(8);
    expect(perTurbine['WT-01'].A8).toBe(8);
  });
  
  test('WT-02 has exactly 30 alarms (A4×24, A5×6)', () => {
    expect(perTurbine['WT-02'].total).toBe(30);
    expect(perTurbine['WT-02'].A4).toBe(24);
    expect(perTurbine['WT-02'].A5).toBe(6);
  });
  
  test('WT-03 has exactly 64 alarms (A1×44, A7×20)', () => {
    expect(perTurbine['WT-03'].total).toBe(64);
    expect(perTurbine['WT-03'].A1).toBe(44);
    expect(perTurbine['WT-03'].A7).toBe(20);
  });
  
  test('WT-04 has exactly 10 alarms (A1×6, A3×4)', () => {
    expect(perTurbine['WT-04'].total).toBe(10);
    expect(perTurbine['WT-04'].A1).toBe(6);
    expect(perTurbine['WT-04'].A3).toBe(4);
  });
  
  test('WT-05 has exactly 26 alarms (A5×26)', () => {
    expect(perTurbine['WT-05'].total).toBe(26);
    expect(perTurbine['WT-05'].A5).toBe(26);
  });
  
  test('WT-06 has exactly 10 alarms (A6×10)', () => {
    expect(perTurbine['WT-06'].total).toBe(10);
    expect(perTurbine['WT-06'].A6).toBe(10);
  });
  
  test('WT-07 has exactly 26 alarms (A3×22, A6×4)', () => {
    expect(perTurbine['WT-07'].total).toBe(26);
    expect(perTurbine['WT-07'].A3).toBe(22);
    expect(perTurbine['WT-07'].A6).toBe(4);
  });
  
  test('WT-08 has exactly 18 alarms (A5×18)', () => {
    expect(perTurbine['WT-08'].total).toBe(18);
    expect(perTurbine['WT-08'].A5).toBe(18);
  });
  
  test('WT-09 has exactly 14 alarms (A4×14)', () => {
    expect(perTurbine['WT-09'].total).toBe(14);
    expect(perTurbine['WT-09'].A4).toBe(14);
  });
  
  test('WT-10 has exactly 12 alarms (A2×6, A4×6)', () => {
    expect(perTurbine['WT-10'].total).toBe(12);
    expect(perTurbine['WT-10'].A2).toBe(6);
    expect(perTurbine['WT-10'].A4).toBe(6);
  });
  
  test('alarm distribution matches advisory schedule', () => {
    const expected = {
      'WT-01': { A8: 8 },
      'WT-02': { A4: 24, A5: 6 },
      'WT-03': { A1: 44, A7: 20 },
      'WT-04': { A1: 6, A3: 4 },
      'WT-05': { A5: 26 },
      'WT-06': { A6: 10 },
      'WT-07': { A3: 22, A6: 4 },
      'WT-08': { A5: 18 },
      'WT-09': { A4: 14 },
      'WT-10': { A2: 6, A4: 6 }
    };
    
    for (const [tid, alarms] of Object.entries(expected)) {
      for (const [alarmType, count] of Object.entries(alarms)) {
        expect(perTurbine[tid][alarmType]).toBe(count);
      }
    }
  });
});
