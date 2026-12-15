/**
 * scenario.tsx — ScenarioProvider: the app-wide scenario state (Todo 6).
 *
 * On mount a `?scenario=` share token wins, else the config persisted in
 * localStorage (`windops.scenario.v1`), else the shipped preset. A valid
 * config is generated in memory (synchronously, via generateScenario) and
 * pages read data through `loaders`, which delegate to the preset
 * `@/data/repository` fetchers in preset mode and serve the generated
 * bundle otherwise — no fetch for generated data, no server calls, and no
 * work-order edits / false-positive flags / feedback ever persisted (only
 * the config is). All transitions run through the pure controller in
 * `@/scenario/state-helpers`; this file only interprets its declarative
 * effects (localStorage / URL).
 *
 * StrictMode-safe: mount resolution is a pure useState initializer (no side
 * effects, idempotent) and the deferred apply generation is cancelled on
 * unmount.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  loadDataCard,
  loadDemoScript,
  loadEvents,
  loadFleetOverview,
  loadFleetSummary,
  loadAlarms,
  loadTurbineDiagnosis,
  loadWorkOrders,
} from '@/data/repository';
import { createScenarioRepository } from '@/data/scenario-repository';
import type { ScenarioLoaders } from '@/data/scenario-repository';
import type { ScenarioBundle } from '@/scenario/generate';
import {
  buildScenarioShareUrl,
  clearStoredScenarioConfig,
  commitScenarioApply,
  planScenarioApply,
  readStoredScenarioValue,
  removeScenarioQueryParam,
  resetScenarioToPreset,
  resolveMountScenarioState,
  scenarioShareToken,
  writeStoredScenarioConfig,
} from '@/scenario/state-helpers';
import type {
  ScenarioConfig,
  ScenarioEffect,
  ScenarioMode,
  ScenarioState,
  ScenarioStatus,
} from '@/scenario/state-helpers';

/** Preset-mode loaders: the untouched public/data fetchers. */
const presetLoaders: ScenarioLoaders = {
  loadFleetSummary,
  loadEvents,
  loadWorkOrders,
  loadDataCard,
  loadDemoScript,
  loadAlarms,
  loadFleetOverview,
  loadTurbineDiagnosis,
};

export interface ScenarioContextValue {
  mode: ScenarioMode;
  config: ScenarioConfig;
  bundle: ScenarioBundle | null;
  /** Stable remount key: 'preset' in preset mode, else the bundle's hash id. */
  scenarioId: string;
  status: ScenarioStatus;
  error: string | null;
  /** Visible fallback notice for an invalid share token / stored config on mount. */
  notice: string | null;
  lastDurationMs: number | null;
  /** Share link for the active config; null when the token cannot be built. */
  shareUrl: string | null;
  /** validate -> generate -> swap only on success; keeps the previous scenario on failure. */
  apply: (config: unknown) => void;
  /** Back to the shipped preset: clears storage and the ?scenario= query. */
  resetToPreset: () => void;
  /** Same loader contract as @/data/repository for the active scenario. */
  loaders: ScenarioLoaders;
}

const ScenarioContext = createContext<ScenarioContextValue | null>(null);

export function ScenarioProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  // Mount resolution is synchronous (query token wins, then localStorage,
  // then preset). StrictMode double-invokes the initializer; it is pure, so
  // both runs resolve to the same scenario.
  const [state, setState] = useState<ScenarioState>(() =>
    resolveMountScenarioState({
      search: location.search,
      storedValue: readStoredScenarioValue(window.localStorage),
    }),
  );
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  });

  // The deferred generation of a staged apply (visible 'generating' state).
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (pendingTimer.current !== null) clearTimeout(pendingTimer.current);
    };
  }, []);

  const applyEffect = useCallback(
    (effect: ScenarioEffect) => {
      if (effect.kind === 'persist') {
        writeStoredScenarioConfig(window.localStorage, effect.config);
        return;
      }
      if (effect.kind === 'clear-storage') {
        clearStoredScenarioConfig(window.localStorage);
        return;
      }
      // clear-query: drop ?scenario=, keep other params (e.g. ?demo=1).
      const nextSearch = removeScenarioQueryParam(location.search);
      if (nextSearch === location.search) return;
      navigate({ pathname: location.pathname, search: nextSearch }, { replace: true });
    },
    [location.pathname, location.search, navigate],
  );

  const apply = useCallback((input: unknown) => {
    const staged = planScenarioApply(stateRef.current, input);
    if (!staged.staged) {
      // Invalid config: no generation, previous scenario untouched.
      setState(staged.state);
      return;
    }
    // Paint the visible generating state first, then run the synchronous
    // generation off the paint path (it blocks the main thread briefly).
    setState(staged.plan.staging);
    if (pendingTimer.current !== null) clearTimeout(pendingTimer.current);
    pendingTimer.current = setTimeout(() => {
      pendingTimer.current = null;
      const commit = commitScenarioApply(stateRef.current, staged.plan.config);
      setState(commit.state);
      if (commit.persist !== null) {
        writeStoredScenarioConfig(window.localStorage, commit.persist);
      }
    }, 0);
  }, []);

  const resetToPreset = useCallback(() => {
    if (pendingTimer.current !== null) {
      clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
    }
    const reset = resetScenarioToPreset();
    setState(reset.state);
    for (const effect of reset.effects) applyEffect(effect);
  }, [applyEffect]);

  const loaders = useMemo<ScenarioLoaders>(() => {
    if (state.mode === 'generated' && state.bundle !== null) {
      return createScenarioRepository(state.bundle);
    }
    return presetLoaders;
  }, [state.mode, state.bundle]);

  const shareUrl = useMemo(() => {
    const token = scenarioShareToken(state.config);
    if (token === null) return null;
    return `${window.location.origin}${buildScenarioShareUrl(
      location.pathname,
      token,
      location.hash,
    )}`;
  }, [state.config, location.pathname, location.hash]);

  const value = useMemo<ScenarioContextValue>(
    () => ({
      mode: state.mode,
      config: state.config,
      bundle: state.bundle,
      scenarioId: state.scenarioId,
      status: state.status,
      error: state.error,
      notice: state.notice,
      lastDurationMs: state.lastDurationMs,
      shareUrl,
      apply,
      resetToPreset,
      loaders,
    }),
    [apply, loaders, resetToPreset, shareUrl, state],
  );

  return <ScenarioContext.Provider value={value}>{children}</ScenarioContext.Provider>;
}

export function useScenario(): ScenarioContextValue {
  const context = useContext(ScenarioContext);
  if (!context) throw new Error('useScenario 必须在 ScenarioProvider 内使用。');
  return context;
}
