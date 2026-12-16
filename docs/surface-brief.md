# Surface Brief and Direction Contract

## THESIS

The interface is a night-shift decision cockpit that turns an alarm flood into a short, evidence-backed worklist. It refuses the category-default wall of charts: the first read is which machines need attention now, why they need it, and which alarms can wait.

## OWN-WORLD

Deep graphite ground, cool gray panels, one turbine-green accent; amber and red only for severity. System sans with tabular numbers, thin rules, no glow. The component language is calm, dense, and industrial, with severity always reinforced by text.

## STORY

The operator sees 218 raw alarms become 14 events and 4 confirmed anomalies, inspects evidence and alternatives, then accepts or edits a work order. The founder sees the same product, on the same routes and with the same controls, without a separate demo app.

## FIRST VIEWPORT

A left rail holds the five destination links. A top bar carries the shift context and the synthetic-data label. The KPI strip establishes the shift totals before the priority queue presents three rows, led by WT-03, WT-07, and WT-09, each with a reason and lost-energy context. The primary action is `查看 WT-03 证据链` beside the leading queue item.

The convergence funnel reads 218 -> 14 -> 8 -> 4 and acts as a queue filter, making the reduction itself the signature interaction. A farm grid of ten schematic cards gives the whole-farm read without implying geography. A data-quality banner separates the frozen vane, communication gap, grid constraint, and planned maintenance from confirmed equipment anomalies.

## FORM

seed: none (pinned)
pinned by the product owner's approved direction

An Operate surface built around alarm convergence and linked evidence, not decorative motion. The queue, funnel, turbine cards, evidence chain, and work order share one inspectable path from fleet signal to human decision.

## FINISH

unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## PAGE BRIEF: FLEET

**Audience:** The night-shift duty operator first, the reviewing O&M manager second, and the founder evaluating the product without narration.

**Job:** Within thirty seconds, name the first three turbines to inspect, explain why, and identify the alarms that do not require equipment-fault work today.

**Primary action:** `查看 WT-03 证据链` opens `/diagnosis/wt-03`. Funnel stages filter the queue, and a turbine card opens that turbine's diagnosis.

**Proof:** The queue leads with WT-03, WT-07, and WT-09 and gives one-line reasons plus lost-energy context. The funnel exposes 218 raw alarms, 14 events, 8 non-benign events, and 4 confirmed anomalies. Ten turbine cards show status, health, power, and event counts. The data-quality banner and not-today list account for WT-02, WT-06, WT-08, and WT-01.

**Constraints:** Keep the synthetic-data label visible. Do not turn all ten turbines into faults, substitute a raw alarm table for the priority read, or imply geographic positions. WT-02's sensor inspection is separate from the four confirmed-anomaly work orders. Severity and status cannot depend on color alone.

**States:** Loading preserves the page structure; ready shows the full shift; each funnel selection has a selected state and a clear-filter action; an empty filtered queue explains the result and offers reset; missing or invalid data produces an inline error with retry; data-quality, external-constraint, maintenance, and benign states remain distinct from confirmed anomalies.

## PAGE BRIEF: DIAGNOSIS

**Audience:** The duty operator testing a conclusion, the O&M manager reviewing its basis, and the founder checking whether the reasoning is genuinely inspectable.

**Job:** Determine what may be happening at one turbine, which evidence supports or contradicts each explanation, and what observation would change the conclusion.

**Primary action:** `生成工单建议` opens the matching work-order draft, with WT-03 leading to `/work-order/wo-03`. `标记为误报` records a local decision and confirms it with a toast.

**Proof:** Signal views compare observations with baselines across the event window. The evidence timeline names metric, baseline, observed value, deviation, and method. Rule evaluation shows exact predicates and pass/fail results. Two or three candidates carry supporting and contradicting evidence with qualitative strength. At least two falsifiers sit beside the explanation, its citations, and the honesty label — `AI 草稿，需人工确认` on the preset, `规则模板生成，需人工确认` in a custom scenario.

**Constraints:** Rules and evidence form the fault hypothesis; generated prose only explains and drafts. WT-09 remains `偏航性能偏差`, with the vane-mount versus encoder-offset ambiguity explicit. WT-02 is a data-quality case, WT-06 makes no inference from missing data, and WT-08 is a grid constraint. No accuracy claim or unsupported mechanism claim is allowed.

**States:** Loading and chart-error states retain textual evidence; ready states cover confirmed anomaly, data quality, missing data, external constraint, planned maintenance, and normal-with-benign equipment; absent evidence is labelled rather than replaced with a conclusion; false-positive feedback has a visible local confirmation; range and chart-tab selections remain readable on narrow screens.

## PAGE BRIEF: WORK ORDER

