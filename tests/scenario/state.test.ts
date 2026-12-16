/**
 * tests/scenario/state.test.ts — scenario state contract (Todo 6).
 *
 * Covers the pure controller in src/scenario/state-helpers.ts (mount
 * precedence, apply/reset transitions, persistence payload) and the
 * in-memory loader adapter in src/data/scenario-repository.ts (same shapes
 * as the preset loaders, abort behavior). Everything runs without a DOM:
 * storage and URL pieces are passed in as plain values.
 *
 * This file only reads public/data — it never writes it.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { canonicalJson, decodeScenarioConfig, encodeScenarioConfig } from '../../src/scenario/codec';
import { generateScenario } from '../../src/scenario/generate';
import { DEFAULT_PRESET } from '../../src/scenario/preset';
import { createScenarioRepository } from '../../src/data/scenario-repository';
import {
  SCENARIO_STORAGE_KEY,
  PRESET_SCENARIO_ID,
  applyScenarioConfig,
  buildAbsoluteScenarioShareUrl,
  buildScenarioShareUrl,
  clearStoredScenarioConfig,
  commitScenarioApply,
  initialScenarioState,
  planScenarioApply,
  readScenarioQueryParam,
  readStoredScenarioValue,
  removeScenarioQueryParam,
  resetScenarioToPreset,
  resolveMountScenario,
  resolveMountScenarioState,
  scenarioShareToken,
  writeStoredScenarioConfig,
} from '../../src/scenario/state-helpers';
import type { ScenarioConfig, ScenarioState, ScenarioStorage } from '../../src/scenario/state-helpers';
import {
  validateAlarms,
  validateBaselines,
  validateCalendar,
  validateDataCard,
  validateDemoScript,
  validateEvents,
  validateFleetSummary,
  validateScadaSeries,
  validateWorkOrders,
} from '../../src/data/schema';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DATA_DIR = join(__dirname, '..', '..', 'public', 'data');

const FLEET = {
  turbines: 10,
  days: 30,
  intervalMin: 10,
  startDate: '2026-01-01T00:00:00Z',
} as const;

const R1_WT05: ScenarioConfig = {
  version: 1,
  seed: 42,
  fleet: FLEET,
  injections: [
    {
      id: 'inj-r1',
      archetype: 'R1',
      turbineId: 'WT-05',
      window: { startDay: 10, startHour: 0, endDay: 12, endHour: 0 },
      magnitude: { oilResidualC: 11, vibAddMmS: 2 },
    },
  ],
};

const R1_R2: ScenarioConfig = {
  version: 1,
  seed: 77,
  fleet: FLEET,
  injections: [
    {
      id: 'inj-r1',
      archetype: 'R1',
      turbineId: 'WT-05',
      window: { startDay: 8, startHour: 0, endDay: 10, endHour: 0 },
      magnitude: { oilResidualC: 11, vibAddMmS: 2 },
    },
    {
      id: 'inj-r2',
      archetype: 'R2',
      turbineId: 'WT-06',
      window: { startDay: 15, startHour: 0, endDay: 16, endHour: 0 },
      magnitude: { asymDeg: 3, pmcRatio: 2.5 },
    },
  ],
};

const ZERO_INJECTION: ScenarioConfig = { version: 1, seed: 7, fleet: FLEET, injections: [] };

function tokenOf(config: ScenarioConfig): string {
  const encoded = encodeScenarioConfig(config);
  if (!encoded.ok) throw new Error(`fixture config must encode, got ${JSON.stringify(encoded.error)}`);
  return encoded.token;
}

function fakeStorage(initial: Record<string, string> = {}): ScenarioStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

/** A storage whose every operation throws (blocked by security/quota). */
function throwingStorage(): ScenarioStorage {
  return {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
}

function loadPresetJson(relPath: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(DATA_DIR, relPath), 'utf-8')) as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Mount precedence (?scenario= wins over localStorage)
// ---------------------------------------------------------------------------

