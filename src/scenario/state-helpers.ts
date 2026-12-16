/**
 * state-helpers.ts — pure scenario-state controller (Todo 6).
 *
 * Everything ScenarioProvider (src/state/scenario.tsx) does around React —
 * localStorage access, the `?scenario=` query parameter, share URLs, mount
 * precedence and the apply/reset state machine — lives here as pure
 * functions so the acceptance semantics are testable without a DOM. No
 * React, no Node globals; storage and URL pieces are always passed in and
 * side effects (persist / clear storage / clear query) are returned as
 * declarative {@link ScenarioEffect}s the provider interprets.
 *
 * The state machine contract:
 *   apply    validate -> generate -> swap ONLY on success; a failure keeps
 *            the previous config/bundle/scenarioId/mode with the error set
 *            (no half-apply); only the config is persisted on success.
 *   reset    clear storage + drop `?scenario=` from the URL, mode preset.
 *   mount    `?scenario=` token wins over localStorage; an invalid token or
 *            stored config falls back to the preset with a visible message.
 */
import { validateScenarioConfig } from './config';
import type { ScenarioConfig, ScenarioFieldError } from './config';
import { canonicalJson, decodeScenarioConfig, encodeScenarioConfig } from './codec';
import { generateScenario } from './generate';
import type { ScenarioBundle, ScenarioMode } from './generate';
import { DEFAULT_PRESET } from './preset';

export type { ScenarioConfig } from './config';
export type { ScenarioMode };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * localStorage key holding the active scenario config. Only the config is
 * ever persisted — never work-order edits, false-positive flags, feedback
 * or any other page-local state.
 */
export const SCENARIO_STORAGE_KEY = 'windops.scenario.v1';

/** Stable scenario id (remount key) of the shipped preset dataset. */
export const PRESET_SCENARIO_ID = 'preset';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export type ScenarioStatus = 'idle' | 'generating' | 'ready' | 'error';

export interface ScenarioState {
  mode: ScenarioMode;
  config: ScenarioConfig;
  /** Stable remount key: 'preset' in preset mode, else the bundle hash. */
  scenarioId: string;
  status: ScenarioStatus;
  /** Last apply/generate failure; the active scenario is unaffected. */
  error: string | null;
  /** Visible fallback notice (invalid share token / stored config). */
  notice: string | null;
  lastDurationMs: number | null;
  bundle: ScenarioBundle | null;
}

export function initialScenarioState(): ScenarioState {
  return {
    mode: 'preset',
    config: DEFAULT_PRESET,
    scenarioId: PRESET_SCENARIO_ID,
    status: 'idle',
    error: null,
    notice: null,
    lastDurationMs: null,
    bundle: null,
  };
}

// ---------------------------------------------------------------------------
// Declarative side effects (interpreted by the provider)
// ---------------------------------------------------------------------------

export type ScenarioEffect =
  | { kind: 'persist'; config: ScenarioConfig }
  | { kind: 'clear-storage' }
  | { kind: 'clear-query' };

// ---------------------------------------------------------------------------
// localStorage (safe: never throws on malformed/quota/security errors)
// ---------------------------------------------------------------------------

/** Subset of Storage the helpers need; a plain object works in tests. */
export interface ScenarioStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Reads the stored raw value; null when absent, unavailable or blocked. */
export function readStoredScenarioValue(
  storage: ScenarioStorage | null | undefined,
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(SCENARIO_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Persists the config as canonical JSON (deterministic bytes for the same
 * config). Returns false when storage is unavailable or the write fails.
 */
export function writeStoredScenarioConfig(
  storage: ScenarioStorage | null | undefined,
  config: ScenarioConfig,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SCENARIO_STORAGE_KEY, canonicalJson(config));
    return true;
  } catch {
    return false;
  }
}

/** Removes the stored config; a blocked removal is ignored. */
export function clearStoredScenarioConfig(storage: ScenarioStorage | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(SCENARIO_STORAGE_KEY);
  } catch {
    // Security/quota errors must never crash the app.
  }
}

// ---------------------------------------------------------------------------
// ?scenario= query parameter
// ---------------------------------------------------------------------------

/** The `?scenario=` share token from a URL search string; null when absent/empty. */
export function readScenarioQueryParam(search: string): string | null {
  const value = new URLSearchParams(search).get('scenario');
  return value === null || value === '' ? null : value;
}

/** The search string without `scenario=`; other params (e.g. `demo=1`) survive. */
export function removeScenarioQueryParam(search: string): string {
  const params = new URLSearchParams(search);
  params.delete('scenario');
  const next = params.toString();
  return next === '' ? '' : `?${next}`;
}

