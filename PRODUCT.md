# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React 19, Vite, TypeScript, Tailwind CSS v4, shadcn/ui, and ECharts. Bun for install, scripts, and tests. All data ships as static JSON under `public/data/`. GitHub Pages is the only public host. No backend, no database, no server runtime.

## Users

Primary: the wind-farm duty operator on the night shift, alone at a desk, deciding which alarms deserve attention first.

Secondary: the O&M manager who reviews the queue the next morning, approves or rejects work orders, and answers for lost energy.

Evaluator: a founder reading the interface cold, with no narration, in about two minutes, to judge the product judgment and the craft behind it.

## Product Purpose

Converge a flood of raw alarms into a short list of evidence-backed anomalies, then turn each anomaly into a work order a field technician can act on. Every conclusion carries its evidence, the alternative explanations, and the condition that would overturn it. Success looks like this: the operator names the first machines to check, the reason for each, and the alarms that can wait, in about thirty seconds. The reasoning stays inspectable line by line.

## Positioning

An L2-L3 operations decision cockpit that sits on top of SCADA. SCADA collects, monitors, and alarms. This product converges those alarms, explains them, and proposes the next action. It is not a SCADA replacement, not turbine control, not a prediction model. Nothing here moves a machine, and nothing here forecasts remaining life.

## Operating Context

It is 2 AM and the alarm list is flooding. One operator, ten turbines, 10-minute SCADA averages. A shift handover is due, and the phone will ring at some point. All data in this build is synthetic, generated from a fixed seed, with every injected fault written down in the data card. The interface has to read in a dim control room and on a laptop at 390 pixels wide.

## Capabilities and Constraints

Four operational pages — fleet overview, turbine diagnosis, work order draft, and data and model card — plus a demo-only scenario lab (场景实验) that generates a custom synthetic scenario entirely in the browser. The lab is for demos and evaluation: it does not read real SCADA, and the four operational pages stay credible in every mode.

- The shipped preset is static JSON, generated at build time and read through a typed repository. A custom scenario replaces the preset in memory only; the shipped files never change.
- No server-side persistence of anything. Only the synthetic scenario config is stored locally (localStorage key `windops.scenario.v1`) and shared through a `?scenario=` link; work order edits, decisions, and feedback stay in the page and reset on refresh.
- Preset explanation and work order prose is pre-generated and labelled `AI 草稿，需人工确认`. Prose in a custom scenario is computed from rule templates and labelled `规则模板生成，需人工确认`. No model API runs at runtime in either mode.
- Rules and evidence form the fault hypothesis. The language model only explains evidence, retrieves references, and drafts text — offline, in the pre-generated preset prose.
- The O&M manager reads a custom scenario's queue and lost-energy figures as labelled synthetic estimates, never as a real overnight shift; the field technician receives work orders that state their rule-template provenance and a due time relative to the scenario's end date, not a real shift.
- No backend, no database, no login, no live stream, no alarm push.
- No real data of any kind. No accuracy claim, no percentage, no case study, no claim of production use.

## Brand Commitments

Calm and industrial, closer to a night-shift instrument than a showcase. Honest about limits: what the product cannot do sits next to what it can. No hype, no superlatives, no victory numbers. Synthetic data is labelled on every page, and severity is never carried by color alone.

## Evidence on Hand

Public wind O&M references: published SCADA field conventions, alarm behavior, and fault fingerprints for gearbox, pitch, yaw, and power curve. A deterministic synthetic dataset with injected faults, fitted baselines, and a data card that records the assumptions. No real customer data, no customer names, no logos, no testimonials, and no affiliation with any company. Later work must not invent any of those.

## Product Principles

1. Evidence before conclusion. Show the signal, the baseline, and the deviation before naming a cause.
2. Data quality is not a fault. A frozen sensor, a missing stream, or a grid cap is an explanation, not a diagnosis.
3. Every alarm has a next step. If no action follows, the alarm does not belong in the queue.
4. The human decides. The product proposes; the operator accepts, edits, or rejects.
5. Show what would change the mind. Each hypothesis states the observation that would overturn it.
6. Label synthetic. The data is generated, and every page says so.
