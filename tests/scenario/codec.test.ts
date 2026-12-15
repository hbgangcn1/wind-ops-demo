/**
 * tests/scenario/codec.test.ts — share-token codec contract.
 *
 * Round-trips must be lossless and deterministic; every failure case returns
 * a structured error with an exact code (never throws, never truthiness-only).
 */
import { describe, expect, test } from 'bun:test';
import {
  MAX_TOKEN_LENGTH,
  decodeScenarioConfig,
  encodeScenarioConfig,
} from '../../src/scenario/codec';
import type { ScenarioDecodeResult, ScenarioEncodeResult } from '../../src/scenario/codec';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PRESET_CONFIG = { version: 1, preset: 'default' } as const;

const FLEET = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

const COMBO_CONFIG = {
  version: 1,
  seed: 20261213,
  fleet: FLEET,
  injections: [
    {
      id: 'inj-a',
      archetype: 'R1',
      turbineId: 'WT-03',
      window: { startDay: 1, startHour: 0, endDay: 1, endHour: 2 },
      magnitude: { oilResidualC: 11, vibAddMmS: 2 },
    },
    {
      id: 'inj-b',
      archetype: 'DQ2',
      turbineId: 'WT-06',
      window: { startDay: 5, startHour: 0, endDay: 5, endHour: 3 },
      magnitude: { gapLengths: [6, 8] },
    },
    {
      id: 'inj-c',
      archetype: 'BEN1',
      turbineId: 'WT-09',
      window: { startDay: 2, startHour: 10, endDay: 2, endHour: 11 },
      magnitude: { recipe: 'A2' },
      excludeFromBaseline: true,
    },
  ],
};

function b64url(text: string): string {
  return Buffer.from(text, 'utf-8').toString('base64url');
}

function expectEncodeOk(result: ScenarioEncodeResult): string {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`expected encode to succeed, got ${JSON.stringify(result.error)}`);
  return result.token;
}

function expectDecodeOk(result: ScenarioDecodeResult): unknown {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`expected decode to succeed, got ${JSON.stringify(result.error)}`);
  return result.config;
}

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

describe('scenario codec — round-trip', () => {
  test('round-trips the preset config and encodes it short', () => {
    const token = expectEncodeOk(encodeScenarioConfig(PRESET_CONFIG));
    expect(token.length).toBeLessThan(64);
    expect(token).not.toContain('=');
    expect(token).not.toContain('+');
    expect(token).not.toContain('/');
    expect(expectDecodeOk(decodeScenarioConfig(token))).toEqual(PRESET_CONFIG);
  });

  test('round-trips a custom 3-injection combo losslessly', () => {
    const token = expectEncodeOk(encodeScenarioConfig(COMBO_CONFIG));
    expect(expectDecodeOk(decodeScenarioConfig(token))).toEqual(COMBO_CONFIG);
  });

  test('is deterministic and key-order independent (canonical JSON)', () => {
    const reordered: Record<string, unknown> = {
      injections: COMBO_CONFIG.injections,
      fleet: COMBO_CONFIG.fleet,
      seed: COMBO_CONFIG.seed,
      version: 1,
    };
    const first = expectEncodeOk(encodeScenarioConfig(COMBO_CONFIG));
    const second = expectEncodeOk(encodeScenarioConfig(reordered));
    expect(second).toBe(first);
    expect(expectEncodeOk(encodeScenarioConfig(PRESET_CONFIG))).toBe(
      expectEncodeOk(encodeScenarioConfig({ preset: 'default', version: 1 })),
    );
  });

  test('re-encoding a decoded config reproduces the exact token', () => {
    const token = expectEncodeOk(encodeScenarioConfig(COMBO_CONFIG));
    const config = expectDecodeOk(decodeScenarioConfig(token));
    expect(expectEncodeOk(encodeScenarioConfig(config))).toBe(token);
  });

  test('decodes a non-canonical (whitespace/reordered) payload and re-encodes canonically', () => {
    const token = b64url(' { "preset" : "default" , "version" : 1 } ');
    expect(expectDecodeOk(decodeScenarioConfig(token))).toEqual(PRESET_CONFIG);
    expect(expectEncodeOk(encodeScenarioConfig(PRESET_CONFIG))).toBe(b64url('{"preset":"default","version":1}'));
  });
});

// ---------------------------------------------------------------------------
// Failure path — exact codes, structured errors, no throw
// ---------------------------------------------------------------------------