// ---------------------------------------------------------------------------
// Share URL
// ---------------------------------------------------------------------------

/**
 * Relative share URL for a token: `<pathname>?scenario=<token>` with the
 * hash preserved when given. The token is unpadded base64url, so it never
 * needs percent-encoding.
 */
export function buildScenarioShareUrl(pathname: string, token: string, hash = ''): string {
  const suffix = hash === '' ? '' : hash.startsWith('#') ? hash : `#${hash}`;
  return `${pathname}?scenario=${token}${suffix}`;
}

export type ScenarioShareLocation = { origin: string; pathname: string; hash: string };

/**
 * Absolute share URL from the browser's real location. Router locations omit
 * the deployment basename (e.g. `/wind-ops-demo/`), so callers must pass
 * `window.location` rather than `useLocation()`.
 */
export function buildAbsoluteScenarioShareUrl(location: ScenarioShareLocation, token: string): string {
  return `${location.origin}${buildScenarioShareUrl(location.pathname, token, location.hash)}`;
}

/** Share token of a validated config; null when invalid or over the length cap. */
export function scenarioShareToken(config: ScenarioConfig): string | null {
  const encoded = encodeScenarioConfig(config);
  return encoded.ok ? encoded.token : null;
}

// ---------------------------------------------------------------------------
// Mount precedence (?scenario= wins over localStorage)
// ---------------------------------------------------------------------------

export type ScenarioMountSource = 'none' | 'query' | 'storage';

export type ScenarioMount =
  | { kind: 'preset'; source: ScenarioMountSource }
  | { kind: 'generated'; source: Exclude<ScenarioMountSource, 'none'>; config: ScenarioConfig }
  | { kind: 'fallback'; source: Exclude<ScenarioMountSource, 'none'>; message: string };

export interface ScenarioMountInput {
  /** URL search string, e.g. '?scenario=<token>'. */
  search: string;
  /** Raw stored value from {@link readStoredScenarioValue}; null when absent. */
  storedValue: string | null;
}

function firstErrorMessage(errors: ScenarioFieldError[]): string {
  const first = errors[0];
  if (!first) return '配置无效';
  return first.path === '' ? first.message : `${first.path}：${first.message}`;
}

/**
 * Mount resolution, decode/validate only (no generation):
 * a `?scenario=` token wins over localStorage; a valid token or stored
 * config resolves to `generated`; anything invalid falls back to the preset
 * with a visible message; a stored preset config is simply the preset.
 */
export function resolveMountScenario(input: ScenarioMountInput): ScenarioMount {
  const token = readScenarioQueryParam(input.search);
  if (token !== null) {
    const decoded = decodeScenarioConfig(token);
    if (decoded.ok) {
      return 'preset' in decoded.config
        ? { kind: 'preset', source: 'query' }
        : { kind: 'generated', source: 'query', config: decoded.config };
    }
    return {
      kind: 'fallback',
      source: 'query',
      message: `分享链接中的场景参数无效（${decoded.error.message}），已回退到预置场景。`,
    };
  }

  if (input.storedValue !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.storedValue);
    } catch {
      return {
        kind: 'fallback',
        source: 'storage',
        message: '本地保存的场景配置不是有效的 JSON，已回退到预置场景。',
      };
    }
    const validation = validateScenarioConfig(parsed);
    if (validation.ok) {
      return 'preset' in validation.config
        ? { kind: 'preset', source: 'storage' }
        : { kind: 'generated', source: 'storage', config: validation.config };
    }
    return {
      kind: 'fallback',
      source: 'storage',
      message: `本地保存的场景配置无效（${firstErrorMessage(validation.errors)}），已回退到预置场景。`,
    };
  }

  return { kind: 'preset', source: 'none' };
}

/**
 * The provider's initial state: mount resolution (query token wins, then
 * localStorage, then preset) plus in-memory generation for a custom config.
 * Synchronous and side-effect free. A config that decodes but fails to
 * generate falls back to the preset with a visible message (no crash).
 */
