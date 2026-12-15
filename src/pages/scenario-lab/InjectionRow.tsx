/**
 * InjectionRow.tsx — one fault-injection editor row for the scenario lab.
 *
 * Fields follow the app form precedent (WorkOrderForm): native selects, Input
 * controls, 13px labels with 12px muted help, alarm-red invalid state via
 * aria-invalid. Magnitude inputs render per archetype from the config bands;
 * field-level validation errors from validateScenarioConfig are keyed by the
 * engine's dotted paths (`injections[i].window`, `injections[i].magnitude.…`).
 */
import { useEffect, useId, useRef, useState } from "react"
import { Trash2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { BEN1_RECIPES, TURBINE_IDS, WINDOW_BOUNDS } from "@/scenario"
import type { Ben1Recipe, Injection, InjectionArchetype, TurbineId } from "@/scenario"
import { ARCHETYPE_OPTIONS, withArchetype } from "./injection-draft"

const selectClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"

type NumberFieldProps = {
  label: string
  value: number
  onValueChange: (value: number) => void
  step?: number
  min?: number
  max?: number
  unit?: string
  help?: string
  error?: string
}

function NumberField({ label, value, onValueChange, step, min, max, unit, help, error }: NumberFieldProps) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
        {unit ? <span className="ml-1 text-xs font-normal text-muted-foreground">({unit})</span> : null}
      </label>
      <Input
        id={id}
        type="number"
        value={value}
        step={step}
        min={min}
        max={max}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
        onChange={(event) => {
          const parsed = Number(event.target.value)
          onValueChange(Number.isFinite(parsed) ? parsed : 0)
        }}
      />
      {error ? (
        <p id={`${id}-error`} className="m-0 text-xs text-destructive" role="alert">{error}</p>
      ) : help ? (
        <p id={`${id}-help`} className="m-0 text-xs text-muted-foreground">{help}</p>
      ) : null}
    </div>
  )
}

type SelectFieldProps = {
  label: string
  value: string
  options: ReadonlyArray<{ value: string; label: string }>
  onSelect: (value: string) => void
  help?: string
  error?: string
}

function SelectField({ label, value, options, onSelect, help, error }: SelectFieldProps) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-foreground">{label}</label>
      <select
        id={id}
        value={value}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
        className={selectClass}
        onChange={(event) => onSelect(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      {error ? (
        <p id={`${id}-error`} className="m-0 text-xs text-destructive" role="alert">{error}</p>
      ) : help ? (
        <p id={`${id}-help`} className="m-0 text-xs text-muted-foreground">{help}</p>
      ) : null}
    </div>
  )
}

type Dq2GapFieldProps = {
  draft: Extract<Injection, { archetype: "DQ2" }>
  onChange: (next: Injection) => void
  error?: string
}

/**
 * DQ2 gaps are edited as free comma-separated text, so the input keeps its own
 * text state while focused and resyncs from the draft on blur or external
 * change (random fill, prefill) — a fully derived value would swallow the
 * commas the user is still typing.
 */
function Dq2GapField({ draft, onChange, error }: Dq2GapFieldProps) {
  const id = useId()
  const [text, setText] = useState(() => draft.magnitude.gapLengths.join(", "))
  const focusedRef = useRef(false)

  useEffect(() => {
    if (focusedRef.current) return
    setText(draft.magnitude.gapLengths.join(", "))
  }, [draft.magnitude.gapLengths])

  return (
    <div className="col-span-2 flex min-w-0 flex-col gap-2 sm:col-span-3 lg:col-span-2">
      <label htmlFor={id} className="text-sm font-medium text-foreground">缺失段长度</label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        value={text}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error ? `${id}-error` : `${id}-help`}
        onFocus={() => {
          focusedRef.current = true
        }}
        onBlur={() => {
          focusedRef.current = false
          setText(draft.magnitude.gapLengths.join(", "))
        }}
        onChange={(event) => {
          const next = event.target.value
          setText(next)
          const gaps = next
            .split(",")
            .map((part) => Number(part.trim()))
            .filter((value) => Number.isFinite(value))
          onChange({ ...draft, magnitude: { gapLengths: gaps } })
        }}
      />
      {error ? (
        <p id={`${id}-error`} className="m-0 text-xs text-destructive" role="alert">{error}</p>
      ) : (
        <p id={`${id}-help`} className="m-0 text-xs text-muted-foreground">逗号分隔，每段 6–20 个间隔，共 2–5 段</p>
      )}
    </div>
  )
}

type MagnitudeFieldsProps = {
  draft: Injection
  onChange: (next: Injection) => void
  fieldError: (suffix: string) => string | undefined
  gapError?: string
}

