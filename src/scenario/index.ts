/**
 * index.ts — public scenario API barrel (browser-safe, no Node imports).
 *
 * Exposes the config contract (types + validation), the share codec, the
 * generateScenario orchestrator and its bundle contract, the randomizer, and
 * the diagnostics/narrative/evidence helpers.
 */
export * from './config';
export * from './codec';
export * from './generate';
export * from './diagnostics';
export * from './narrative';
export * from './evidence';
export { randomScenarioConfig } from './random';
export { DEFAULT_PRESET, PRESET_SEED } from './preset';