describe('scenario mount — query/localStorage priority', () => {
  test('a valid ?scenario= token wins over a stored config', () => {
    const mount = resolveMountScenario({
      search: `?scenario=${tokenOf(R1_WT05)}`,
      storedValue: canonicalJson(R1_R2),
    });
    expect(mount).toEqual({ kind: 'generated', source: 'query', config: R1_WT05 });
  });

  test('falls back to a valid stored config when no token is present', () => {
    const mount = resolveMountScenario({ search: '', storedValue: canonicalJson(R1_R2) });
    expect(mount).toEqual({ kind: 'generated', source: 'storage', config: R1_R2 });
  });

  test('no token and no storage resolve to the preset', () => {
    expect(resolveMountScenario({ search: '', storedValue: null })).toEqual({
      kind: 'preset',
      source: 'none',
    });
  });

  test('a stored preset config resolves to the preset', () => {
    expect(resolveMountScenario({ search: '', storedValue: canonicalJson(DEFAULT_PRESET) })).toEqual({
      kind: 'preset',
      source: 'storage',
    });
  });

  test('a valid token yields a ready generated state with the bundle attached', () => {
    const state = resolveMountScenarioState({
      search: `?scenario=${tokenOf(R1_WT05)}`,
      storedValue: null,
    });
    expect(state.mode).toBe('generated');
    expect(state.status).toBe('ready');
    expect(state.error).toBeNull();
    expect(state.notice).toBeNull();
    expect(state.config).toEqual(R1_WT05);
    expect(state.bundle?.config).toEqual(R1_WT05);
    expect(state.scenarioId).toBe(state.bundle?.scenarioId);
    expect(state.lastDurationMs).toBe(state.bundle?.durationMs);
  });

  test('blocked storage reads are treated as absent and never throw', () => {
    expect(readStoredScenarioValue(throwingStorage())).toBeNull();
    expect(readStoredScenarioValue(null)).toBeNull();
    const state = resolveMountScenarioState({
      search: '',
      storedValue: readStoredScenarioValue(throwingStorage()),
    });
    expect(state).toEqual({ ...initialScenarioState(), status: 'ready' });
    expect(state.notice).toBeNull();
  });

  test('a failed storage write never throws and reports failure', () => {
    expect(writeStoredScenarioConfig(throwingStorage(), R1_WT05)).toBe(false);
    expect(() => clearStoredScenarioConfig(throwingStorage())).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Invalid tokens / malformed storage -> preset + visible fallback message
// ---------------------------------------------------------------------------

describe('scenario mount — invalid input fallback', () => {
  test('a corrupt token falls back to the preset with a visible message (no crash)', () => {
    const state = resolveMountScenarioState({ search: '?scenario=%%not-base64%%', storedValue: null });
    expect(state.mode).toBe('preset');
    expect(state.status).toBe('ready');
    expect(state.bundle).toBeNull();
    expect(state.scenarioId).toBe(PRESET_SCENARIO_ID);
    expect(state.notice).toContain('分享链接中的场景参数无效');
    expect(state.notice).toContain('已回退到预置场景');
  });

  test('a well-formed token carrying an invalid config falls back with a message', () => {
    const payload = JSON.stringify({ version: 1, seed: -1, fleet: FLEET, injections: [] });
    const token = Buffer.from(payload, 'utf-8').toString('base64url');
    const state = resolveMountScenarioState({ search: `?scenario=${token}`, storedValue: null });
    expect(state.mode).toBe('preset');
    expect(state.bundle).toBeNull();
    expect(state.notice).toContain('场景参数无效');
  });

  test('rejects a token over the 4096-char limit with a message', () => {
    const state = resolveMountScenarioState({ search: `?scenario=${'A'.repeat(5000)}`, storedValue: null });
    expect(state.mode).toBe('preset');
    expect(state.notice).toContain('4096');
    expect(state.bundle).toBeNull();
  });

  test('malformed stored JSON falls back to the preset with a visible message', () => {
    const state = resolveMountScenarioState({ search: '', storedValue: '{"version":1,"seed":' });
    expect(state.mode).toBe('preset');
    expect(state.notice).toContain('本地保存的场景配置');
    expect(state.notice).toContain('已回退到预置场景');
  });

  test('a stored config that validates but fails to generate falls back with a message', () => {
    const starving = {
      version: 1,
      seed: 42,
      fleet: FLEET,
      injections: [
        {
          id: 'inj-starve',
          archetype: 'R1',
          turbineId: 'WT-01',
          window: { startDay: 1, startHour: 0, endDay: 30, endHour: 23 },
          magnitude: { oilResidualC: 11, vibAddMmS: 2 },
          excludeFromBaseline: true,
        },
      ],
    };
    const state = resolveMountScenarioState({ search: '', storedValue: canonicalJson(starving) });
    expect(state.mode).toBe('preset');
    expect(state.bundle).toBeNull();
    expect(state.notice).toContain('场景生成失败');
    expect(state.notice).toContain('已回退到预置场景');
  });
});

// ---------------------------------------------------------------------------
// apply (validate -> generate -> swap only on success)
// ---------------------------------------------------------------------------

describe('scenario apply — success swaps the scenario and persists config only', () => {
  test('a valid config swaps bundle/scenarioId and persists only the config', () => {
    const before = resolveMountScenarioState({ search: `?scenario=${tokenOf(R1_WT05)}`, storedValue: null });
    const result = applyScenarioConfig(before, R1_R2);

    expect(result.state.mode).toBe('generated');
    expect(result.state.status).toBe('ready');
    expect(result.state.error).toBeNull();
    expect(result.state.notice).toBeNull();
    expect(result.state.bundle?.config).toEqual(R1_R2);
    expect(result.state.scenarioId).toBe(result.state.bundle?.scenarioId);
    expect(result.state.scenarioId).not.toBe(before.scenarioId);
    expect(result.state.lastDurationMs).toBe(result.state.bundle?.durationMs);
    expect(result.persist).toEqual(R1_R2);

    // Persistence payload: only the config, under only the scenario key —
    // no work-order edits, false-positive flags or feedback ever ride along.
    const storage = fakeStorage();
    expect(writeStoredScenarioConfig(storage, result.persist as ScenarioConfig)).toBe(true);
    expect([...storage.data.keys()]).toEqual([SCENARIO_STORAGE_KEY]);
    const persisted = JSON.parse(storage.data.get(SCENARIO_STORAGE_KEY) as string) as Record<string, unknown>;
    expect(persisted).toEqual(R1_R2);
    expect(Object.keys(persisted).sort()).toEqual(['fleet', 'injections', 'seed', 'version']);
  });

  test('staging keeps the previous scenario while marking the generating state', () => {
    const before = resolveMountScenarioState({ search: `?scenario=${tokenOf(R1_WT05)}`, storedValue: null });
    const staged = planScenarioApply(before, R1_R2);
    expect(staged.staged).toBe(true);
    if (!staged.staged) return;
    expect(staged.plan.staging.status).toBe('generating');
    expect(staged.plan.staging.mode).toBe(before.mode);
    expect(staged.plan.staging.config).toEqual(before.config);
    expect(staged.plan.staging.bundle).toBe(before.bundle);
    expect(staged.plan.staging.scenarioId).toBe(before.scenarioId);
    expect(staged.plan.staging.error).toBeNull();
  });

  test('applying the preset config switches back to preset mode without a bundle', () => {
    const before = resolveMountScenarioState({ search: `?scenario=${tokenOf(R1_WT05)}`, storedValue: null });
    const result = applyScenarioConfig(before, DEFAULT_PRESET);
    expect(result.state.mode).toBe('preset');
    expect(result.state.bundle).toBeNull();
    expect(result.state.scenarioId).toBe(PRESET_SCENARIO_ID);
    expect(result.state.status).toBe('ready');
    expect(result.state.error).toBeNull();
    expect(result.persist).toEqual(DEFAULT_PRESET);
  });
});

describe('scenario apply — failure keeps the previous scenario (no half-apply)', () => {
  test('an invalid config keeps the previous bundle/scenarioId/config with a field error', () => {
    const before = resolveMountScenarioState({ search: `?scenario=${tokenOf(R1_R2)}`, storedValue: null });
    const invalid = { version: 1, seed: -1, fleet: FLEET, injections: [] };
    const result = applyScenarioConfig(before, invalid);

    expect(result.persist).toBeNull();
    expect(result.state.mode).toBe(before.mode);
    expect(result.state.config).toEqual(before.config);
    expect(result.state.bundle).toBe(before.bundle);
    expect(result.state.scenarioId).toBe(before.scenarioId);
    expect(result.state.status).toBe('error');
    expect(result.state.error).toContain('场景配置无效');
    expect(result.state.error).toContain('seed');
  });

  test('a config that validates but fails to generate keeps the previous scenario', () => {
    const before = resolveMountScenarioState({ search: `?scenario=${tokenOf(R1_WT05)}`, storedValue: null });
    // Baseline starvation: the excludeFromBaseline window covers almost the
    // whole horizon, leaving < 144 fit intervals, so generation throws.
    const starving: ScenarioConfig = {
      version: 1,
      seed: 42,
      fleet: FLEET,
      injections: [
        {
          id: 'inj-starve',
          archetype: 'R1',
          turbineId: 'WT-01',
          window: { startDay: 1, startHour: 0, endDay: 30, endHour: 23 },
          magnitude: { oilResidualC: 11, vibAddMmS: 2 },
          excludeFromBaseline: true,
        },
      ],
    };
    const staged = planScenarioApply(before, starving);
    expect(staged.staged).toBe(true);
    if (!staged.staged) return;
    const commit = commitScenarioApply(staged.plan.staging, starving);

    expect(commit.persist).toBeNull();
    expect(commit.state.mode).toBe(before.mode);
    expect(commit.state.config).toEqual(before.config);
    expect(commit.state.bundle).toBe(before.bundle);
    expect(commit.state.scenarioId).toBe(before.scenarioId);
    expect(commit.state.status).toBe('error');
    expect(commit.state.error).toContain('场景生成失败');
  });
});

// ---------------------------------------------------------------------------
// reset (clear storage + clear ?scenario=, mode preset)
// ---------------------------------------------------------------------------

describe('scenario reset — clears storage and query, returns preset', () => {
  test('reset returns a ready preset state with clear effects', () => {
    const reset = resetScenarioToPreset();
    expect(reset.state).toEqual({ ...initialScenarioState(), status: 'ready' });
    expect(reset.effects).toEqual([{ kind: 'clear-storage' }, { kind: 'clear-query' }]);
  });

  test('clearing storage removes the scenario key', () => {
    const storage = fakeStorage({ [SCENARIO_STORAGE_KEY]: canonicalJson(R1_WT05), 'other-app-key': 'x' });
    clearStoredScenarioConfig(storage);
    expect(storage.data.has(SCENARIO_STORAGE_KEY)).toBe(false);
    expect(storage.data.has('other-app-key')).toBe(true);
  });

  test('removeScenarioQueryParam drops only the scenario param', () => {
    expect(removeScenarioQueryParam('?scenario=abc&demo=1')).toBe('?demo=1');
    expect(removeScenarioQueryParam('?demo=1&scenario=abc')).toBe('?demo=1');
    expect(removeScenarioQueryParam('?scenario=abc')).toBe('');
    expect(removeScenarioQueryParam('?demo=1')).toBe('?demo=1');
    expect(removeScenarioQueryParam('')).toBe('');
  });

  test('readScenarioQueryParam reads the token and treats empty as absent', () => {
    expect(readScenarioQueryParam('?scenario=abc')).toBe('abc');
    expect(readScenarioQueryParam('?demo=1')).toBeNull();
    expect(readScenarioQueryParam('?scenario=')).toBeNull();
    expect(readScenarioQueryParam('')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Share URL
// ---------------------------------------------------------------------------

describe('scenario share URL — round-trip', () => {
  test('builds pathname + token and preserves the hash', () => {
    const token = tokenOf(R1_WT05);
    expect(buildScenarioShareUrl('/scenario-lab', token)).toBe(`/scenario-lab?scenario=${token}`);
    expect(buildScenarioShareUrl('/diagnosis/wt-05', token, '#evidence')).toBe(
      `/diagnosis/wt-05?scenario=${token}#evidence`,
    );
    expect(buildScenarioShareUrl('/fleet', token, '')).toBe(`/fleet?scenario=${token}`);
  });

  test('absolute share URL keeps the deployed base path from window.location', () => {
    const token = tokenOf(R1_WT05);
    expect(
      buildAbsoluteScenarioShareUrl(
        { origin: 'https://hbgangcn1.github.io', pathname: '/wind-ops-demo/scenario-lab', hash: '' },
        token,
      ),
    ).toBe(`https://hbgangcn1.github.io/wind-ops-demo/scenario-lab?scenario=${token}`);
    expect(
      buildAbsoluteScenarioShareUrl(
        { origin: 'https://hbgangcn1.github.io', pathname: '/wind-ops-demo/', hash: '#summary' },
        token,
      ),
    ).toBe(`https://hbgangcn1.github.io/wind-ops-demo/?scenario=${token}#summary`);
  });

  test('scenarioShareToken equals the canonical codec token and encodes the preset short', () => {
    expect(scenarioShareToken(R1_R2)).toBe(tokenOf(R1_R2));
    const presetToken = scenarioShareToken(DEFAULT_PRESET);
    expect(presetToken).not.toBeNull();
    expect((presetToken as string).length).toBeLessThan(64);
    expect(decodeScenarioConfig(presetToken as string)).toEqual({ ok: true, config: DEFAULT_PRESET });
  });

  test('a share URL reproduces the same scenarioId and config', () => {
    const token = tokenOf(R1_R2);
    const url = buildScenarioShareUrl('/scenario-lab', token, '#summary');
    expect(url).toBe(`/scenario-lab?scenario=${token}#summary`);

    // The URL's query part decodes back to the config...
    const decoded = decodeScenarioConfig(readScenarioQueryParam(`?scenario=${token}`) as string);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.config).toEqual(R1_R2);

    // ...and mounting from it yields the same deterministic scenarioId.
    const applied = applyScenarioConfig(initialScenarioState(), R1_R2);
    const mounted = resolveMountScenarioState({ search: `?scenario=${token}`, storedValue: null });
    expect(mounted.mode).toBe('generated');
    expect(mounted.scenarioId).toBe(applied.state.scenarioId);
    expect(mounted.scenarioId).toBe(generateScenario(R1_R2).scenarioId);
  });

  test('a preset share link wins over storage and mounts the preset', () => {
    const mount = resolveMountScenario({
      search: `?scenario=${scenarioShareToken(DEFAULT_PRESET)}`,
      storedValue: canonicalJson(R1_WT05),
    });
    expect(mount.kind).toBe('preset');
  });
});

// ---------------------------------------------------------------------------
// scenario-repository — same shapes as the preset loader data
// ---------------------------------------------------------------------------

describe('scenario repository — same shapes as the preset loaders', () => {
  const bundle = generateScenario(R1_R2);
  const repo = createScenarioRepository(bundle);

  test('loadFleetOverview returns the preset FleetOverviewData shape', async () => {
    const data = await repo.loadFleetOverview();
    expect(Object.keys(data).sort()).toEqual(['events', 'summary', 'workOrders']);
    expect(data.summary).toBe(bundle.fleetSummary);
    expect(data.events).toBe(bundle.events);
    expect(data.workOrders).toBe(bundle.workOrders);
    validateFleetSummary(data.summary);
    expect(Object.keys(data.summary).sort()).toEqual(Object.keys(loadPresetJson('fleet-summary.json')).sort());
  });

  test('loadFleetSummary/loadDataCard/loadDemoScript pass the preset validators and key sets', async () => {
    const summary = await repo.loadFleetSummary();
    validateFleetSummary(summary);
    expect(Object.keys(summary).sort()).toEqual(Object.keys(loadPresetJson('fleet-summary.json')).sort());

    const dataCard = await repo.loadDataCard();
    validateDataCard(dataCard);
    expect(Object.keys(dataCard).sort()).toEqual(Object.keys(loadPresetJson('data-card.json')).sort());
    expect(dataCard.seed).toBe(77);
    expect(dataCard.injections).toHaveLength(2);

    const script = await repo.loadDemoScript();
    validateDemoScript(script);
    expect(Object.keys(script).sort()).toEqual(Object.keys(loadPresetJson('demo-script.json')).sort());
    expect(script.steps).toHaveLength(3);
  });

  test('loadEvents/loadAlarms/loadWorkOrders serve validated bundle data', async () => {
    const events = await repo.loadEvents();
    validateEvents(events);
    expect(events).toBe(bundle.events);

    const alarms = await repo.loadAlarms();
    validateAlarms(alarms);

    const orders = await repo.loadWorkOrders();
    validateWorkOrders(orders);
    expect(orders).toBe(bundle.workOrders);

    // Element shape parity with the shipped preset artifacts.
    const presetEvents = loadPresetJson('events.json') as unknown as Record<string, unknown>[];
    const presetOrders = loadPresetJson('work-orders.json') as unknown as Record<string, unknown>[];
    expect(events.length).toBeGreaterThan(0);
    expect(orders.length).toBeGreaterThan(0);
    expect(Object.keys(events[0]).sort()).toEqual(Object.keys(presetEvents[0]).sort());
    expect(Object.keys(orders[0]).sort()).toEqual(Object.keys(presetOrders[0]).sort());
  });

  test('loadTurbineDiagnosis filters scada/baseline by turbineId and matches the preset shape', async () => {
    const data = await repo.loadTurbineDiagnosis('WT-05');
    expect(Object.keys(data).sort()).toEqual(['alarms', 'baseline', 'calendar', 'events', 'scada', 'workOrders']);
    expect(data.scada.turbineId).toBe('WT-05');
    expect(data.baseline.turbineId).toBe('WT-05');
    validateScadaSeries(data.scada);
    validateBaselines([data.baseline]);
    validateCalendar(data.calendar);
    expect(data.events).toBe(bundle.events);
    expect(data.workOrders).toBe(bundle.workOrders);

    const other = await repo.loadTurbineDiagnosis('WT-06');
    expect(other.scada.turbineId).toBe('WT-06');
    expect(other.scada).not.toBe(data.scada);
    expect(other.baseline).not.toBe(data.baseline);
  });

  test('unknown turbines reject; missing baselines keep the preset loader message', async () => {
    let missingScada: unknown;
    try {
      await repo.loadTurbineDiagnosis('WT-99');
    } catch (caught) {
      missingScada = caught;
    }
    expect(missingScada).toBeInstanceOf(Error);
    expect((missingScada as Error).message).toContain('WT-99');

    const partial = { ...bundle, baselines: bundle.baselines.filter((b) => b.turbineId !== 'WT-05') };
    let missingBaseline: unknown;
    try {
      await createScenarioRepository(partial).loadTurbineDiagnosis('WT-05');
    } catch (caught) {
      missingBaseline = caught;
    }
    expect((missingBaseline as Error).message).toBe('WT-05 缺少基线数据，无法形成对照。');
  });
});

describe('scenario repository — zero-injection bundle', () => {
  test('loaders serve an empty but fully valid scenario', async () => {
    const empty = generateScenario(ZERO_INJECTION);
    const repo = createScenarioRepository(empty);
    const [events, alarms, orders, overview, script] = await Promise.all([
      repo.loadEvents(),
      repo.loadAlarms(),
      repo.loadWorkOrders(),
      repo.loadFleetOverview(),
      repo.loadDemoScript(),
    ]);
    expect(events).toEqual([]);
    expect(alarms).toEqual([]);
    expect(orders).toEqual([]);
    validateFleetSummary(overview.summary);
    expect(overview.summary.confirmedAnomalies).toBe(0);
    expect(overview.summary.convergenceFunnel).toEqual({ rawAlarms: 0, events: 0, nonBenign: 0, confirmed: 0 });
    expect(script.steps).toHaveLength(3);

    const diagnosis = await repo.loadTurbineDiagnosis('WT-01');
    validateScadaSeries(diagnosis.scada);
    validateBaselines([diagnosis.baseline]);
    expect(diagnosis.events).toEqual([]);
    expect(diagnosis.calendar).toEqual(empty.calendar);
  });
});

// ---------------------------------------------------------------------------
// Abort behavior
// ---------------------------------------------------------------------------

describe('scenario repository — abort behavior', () => {
  const bundle = generateScenario(R1_WT05);
  const repo = createScenarioRepository(bundle);

  test('an aborted signal rejects with an AbortError before serving data', async () => {
    const controller = new AbortController();
    controller.abort();
    let caught: unknown;
    try {
      await repo.loadEvents(controller.signal);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe('AbortError');
  });

  test('aborting right after the call is still respected (no stale resolution)', async () => {
    const controller = new AbortController();
    const pending = repo.loadFleetOverview(controller.signal);
    controller.abort();
    let caught: unknown;
    try {
      await pending;
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe('AbortError');
  });

  test('a live signal serves the bundle normally', async () => {
    const controller = new AbortController();
    const events = await repo.loadEvents(controller.signal);
    expect(events).toBe(bundle.events);
  });
});

// ---------------------------------------------------------------------------
// Full controller walkthrough (provider semantics, no DOM)
// ---------------------------------------------------------------------------

describe('scenario controller — end-to-end walkthrough', () => {
  test('mount -> apply -> reset transitions keep the invariants', () => {
    let state: ScenarioState = resolveMountScenarioState({
      search: `?scenario=${tokenOf(R1_WT05)}`,
      storedValue: null,
    });
    expect(state.mode).toBe('generated');

    // apply a different scenario
    const applied = applyScenarioConfig(state, R1_R2);
    state = applied.state;
    expect(state.mode).toBe('generated');
    expect(state.scenarioId).not.toBe(PRESET_SCENARIO_ID);

    // apply an invalid config: nothing swaps
    const failed = applyScenarioConfig(state, { version: 1, seed: 99, fleet: FLEET, injections: 'nope' });
    expect(failed.state.bundle).toBe(state.bundle);
    expect(failed.state.scenarioId).toBe(state.scenarioId);
    expect(failed.state.status).toBe('error');

    // reset: preset mode, clean flags
    const reset = resetScenarioToPreset();
    state = reset.state;
    expect(state.mode).toBe('preset');
    expect(state.scenarioId).toBe(PRESET_SCENARIO_ID);
    expect(state.bundle).toBeNull();
    expect(state.error).toBeNull();
    expect(state.notice).toBeNull();
    expect(state.status).toBe('ready');
  });
});
