/**
 * ScenarioLabPage.tsx — the /scenario-lab authoring surface (Todo 7).
 *
 * One page, three jobs: show which scenario is active (preset vs custom, with
 * 恢复预置), edit a config (seed + injection rows with field-level validation
 * from validateScenarioConfig), and apply it through ScenarioProvider.apply —
 * a staged apply that keeps the previous scenario until generation succeeds.
 * Everything runs in the browser; the data is synthetic, generated copy comes
 * from rule templates, and the page says both.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Clipboard,
  FlaskConical,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  TriangleAlert,
} from "lucide-react"
import { toast } from "sonner"
import { EmptyState, SectionCard, StatusBadge } from "@/components/common"
import { PageHeader } from "@/components/layout/PageHeader"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Toaster } from "@/components/ui/sonner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useScenario } from "@/state/scenario"
import {
  FLEET_FIXED,
  MAX_INJECTIONS,
  SCENARIO_VERSION,
  SEED_MAX,
  randomScenarioConfig,
  validateScenarioConfig,
} from "@/scenario"
import type { CustomScenarioConfig, Injection, ScenarioFieldError } from "@/scenario"
import { InjectionRow } from "./InjectionRow"
import {
  activeCustomConfig,
  archetypeLabel,
  cloneInjection,
  formatWindow,
  newDraft,
} from "./injection-draft"

function randomSeed(): number {
  return Math.floor(Math.random() * (SEED_MAX + 1))
}

function errorsToMap(errors: ScenarioFieldError[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const fieldError of errors) map[fieldError.path] = fieldError.message
  return map
}

/** Fixed fleet prose for the config card (values come from FLEET_FIXED). */
const FLEET_NOTE = `机队固定为 ${FLEET_FIXED.turbines} 台风机 × ${FLEET_FIXED.days} 天 × ${FLEET_FIXED.intervalMin} 分钟采样；数据在浏览器内合成，不读取真实 SCADA，也不修改规则阈值。`