function MagnitudeFields({ draft, onChange, fieldError, gapError }: MagnitudeFieldsProps) {
  switch (draft.archetype) {
    case "R1":
      return (
        <>
          <NumberField
            label="油温残差" unit="°C" step={0.1} value={draft.magnitude.oilResidualC} help="10–12"
            error={fieldError("magnitude.oilResidualC")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, oilResidualC: value } })}
          />
          <NumberField
            label="振动增量" unit="mm/s" step={0.1} value={draft.magnitude.vibAddMmS} help="1.5–3"
            error={fieldError("magnitude.vibAddMmS")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, vibAddMmS: value } })}
          />
        </>
      )
    case "R2":
      return (
        <>
          <NumberField
            label="桨距不对称" unit="°" step={0.1} value={draft.magnitude.asymDeg} help="2.6–4"
            error={fieldError("magnitude.asymDeg")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, asymDeg: value } })}
          />
          <NumberField
            label="PMC 比值" step={0.1} value={draft.magnitude.pmcRatio} help="2–3"
            error={fieldError("magnitude.pmcRatio")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, pmcRatio: value } })}
          />
        </>
      )
    case "R3":
      return (
        <>
          <NumberField
            label="风向偏置" unit="°" step={0.1} value={draft.magnitude.biasDeg} help="11–15"
            error={fieldError("magnitude.biasDeg")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, biasDeg: value } })}
          />
          <NumberField
            label="风向尖峰" unit="°" step={0.1} value={draft.magnitude.spikeDeg} help="22–30"
            error={fieldError("magnitude.spikeDeg")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, spikeDeg: value } })}
          />
        </>
      )
    case "R4":
      return (
        <NumberField
          label="功率缺口" unit="%" step={0.1} value={draft.magnitude.deficitPct} help="-28 至 -12（负值为欠发）"
          error={fieldError("magnitude.deficitPct")}
          onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, deficitPct: value } })}
        />
      )
    case "DQ1":
      return (
        <>
          <NumberField
            label="冻结风向" unit="°" step={1} value={draft.magnitude.frozenWdDeg} help="0–359"
            error={fieldError("magnitude.frozenWdDeg")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, frozenWdDeg: value } })}
          />
          <NumberField
            label="机舱位置偏移" unit="°" step={1} value={draft.magnitude.nacelleOffsetDeg} help="21–30"
            error={fieldError("magnitude.nacelleOffsetDeg")}
            onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, nacelleOffsetDeg: value } })}
          />
        </>
      )
    case "DQ2":
      return <Dq2GapField draft={draft} onChange={onChange} error={gapError} />
    case "XC1":
      return (
        <NumberField
          label="限电比例" step={0.01} min={0} max={1} value={draft.magnitude.capFraction} help="0.55–0.68"
          error={fieldError("magnitude.capFraction")}
          onValueChange={(value) => onChange({ ...draft, magnitude: { ...draft.magnitude, capFraction: value } })}
        />
      )
    case "MN1":
      return (
        <p className="m-0 col-span-2 self-center text-xs text-muted-foreground">
          无幅度参数：维护窗口本身即场景。
        </p>
      )
    case "BEN1":
      return (
        <SelectField
          label="工况配方" value={draft.magnitude.recipe} help="预置良性对照模板"
          options={BEN1_RECIPES.map((recipe) => ({ value: recipe, label: `配方 ${recipe}` }))}
          onSelect={(value) => onChange({ ...draft, magnitude: { recipe: value as Ben1Recipe } })}
        />
      )
  }
}

type InjectionRowProps = {
  draft: Injection
  index: number
  errors: Record<string, string>
  onChange: (next: Injection) => void
  onRemove: () => void
}

export function InjectionRow({ draft, index, errors, onChange, onRemove }: InjectionRowProps) {
  const prefix = `injections[${index}]`
  const fieldError = (suffix: string) => errors[`${prefix}.${suffix}`]
  const windowError = errors[`${prefix}.window`]
  const gapError = Object.entries(errors).find(([path]) =>
    path.startsWith(`${prefix}.magnitude.gapLengths`),
  )?.[1]

  return (
    <li className="min-w-0 rounded-lg border border-border bg-background p-4" data-testid="injection-row">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-mono text-xs font-semibold text-primary">
          注入 {index + 1} · {draft.id}
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={`移除注入 ${index + 1}`}
          data-testid="remove-injection"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 grid min-w-0 grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
        <SelectField
          label="故障原型" value={draft.archetype} options={ARCHETYPE_OPTIONS}
          onSelect={(value) => onChange(withArchetype(draft, value as InjectionArchetype))}
        />
        <SelectField
          label="机组" value={draft.turbineId}
          options={TURBINE_IDS.map((id) => ({ value: id, label: id }))}
          onSelect={(value) => onChange({ ...draft, turbineId: value as TurbineId })}
        />
        <NumberField
          label="开始日" step={1} min={WINDOW_BOUNDS.dayMin} max={WINDOW_BOUNDS.dayMax}
          value={draft.window.startDay} help="1–30"
          error={fieldError("window.startDay")}
          onValueChange={(value) => onChange({ ...draft, window: { ...draft.window, startDay: value } })}
        />
        <NumberField
          label="开始时" step={1} min={WINDOW_BOUNDS.hourMin} max={WINDOW_BOUNDS.hourMax}
          value={draft.window.startHour} help="0–23"
          error={fieldError("window.startHour")}
          onValueChange={(value) => onChange({ ...draft, window: { ...draft.window, startHour: value } })}
        />
        <NumberField
          label="结束日" step={1} min={WINDOW_BOUNDS.dayMin} max={WINDOW_BOUNDS.dayMax}
          value={draft.window.endDay} help="1–30"
          error={fieldError("window.endDay")}
          onValueChange={(value) => onChange({ ...draft, window: { ...draft.window, endDay: value } })}
        />
        <NumberField
          label="结束时" step={1} min={WINDOW_BOUNDS.hourMin} max={WINDOW_BOUNDS.hourMax}
          value={draft.window.endHour} help="0–23（不含）"
          error={fieldError("window.endHour")}
          onValueChange={(value) => onChange({ ...draft, window: { ...draft.window, endHour: value } })}
        />
        <MagnitudeFields draft={draft} onChange={onChange} fieldError={fieldError} gapError={gapError} />
      </div>

      {windowError ? (
        <p className="m-0 mt-3 text-xs text-destructive" role="alert">{windowError}</p>
      ) : null}
    </li>
  )
}