export function resolveMountScenarioState(input: ScenarioMountInput): ScenarioState {
  const mount = resolveMountScenario(input);

  if (mount.kind === 'generated') {
    try {
      const bundle = generateScenario(mount.config);
      return {
        mode: 'generated',
        config: bundle.config,
        scenarioId: bundle.scenarioId,
        status: 'ready',
        error: null,
        notice: null,
        lastDurationMs: bundle.durationMs,
        bundle,
      };
    } catch (caught) {
      return {
        ...initialScenarioState(),
        status: 'ready',
        notice: `场景生成失败（${errorMessage(caught)}），已回退到预置场景。`,
      };
    }
  }

  const base: ScenarioState = { ...initialScenarioState(), status: 'ready' };
  return mount.kind === 'fallback' ? { ...base, notice: mount.message } : base;
}

// ---------------------------------------------------------------------------
// apply (validate -> generate -> swap only on success)
// ---------------------------------------------------------------------------

export interface ScenarioApplyPlan {
  /** State to paint while generating; the previous scenario stays active. */
  staging: ScenarioState;
  /** The validated config the commit step will generate. */
  config: ScenarioConfig;
}

export type ScenarioApplyStaged =
  | { staged: false; state: ScenarioState }
  | { staged: true; plan: ScenarioApplyPlan };

/**
 * Phase 1 of apply: validate. An invalid config never reaches generation —
 * the previous config/bundle/scenarioId/mode stay untouched and the error
 * names the offending field. A valid config stages `status: 'generating'`
 * while the previous scenario remains fully active.
 */
export function planScenarioApply(state: ScenarioState, input: unknown): ScenarioApplyStaged {
  const validation = validateScenarioConfig(input);
  if (!validation.ok) {
    const suffix =
      validation.errors.length > 1 ? `（共 ${validation.errors.length} 处问题）` : '';
    return {
      staged: false,
      state: {
        ...state,
        status: 'error',
        error: `场景配置无效：${firstErrorMessage(validation.errors)}${suffix}`,
      },
    };
  }
  return {
    staged: true,
    plan: {
      staging: { ...state, status: 'generating', error: null, notice: null },
      config: validation.config,
    },
  };
}

export interface ScenarioApplyCommit {
  state: ScenarioState;
  /** Config to persist; null means nothing is written (failures never persist). */
  persist: ScenarioConfig | null;
}

/**
 * Phase 2 of apply: generate, then swap ONLY on success. A generation
 * failure keeps the previous config/bundle/scenarioId/mode with the error
 * set — no half-applied scenario. On success only the config is persisted
 * (never work-order edits, flags or feedback).
 */
export function commitScenarioApply(
  previous: ScenarioState,
  config: ScenarioConfig,
): ScenarioApplyCommit {
  if ('preset' in config) {
    // Applying the preset config is a mode switch back to the preset
    // dataset; no bundle is needed because preset loaders fetch public/data.
    return {
      state: {
        mode: 'preset',
        config,
        scenarioId: PRESET_SCENARIO_ID,
        status: 'ready',
        error: null,
        notice: null,
        lastDurationMs: null,
        bundle: null,
      },
      persist: config,
    };
  }

  try {
    const bundle = generateScenario(config);
    return {
      state: {
        mode: 'generated',
        config: bundle.config,
        scenarioId: bundle.scenarioId,
        status: 'ready',
        error: null,
        notice: null,
        lastDurationMs: bundle.durationMs,
        bundle,
      },
      persist: config,
    };
  } catch (caught) {
    return {
      state: {
        ...previous,
        status: 'error',
        error: `场景生成失败：${errorMessage(caught)}`,
      },
      persist: null,
    };
  }
}

/** Full apply in one step (plan + commit); the provider splits it for the visible generating state. */
export function applyScenarioConfig(
  state: ScenarioState,
  input: unknown,
): { state: ScenarioState; persist: ScenarioConfig | null } {
  const staged = planScenarioApply(state, input);
  if (!staged.staged) return { state: staged.state, persist: null };
  return commitScenarioApply(staged.plan.staging, staged.plan.config);
}

// ---------------------------------------------------------------------------
// reset
// ---------------------------------------------------------------------------

export interface ScenarioReset {
  state: ScenarioState;
  effects: ScenarioEffect[];
}

/**
 * Reset to the preset: clear the stored config, drop `?scenario=` from the
 * URL (other params survive) and return to preset mode. The scenario id
 * change ('preset') remounts the routed pages, resetting page-local state.
 */
export function resetScenarioToPreset(): ScenarioReset {
  return {
    state: { ...initialScenarioState(), status: 'ready' },
    effects: [{ kind: 'clear-storage' }, { kind: 'clear-query' }],
  };
}

// ---------------------------------------------------------------------------
// Internal
// ---------------------------------------------------------------------------

function errorMessage(caught: unknown): string {
  if (caught instanceof Error) return caught.message;
  return String(caught);
}
