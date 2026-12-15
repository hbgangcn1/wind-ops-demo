/**
 * injection-draft.ts — editor helpers for the scenario lab form.
 *
 * The lab edits a plain `Injection[]` draft (the same discriminated union the
 * config schema uses), so every row is typed without casts and the applied
 * config is exactly what the editor shows. New rows get deterministic
 * `inj-lab-N` ids so a config built in one session reproduces the same share
 * token; prefilled rows keep the ids of the config they came from.
 */
import { TURBINE_IDS } from "@/scenario"
import type {
  CustomScenarioConfig,
  Injection,
  InjectionArchetype,
  ScenarioConfig,
  ScenarioWindow,
  TurbineId,
} from "@/scenario"

/** Editor labels for the nine archetypes (codes stay visible for diagnostics). */
export const ARCHETYPE_OPTIONS: ReadonlyArray<{ value: InjectionArchetype; label: string }> = [
  { value: "R1", label: "R1 · 油温与振动异常" },
  { value: "R2", label: "R2 · 桨距不对称异常" },
  { value: "R3", label: "R3 · 风向标偏置异常" },
  { value: "R4", label: "R4 · 功率缺口异常" },
  { value: "DQ1", label: "DQ1 · 风向标冻结" },
  { value: "DQ2", label: "DQ2 · 遥测数据中断" },
  { value: "XC1", label: "XC1 · 电网限功率" },
  { value: "MN1", label: "MN1 · 计划维护窗口" },
  { value: "BEN1", label: "BEN1 · 良性对照工况" },
]

export function archetypeLabel(archetype: InjectionArchetype): string {
  return ARCHETYPE_OPTIONS.find((option) => option.value === archetype)?.label ?? archetype
}

/** Default window for a new row: two full days, valid for every archetype. */
const DEFAULT_WINDOW: ScenarioWindow = { startDay: 5, startHour: 0, endDay: 7, endHour: 0 }

let draftCounter = 0

function nextDraftId(): string {
  draftCounter += 1
  return `inj-lab-${draftCounter}`
}

/**
 * Builds an injection of the given archetype with in-band default magnitudes
 * (band midpoints), so a freshly added row passes validation unchanged.
 */
export function makeInjection(
  id: string,
  turbineId: TurbineId,
  window: ScenarioWindow,
  archetype: InjectionArchetype,
): Injection {
  switch (archetype) {
    case "R1":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { oilResidualC: 11, vibAddMmS: 2 },
      }
    case "R2":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { asymDeg: 3.3, pmcRatio: 2.5 },
      }
    case "R3":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { biasDeg: 13, spikeDeg: 26 },
      }
    case "R4":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { deficitPct: -20 },
      }
    case "DQ1":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { frozenWdDeg: 180, nacelleOffsetDeg: 25 },
      }
    case "DQ2":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { gapLengths: [10, 10] },
      }
    case "XC1":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { capFraction: 0.6 },
      }
    case "MN1":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: {},
      }
    case "BEN1":
      return {
        id,
        turbineId,
        window: { ...window },
        archetype,
        magnitude: { recipe: "A1" },
      }
  }
}

/** A new R1 row ready to edit. */
export function newDraft(): Injection {
  return makeInjection(nextDraftId(), TURBINE_IDS[0], DEFAULT_WINDOW, "R1")
}

/** Same row, switched to another archetype with that archetype's defaults. */
export function withArchetype(source: Injection, archetype: InjectionArchetype): Injection {
  return makeInjection(source.id, source.turbineId, source.window, archetype)
}

/** Deep-enough copy of an injection (window object + DQ2 gap array). */
export function cloneInjection(injection: Injection): Injection {
  if (injection.archetype === "DQ2") {
    return {
      ...injection,
      window: { ...injection.window },
      magnitude: { gapLengths: [...injection.magnitude.gapLengths] },
    }
  }
  return { ...injection, window: { ...injection.window } }
}

/** The custom config of the active scenario, or null in preset mode. */
export function activeCustomConfig(config: ScenarioConfig): CustomScenarioConfig | null {
  return "preset" in config ? null : config
}

/** "D5 00:00 → D7 00:00" for the diagnostics table. */
export function formatWindow(window: ScenarioWindow): string {
  return `D${window.startDay} ${formatWindowHour(window.startHour)} → D${window.endDay} ${formatWindowHour(window.endHour)}`
}

function formatWindowHour(hour: number): string {
  const h = Math.floor(hour)
  const m = Math.round((hour - h) * 60)
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}