describe('scenario codec — failure path', () => {
  test('rejects corrupt base64url with bad_base64', () => {
    for (const bad of ['not$valid!', 'A', 'ab=c', '****', 'YWJj*']) {
      let result: ScenarioDecodeResult | undefined;
      expect(() => {
        result = decodeScenarioConfig(bad);
      }).not.toThrow();
      if (result === undefined || result.ok) throw new Error(`expected failure for ${JSON.stringify(bad)}`);
      expect(result.error.code).toBe('bad_base64');
    }
  });

  test('rejects non-canonical trailing base64url bits', () => {
    // 'ab' would silently drop 4 leftover bits in a lax decoder.
    let result = decodeScenarioConfig('ab');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.error.code).toBe('bad_base64');
  });

  test('rejects bad JSON payloads with bad_json', () => {
    for (const payload of ['', 'hello', '{"version":1,', '\u0000\u0001']) {
      let result = decodeScenarioConfig(b64url(payload));
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error(`expected failure for ${JSON.stringify(payload)}`);
      expect(result.error.code).toBe('bad_json');
    }
  });

  test('rejects non-object JSON payloads with bad_json', () => {
    let result = decodeScenarioConfig(b64url('[1,2,3]'));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.error.code).toBe('bad_json');
  });

  test('rejects an unsupported version with bad_version', () => {
    for (const payload of ['{"version":2,"preset":"default"}', '{"preset":"default"}']) {
      let result = decodeScenarioConfig(b64url(payload));
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error(`expected failure for ${payload}`);
      expect(result.error.code).toBe('bad_version');
    }
  });

  test('rejects a token over the 4096-char limit with too_long', () => {
    let result = decodeScenarioConfig('a'.repeat(MAX_TOKEN_LENGTH + 1));
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.error.code).toBe('too_long');

    // Exactly at the limit the length check passes and content is judged instead.
    let boundary = decodeScenarioConfig('a'.repeat(MAX_TOKEN_LENGTH));
    expect(boundary.ok).toBe(false);
    if (boundary.ok) throw new Error('expected failure');
    expect(boundary.error.code).toBe('bad_json');
  });

  test('encodes a valid but over-long config to too_long', () => {
    const injections = Array.from({ length: 20 }, (_, index) => ({
      id: `injection-id-number-${index}`,
      archetype: 'DQ1',
      turbineId: `WT-${String((index % 10) + 1).padStart(2, '0')}`,
      window: {
        startDay: Math.floor(index / 10) + 1,
        startHour: 0,
        endDay: Math.floor(index / 10) + 1,
        endHour: 18,
      },
      magnitude: { frozenWdDeg: 312.4, nacelleOffsetDeg: 25.5 },
      excludeFromBaseline: true,
    }));
    const config = { version: 1, seed: 20261213, fleet: FLEET, injections };
    let result: ScenarioEncodeResult | undefined;
    expect(() => {
      result = encodeScenarioConfig(config);
    }).not.toThrow();
    if (result === undefined || result.ok) throw new Error('expected failure');
    expect(result.error.code).toBe('too_long');
  });

  test('rejects an invalid config on encode with field-level invalid_config errors', () => {
    let result: ScenarioEncodeResult | undefined;
    expect(() => {
      result = encodeScenarioConfig({ version: 1, seed: -1, fleet: FLEET, injections: [] });
    }).not.toThrow();
    if (result === undefined || result.ok) throw new Error('expected failure');
    expect(result.error.code).toBe('invalid_config');
    const issues = result.error.issues ?? [];
    expect(issues.map((issue) => ({ path: issue.path, code: issue.code }))).toEqual([
      { path: 'seed', code: 'seed_out_of_range' },
    ]);
    expect(typeof issues[0].message).toBe('string');
  });

  test('rejects a token carrying an invalid config with named issues', () => {
    const token = b64url(
      '{"injections":[],"seed":-1,"version":1,"fleet":{"days":30,"intervalMin":10,"startDate":"2026-01-01T00:00:00Z","turbines":10}}',
    );
    let result: ScenarioDecodeResult | undefined;
    expect(() => {
      result = decodeScenarioConfig(token);
    }).not.toThrow();
    if (result === undefined || result.ok) throw new Error('expected failure');
    expect(result.error.code).toBe('invalid_config');
    const issues = result.error.issues ?? [];
    expect(issues.map((issue) => ({ path: issue.path, code: issue.code }))).toEqual([
      { path: 'seed', code: 'seed_out_of_range' },
    ]);
  });

  test('rejects non-string tokens with bad_base64 and never throws', () => {
    for (const bad of [42, null, undefined, {}, []]) {
      let result: ScenarioDecodeResult | undefined;
      expect(() => {
        result = decodeScenarioConfig(bad);
      }).not.toThrow();
      if (result === undefined || result.ok) throw new Error(`expected failure for ${JSON.stringify(bad)}`);
      expect(result.error.code).toBe('bad_base64');
    }
  });

  test('rejects a preset config mixed with custom fields inside a token', () => {
    const token = b64url('{"injections":[],"preset":"default","version":1}');
    let result = decodeScenarioConfig(token);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected failure');
    expect(result.error.code).toBe('invalid_config');
    const issues = result.error.issues ?? [];
    expect(issues.map((issue) => ({ path: issue.path, code: issue.code }))).toEqual([
      { path: 'injections', code: 'preset_mixed_with_custom' },
    ]);
  });
});
