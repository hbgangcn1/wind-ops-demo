/**
 * tests/scenario/preset-golden.test.ts — preset generator vs shipped bytes.
 *
 * The pure in-memory preset generator (src/scenario/preset.ts) must
 * reproduce the shipped public/data artifacts field-by-field. This test
 * only reads public/data — it never writes it.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import type { BaselineSet, CalendarEntry, Manifest, TurbineMetadata, TurbineSeries } from '../../src/domain/types';
import { BASELINE_METRICS } from '../../src/scenario/baselines';
import { DEFAULT_PRESET, PRESET_SEED, generatePresetRaw } from '../../src/scenario/preset';
import { TURBINE_IDS } from '../../src/scenario/weather';

const ROOT = join(__dirname, '../..');
const DATA_DIR = join(ROOT, 'public', 'data');

function loadJson<T>(relPath: string): T {
  return JSON.parse(readFileSync(join(DATA_DIR, relPath), 'utf-8')) as T;
}

const SERIES_ARRAY_FIELDS = [
  't', 'ws', 'wd', 'p',
  'pitch1', 'pitch2', 'pitch3',
  'pmc1', 'pmc2', 'pmc3',
  'nacelle_pos', 'gb_oil_t', 'gen_t', 'vib', 'amb_t', 'st',
] as const;

// One generation is shared by the golden comparisons below.
const PRESET = generatePresetRaw();

describe('Preset golden output (generatePresetRaw vs public/data)', () => {
  test('DEFAULT_PRESET is the shipped default scenario config', () => {
    expect(DEFAULT_PRESET).toEqual({ version: 1, preset: 'default' });
    expect(PRESET_SEED).toBe(20261213);
    expect(PRESET.manifest.seed).toBe(PRESET_SEED);
  });

  test('SCADA series match shipped public/data/scada/*.json field-by-field', () => {
    for (const tid of TURBINE_IDS) {
      const shipped = loadJson<TurbineSeries>(`scada/${tid}.json`);
      const generated = PRESET.series[tid];
      expect(generated.turbineId).toBe(tid);
      expect(generated.turbineId).toBe(shipped.turbineId);
      for (const field of SERIES_ARRAY_FIELDS) {
        expect(generated[field]).toEqual(shipped[field]);
      }
    }
  });

  test('baselines match shipped public/data/baselines.json field-by-field', () => {
    const shipped = loadJson<BaselineSet[]>('baselines.json');
    expect(PRESET.baselines).toHaveLength(shipped.length);
    for (let i = 0; i < shipped.length; i++) {
      const generated = PRESET.baselines[i];
      expect(generated.turbineId).toBe(shipped[i].turbineId);
      expect(generated.fitWindow.startTime).toBe(shipped[i].fitWindow.startTime);
      expect(generated.fitWindow.endTime).toBe(shipped[i].fitWindow.endTime);
      for (const metric of BASELINE_METRICS) {
        expect(generated.baselines[metric].mean).toBe(shipped[i].baselines[metric].mean);
        expect(generated.baselines[metric].std).toBe(shipped[i].baselines[metric].std);
      }
    }
  });

  test('calendar matches shipped public/data/calendar.json field-by-field', () => {
    const shipped = loadJson<CalendarEntry[]>('calendar.json');
    expect(PRESET.calendar).toHaveLength(shipped.length);
    for (let i = 0; i < shipped.length; i++) {
      const generated = PRESET.calendar[i];
      expect(generated.id).toBe(shipped[i].id);
      expect(generated.turbineId).toBe(shipped[i].turbineId);
      expect(generated.type).toBe(shipped[i].type);
      expect(generated.startTime).toBe(shipped[i].startTime);
      expect(generated.endTime).toBe(shipped[i].endTime);
      expect(generated.description).toBe(shipped[i].description);
    }
  });

  test('turbine metadata matches shipped public/data/turbines.json field-by-field', () => {
    const shipped = loadJson<TurbineMetadata[]>('turbines.json');
    expect(PRESET.turbines).toHaveLength(shipped.length);
    for (let i = 0; i < shipped.length; i++) {
      const generated = PRESET.turbines[i];
      expect(generated.id).toBe(shipped[i].id);
      expect(generated.model).toBe(shipped[i].model);
      expect(generated.hubHeight).toBe(shipped[i].hubHeight);
      expect(generated.ratedPower).toBe(shipped[i].ratedPower);
      expect(generated.cutInWindSpeed).toBe(shipped[i].cutInWindSpeed);
      expect(generated.ratedWindSpeed).toBe(shipped[i].ratedWindSpeed);
      expect(generated.cutOutWindSpeed).toBe(shipped[i].cutOutWindSpeed);
    }
  });

  test('manifest skeleton matches shipped public/data/manifest.json', () => {
    const shipped = loadJson<Manifest>('manifest.json');
    const generated = PRESET.manifest;
    // raw_alarms/events/confirmed_anomalies are preserved by the CLI shell
    // from the existing manifest, so only the raw-builder fields compare.
    expect(generated.seed).toBe(shipped.seed);
    expect(generated.version).toBe(shipped.version);
    expect(generated.counts.turbines).toBe(shipped.counts.turbines);
    expect(generated.counts.days).toBe(shipped.counts.days);
    expect(generated.counts.interval_min).toBe(shipped.counts.interval_min);
    expect(generated.counts.intervals_per_turbine).toBe(shipped.counts.intervals_per_turbine);
    expect(generated.counts.total_timestamps).toBe(shipped.counts.total_timestamps);
    expect(generated.turbines).toEqual(shipped.turbines);
    expect(generated.timeRange).toEqual(shipped.timeRange);
    expect(generated.files).toEqual(shipped.files);
  });

  test('generatePresetRaw is deterministic across calls (per-call rng)', () => {
    const first = generatePresetRaw();
    const second = generatePresetRaw();
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});