**Audience:** The duty operator preparing a handover, the field technician who must execute the work, and the O&M manager who accepts or rejects the recommendation.

**Job:** Turn the selected evidence chain into a field-ready action list, adjust its operational details, and make an explicit human decision.

**Primary action:** `接受建议` marks the draft accepted in the local session. `保存修改` keeps edits locally, `驳回` requires a reason, and `打印` opens the print layout.

**Proof:** The draft names priority, turbine, component, symptom, evidence summary, four inspection steps with expected results, tools, spare parts, estimated downtime, safety notes, owner, and due time. Evidence remains linked to the diagnosis. Draft text carries its honesty label — `AI 草稿，需人工确认` on the preset, `规则模板生成，需人工确认` in a custom scenario — and feedback records `对/部分对/不对` locally.

**Constraints:** The top-level notice always states `本地演示状态，刷新重置；不派发、不落库`. Refresh restores the original draft. Rejection cannot complete without a reason. No backend, real assignment, dispatch, persistence, or production action is implied. Printing removes application navigation without removing the operational content.

**States:** Loading, unavailable-draft, and invalid-data states are explicit; clean draft, edited, locally saved, accepted, and rejected states are visually distinct; an empty rejection reason shows validation; feedback has a selected state; print presents the complete order; accepted or rejected content remains reviewable rather than disappearing.

## PAGE BRIEF: DATA/MODEL

**Audience:** The founder and O&M manager auditing trust, plus the duty operator who needs to understand the rules and their limits before acting.

**Job:** Explain where the data came from, how alarms become events and anomalies, what the rules cannot establish, and what a real pilot would require.

**Primary action:** `查看真实试点清单` moves to the real-pilot checklist. Persistent page navigation keeps the other three product routes available.

**Proof:** The page records synthetic origin and fixed seed; coverage of 10 turbines, 30 days, 10-minute intervals, and 43,200 timestamps; every injected condition; baseline fitting that excludes anomaly windows; the 218/14/4 convergence and 4/2/1/1/6 event classification counts; R1-R4 and supporting rule catalogs; the published health-score formula; work-order policy; limitations; and the real-pilot checklist.

**Constraints:** The synthetic label stays visible and the page explicitly makes no accuracy claim. Limitations sit beside capabilities, including the lack of fast dynamics, vibration spectra, blade inspection, control actions, and real fault labels. Long tables need keyboard access, readable labels, and a contained narrow-screen treatment rather than document overflow.

**States:** Loading preserves section order; ready exposes every catalog and assumption; an empty table says that no entries exist instead of rendering a blank region; an unavailable or invalid data card produces an inline error with retry; anchored sections have visible keyboard focus; long content remains navigable at desktop and mobile widths.

## PAGE BRIEF: SCENARIO LAB

**Audience:** The founder or evaluator testing whether the pipeline responds to data it has never seen, without a CLI or a local checkout; the demo owner presenting live; the O&M manager double-checking that generated numbers still read as synthetic.

**Job:** Generate a deterministic synthetic fault scenario — random or hand-configured — apply it to the four operational pages in one click, then share it as a link or return to the shipped preset. Everything runs in the browser.

**Primary action:** `生成并应用` validates the config, regenerates the dataset in the browser, and swaps the four pages only on success. `恢复预置` clears the stored config and returns to the shipped preset. `复制场景链接` copies the `?scenario=` share link, which carries only the scenario config.

**Proof:** The mode banner names the active mode and seed (`预置场景` with the fixed seed, `自定义场景` with the scenario seed). The seed field with `随机种子`, injection rows with archetype, turbine, start and end day/hour, and per-archetype magnitude inside published bands; `添加故障` adds a row, `随机生成` fills a full valid config from a fresh seed. The result summary shows the convergence funnel, work-order count, scenario seed, generation duration, scenario id, and the intended-vs-actual diagnostics table with its closed reason vocabulary. Every control is reachable on a 390px viewport without horizontal overflow.

**Constraints:** No CSV or SCADA upload, no backend, no rule-threshold editing; the fleet stays fixed at 10 turbines × 30 days × 10-minute sampling. Invalid input produces inline field-level errors and the active dataset is untouched — never a half-applied scenario. All generated copy is labelled `规则模板生成，需人工确认`; generated figures read as synthetic estimates, and no page presents a custom scenario as the preset overnight shift.

**States:** Preset and custom mode banners; a visible generating state on apply; invalid configs keep the previous scenario with field errors; an empty injection list explains and offers `添加故障` or `随机生成`; zero-confirmed scenarios show honest zeros with a safe demo path; a corrupt or over-long `?scenario=` token falls back to the preset with a visible notice.