export function ScenarioLabPage() {
  const { mode, config, bundle, status, error, shareUrl, apply, resetToPreset } = useScenario()

  // The form is a local draft. It starts from the active custom config when one
  // is already running (?scenario= / localStorage), else from an empty editor.
  const [seedText, setSeedText] = useState(() => {
    const custom = activeCustomConfig(config)
    return custom ? String(custom.seed) : String(randomSeed())
  })
  const [drafts, setDrafts] = useState<Injection[]>(() => {
    const custom = activeCustomConfig(config)
    return custom ? custom.injections.map(cloneInjection) : []
  })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const isPreset = mode === "preset"
  const customConfig = activeCustomConfig(config)
  const generating = status === "generating"
  const pendingToast = useRef(false)

  // Any edit clears the previous validation result; the next apply re-validates.
  const addDraft = useCallback(() => {
    setFieldErrors({})
    setDrafts((prev) => (prev.length >= MAX_INJECTIONS ? prev : [...prev, newDraft()]))
  }, [])

  const removeDraft = useCallback((id: string) => {
    setFieldErrors({})
    setDrafts((prev) => prev.filter((draft) => draft.id !== id))
  }, [])

  const updateDraft = useCallback((id: string, next: Injection) => {
    setFieldErrors({})
    setDrafts((prev) => prev.map((draft) => (draft.id === id ? next : draft)))
  }, [])

  const randomizeSeed = useCallback(() => {
    setFieldErrors({})
    setSeedText(String(randomSeed()))
  }, [])

  const randomizeAll = useCallback(() => {
    const seed = randomSeed()
    const randomConfig = randomScenarioConfig(seed)
    setFieldErrors({})
    setSeedText(String(seed))
    setDrafts(randomConfig.injections.map(cloneInjection))
    toast.info("已生成随机场景", {
      description: `种子 ${seed}，${randomConfig.injections.length} 条注入；点击“生成并应用”生效。`,
    })
  }, [])

  const handleApply = useCallback(() => {
    const candidate: CustomScenarioConfig = {
      version: SCENARIO_VERSION,
      seed: seedText.trim() === "" ? Number.NaN : Number(seedText),
      fleet: FLEET_FIXED,
      injections: drafts.map(cloneInjection),
    }
    const validation = validateScenarioConfig(candidate)
    if (!validation.ok) {
      setFieldErrors(errorsToMap(validation.errors))
      toast.error("场景配置无效", {
        description: `共 ${validation.errors.length} 处问题，已标注在对应字段；当前场景未变更。`,
      })
      return
    }
    setFieldErrors({})
    pendingToast.current = true
    // Staged apply: the provider re-validates, paints 'generating', then swaps
    // only on success — a failure keeps the previous scenario (no half-apply).
    apply(candidate)
  }, [seedText, drafts, apply])

  // Apply outcome → toast. The provider sets `error` and keeps the previous
  // scenario on failure, so this only reports; the dataset never half-swaps.
  useEffect(() => {
    if (!pendingToast.current || status === "generating") return
    pendingToast.current = false
    if (error) {
      toast.error("场景生成失败", { description: `${error} 当前页面仍显示原场景。` })
    } else {
      toast.success("场景已应用", { description: "四个页面已同步到新场景。" })
    }
  }, [status, error])

  const handleRestore = useCallback(() => {
    resetToPreset()
    setFieldErrors({})
    toast.info("已恢复预置场景", { description: "本地保存的自定义配置已清除。" })
  }, [resetToPreset])

  const copyShareUrl = useCallback(() => {
    if (!shareUrl) return
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl).then(
        () => toast.success("场景链接已复制"),
        () => toast.error("复制失败", { description: "请手动选中并复制下方链接。" }),
      )
    } else {
      toast.info("浏览器不支持自动复制", { description: "请手动选中并复制下方链接。" })
    }
  }, [shareUrl])

  // Errors that belong to no live row (row removed after validation, list
  // budget, config-level paths) render above the apply control.
  const generalErrors = useMemo(() => {
    return Object.entries(fieldErrors).filter(([path]) => {
      if (path === "seed") return false
      const match = /^injections\[(\d+)\]/.exec(path)
      return match === null || Number(match[1]) >= drafts.length
    })
  }, [fieldErrors, drafts])

  const funnel = bundle && !isPreset ? bundle.fleetSummary.convergenceFunnel : null
  const funnelStages = funnel
    ? [
        { key: "rawAlarms", label: "原始报警", value: funnel.rawAlarms },
        { key: "events", label: "收敛事件", value: funnel.events },
        { key: "nonBenign", label: "非良性事件", value: funnel.nonBenign },
        { key: "confirmed", label: "确认异常", value: funnel.confirmed },
      ]
    : []

  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="scenario-lab">
      <PageHeader
        title="场景实验"
        description="在浏览器内随机生成或自定义一套合成故障场景，四个页面随之同步更新；用于演示与评估，不接入真实 SCADA。"
      />

      {/* Mode banner */}
      <div
        className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-4 ${
          isPreset ? "border-info/40 bg-info/5" : "border-warning/40 bg-warning/5"
        }`}
        data-testid="scenario-mode-banner"
      >
        {isPreset ? (
          <>
            <Info className="size-4 shrink-0 text-info" aria-hidden="true" />
            <strong className="text-sm font-semibold text-foreground">预置场景</strong>
            <span className="min-w-0 text-sm text-muted-foreground">
              当前展示仓库预置数据集（固定种子 20261213）。
            </span>
          </>
        ) : (
          <>
            <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
            <strong className="text-sm font-semibold text-foreground">自定义场景</strong>
            {customConfig ? (
              <span className="rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-xs text-secondary-foreground">
                种子 {customConfig.seed}
              </span>
            ) : null}
            <span className="min-w-0 text-sm text-muted-foreground">
              当前数据由浏览器内生成器合成；页面文案来自规则模板。
            </span>
            <Button variant="outline" size="sm" onClick={handleRestore} data-testid="restore-preset">
              <RotateCcw aria-hidden="true" />
              恢复预置
            </Button>
          </>
        )}
      </div>

      {/* Seed */}
      <SectionCard title="场景配置" description={FLEET_NOTE}>
        <div className="flex min-w-0 flex-col gap-4 sm:max-w-sm">
          <label
            htmlFor="scenario-seed-input"
            className="flex min-w-0 flex-col gap-2 text-sm font-medium text-foreground"
          >
            <span>随机种子</span>
            <Input
              id="scenario-seed-input"
              type="number"
              min={0}
              max={SEED_MAX}
              step={1}
              value={seedText}
              aria-invalid={fieldErrors.seed !== undefined || undefined}
              aria-describedby={fieldErrors.seed ? "scenario-seed-error" : "scenario-seed-help"}
              onChange={(event) => {
                setFieldErrors({})
                setSeedText(event.target.value)
              }}
              data-testid="scenario-seed-input"
            />
            {fieldErrors.seed ? (
              <p id="scenario-seed-error" className="m-0 text-xs text-destructive" role="alert">
                {fieldErrors.seed}
              </p>
            ) : (
              <span id="scenario-seed-help" className="text-xs font-normal text-muted-foreground">
                0 – {SEED_MAX}；相同种子总是重现相同数据。
              </span>
            )}
          </label>
          <Button variant="secondary" className="w-fit" onClick={randomizeSeed} data-testid="random-seed">
            <RefreshCw aria-hidden="true" />
            随机种子
          </Button>
        </div>
      </SectionCard>

      {/* Injection editor */}
      <SectionCard
        title="故障注入"
        description={`最多 ${MAX_INJECTIONS} 条；同一机组的时间窗不可重叠，每类原型有最低窗口长度。`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={addDraft}
              disabled={drafts.length >= MAX_INJECTIONS}
              data-testid="add-injection"
            >
              <Plus aria-hidden="true" />
              添加故障
            </Button>
            <Button variant="outline" size="sm" onClick={randomizeAll} data-testid="random-scenario">
              <Shuffle aria-hidden="true" />
              随机生成
            </Button>
          </div>
        }
      >
        {drafts.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title="尚无故障注入"
            description="添加一条故障开始自定义，或用随机生成填充一整套场景（故障、数据质量、限电、维护与良性对照）。"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" onClick={addDraft}>
                  <Plus aria-hidden="true" />
                  添加故障
                </Button>
                <Button variant="outline" onClick={randomizeAll}>
                  <Shuffle aria-hidden="true" />
                  随机生成
                </Button>
              </div>
            }
          />
        ) : (
          <ul className="m-0 flex list-none flex-col gap-4 p-0" data-testid="injection-list">
            {drafts.map((draft, index) => (
              <InjectionRow
                key={draft.id}
                draft={draft}
                index={index}
                errors={fieldErrors}
                onChange={(next) => updateDraft(draft.id, next)}
                onRemove={() => removeDraft(draft.id)}
              />
            ))}
          </ul>
        )}

        {generalErrors.length > 0 ? (
          <ul className="m-0 mt-4 flex list-none flex-col gap-1 p-0" role="alert">
            {generalErrors.map(([path, message]) => (
              <li key={path} className="text-xs text-destructive">
                {path === "" ? message : `${path}：${message}`}
              </li>
            ))}
          </ul>
        ) : null}

        {error ? (
          <div
            className="mt-4 flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4"
            role="alert"
            data-testid="scenario-apply-error"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            <p className="m-0 text-sm text-foreground">场景生成失败：{error} 当前页面仍显示原场景。</p>
          </div>
        ) : null}

        <div
          className="mt-6 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between"
          data-testid="scenario-apply-row"
        >
          <Button size="lg" onClick={handleApply} disabled={generating} aria-busy={generating} data-testid="apply-scenario">
            {generating ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                生成中…
              </>
            ) : (
              "生成并应用"
            )}
          </Button>
          <p className="m-0 text-xs text-muted-foreground" role="status" aria-live="polite">
            {generating ? "正在浏览器内生成数据…" : "生成在浏览器内完成，约需 100–300ms；失败时保留当前场景。"}
          </p>
        </div>
      </SectionCard>

      {/* Summary (generated mode only) */}
      {!isPreset && bundle ? (
        <SectionCard
          title="生成结果"
          description="以下数字由浏览器内确定性生成器计算（合成数据）；页面文案由规则模板产出，非 AI 草稿、非真实运行数据。"
          data-testid="scenario-summary"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3" data-testid="scenario-funnel">
            {funnelStages.map((stage, stageIndex) => (
              <Fragment key={stage.key}>
                {stageIndex > 0 ? <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
                <div className="min-w-0">
                  <p className="m-0 text-xs text-muted-foreground">{stage.label}</p>
                  <p className="m-0 mt-1 text-2xl font-semibold tabular-nums text-foreground">{stage.value}</p>
                </div>
              </Fragment>
            ))}
          </div>

          <dl className="m-0 mt-5 grid grid-cols-2 gap-4 border-t border-border pt-5 xl:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">工单数</dt>
              <dd className="m-0 mt-1 text-xl font-semibold tabular-nums text-foreground">{bundle.workOrders.length}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">场景种子</dt>
              <dd className="m-0 mt-1 font-mono text-sm font-semibold text-foreground">
                {customConfig ? customConfig.seed : "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">生成耗时</dt>
              <dd className="m-0 mt-1 text-xl font-semibold tabular-nums text-foreground">
                {bundle.durationMs}
                <span className="ml-1 text-sm font-normal text-muted-foreground">ms</span>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">场景编号</dt>
              <dd className="m-0 mt-1 font-mono text-sm font-semibold text-foreground">{bundle.scenarioId}</dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-col gap-3 border-t border-border pt-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap gap-2">
              <Link to="/fleet" className={buttonVariants({ size: "lg" })}>
                查看全场总览
              </Link>
              <Button variant="secondary" size="lg" onClick={copyShareUrl} disabled={!shareUrl} data-testid="copy-share-url">
                <Clipboard aria-hidden="true" />
                复制场景链接
              </Button>
            </div>
            {shareUrl ? (
              <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground xl:max-w-md xl:flex-1">
                <span>分享链接（仅含场景配置，不含页面编辑）</span>
                <Input
                  readOnly
                  value={shareUrl}
                  className="font-mono text-xs"
                  onFocus={(event) => event.currentTarget.select()}
                  data-testid="scenario-share-url"
                />
              </label>
            ) : null}
          </div>

          <div className="mt-6 border-t border-border pt-5">
            <h3 className="m-0 text-base font-semibold text-foreground">诊断：预期 vs 实际</h3>
            <p className="mb-0 mt-1 text-sm text-muted-foreground">
              每条注入与两层收敛结果的对照；原因代码说明见表格下方。
            </p>
            {bundle.diagnostics.length === 0 ? (
              <p className="m-0 mt-4 text-sm text-muted-foreground" role="status">
                本场景没有故障注入，因此没有预期对比条目。
              </p>
            ) : (
              <>
                <div
                  className="mt-4 max-w-full overflow-x-auto"
                  role="region"
                  aria-label="注入诊断对照表，可横向滚动"
                  tabIndex={0}
                >
                  <Table className="min-w-max">
                    <caption className="sr-only">每条故障注入的预期规则与实际收敛结果对照</caption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">机组</TableHead>
                        <TableHead scope="col">注入原型</TableHead>
                        <TableHead scope="col">时间窗</TableHead>
                        <TableHead scope="col">预期</TableHead>
                        <TableHead scope="col">实际</TableHead>
                        <TableHead scope="col">报警 → 事件</TableHead>
                        <TableHead scope="col">结果原因</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {bundle.diagnostics.map((diag) => {
                        const alarmTotal = Object.values(diag.alarmsEmitted).reduce((sum, count) => sum + count, 0)
                        const reached = diag.reason === "ok"
                        return (
                          <TableRow key={diag.injectionId}>
                            <TableCell className="whitespace-nowrap font-semibold text-primary">
                              {diag.turbineId}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{archetypeLabel(diag.archetype)}</TableCell>
                            <TableCell className="whitespace-nowrap font-mono text-xs">
                              {formatWindow(diag.window)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <StatusBadge status={diag.intendedClassification} />
                                <span className="font-mono text-xs text-muted-foreground">{diag.intendedRule}</span>
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {diag.actualClassification ? (
                                <StatusBadge status={diag.actualClassification} />
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap tabular-nums">
                              {alarmTotal} → {diag.eventsFormed.length}
                              {diag.matchedEventId ? (
                                <span className="ml-1 font-mono text-xs text-muted-foreground">{diag.matchedEventId}</span>
                              ) : null}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 font-mono text-xs ${
                                  reached ? "text-primary" : "text-warning"
                                }`}
                              >
                                {reached ? (
                                  <CircleCheck className="size-3.5" aria-hidden="true" />
                                ) : (
                                  <CircleAlert className="size-3.5" aria-hidden="true" />
                                )}
                                {diag.reason}
                              </span>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
                <p className="mb-0 mt-3 text-xs leading-5 text-muted-foreground">
                  原因代码：ok＝达到预期规则；no_alarms＝窗口内没有原始报警；no_events＝报警未形成事件；classification_only／classification_mismatch＝事件分类与预期不符。
                </p>
              </>
            )}
          </div>
        </SectionCard>
      ) : null}

      <Toaster />
    </div>
  )
}
