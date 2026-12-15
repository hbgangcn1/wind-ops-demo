---
name: 风巡 WindOps
description: Night-shift decision cockpit for wind farm alarm convergence, documented from the built code.
colors:
  background: "#0B1220"
  foreground: "#E6EDF7"
  card: "#111A2B"
  card-foreground: "#E6EDF7"
  popover: "#111A2B"
  popover-foreground: "#E6EDF7"
  primary: "#35D0A0"
  primary-foreground: "#052E24"
  secondary: "#1A2638"
  secondary-foreground: "#E6EDF7"
  muted: "#1A2638"
  muted-foreground: "#8A9BB4"
  accent: "#1E2A3F"
  accent-foreground: "#E6EDF7"
  destructive: "#F25C5C"
  warning: "#F5A524"
  info: "#5B9DFF"
  border: "#1E2A3F"
  input: "#1E2A3F"
  ring: "#35D0A0"
  sidebar: "#111A2B"
  sidebar-foreground: "#E6EDF7"
  sidebar-primary: "#35D0A0"
  sidebar-primary-foreground: "#052E24"
  sidebar-accent: "#1E2A3F"
  sidebar-accent-foreground: "#E6EDF7"
  sidebar-border: "#1E2A3F"
  sidebar-ring: "#35D0A0"
typography:
  display:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif'
    fontSize: "40px"
    fontWeight: 650
    lineHeight: 1.25
  headline:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif'
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif'
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  dense:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.5
rounded:
  sm: "6px"
  md: "8px"
  lg: "8px"
spacing:
  space-4: "4px"
  space-8: "8px"
  space-12: "12px"
  space-16: "16px"
  space-24: "24px"
  space-32: "32px"
  space-48: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.dense}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    typography: "{typography.dense}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.dense}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-ghost:
    textColor: "{colors.foreground}"
    typography: "{typography.dense}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-destructive:
    backgroundColor: "color-mix(in oklab, {colors.destructive} 10%, transparent)"
    textColor: "{colors.destructive}"
    typography: "{typography.dense}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  field-input:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "4px 10px"
  panel-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    typography: "{typography.dense}"
    rounded: "{rounded.md}"
    padding: "16px"
  chip-status-danger:
    backgroundColor: "color-mix(in oklab, {colors.destructive} 10%, transparent)"
    textColor: "{colors.destructive}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "20px"
    padding: "2px 8px"
  chip-status-success:
    backgroundColor: "color-mix(in oklab, {colors.primary} 10%, transparent)"
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "20px"
    padding: "2px 8px"
  nav-link-current:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "8px 12px"
  metric-tile:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.headline}"
    rounded: "{rounded.md}"
    padding: "16px"
---

# Design System: 风巡 WindOps

## Overview

**Creative North Star: "The Night-Shift Instrument"**

The interface is built for one person at a desk at 2 AM, so it reads like an instrument panel rather than a showcase. The ground is deep graphite, panels are cool slate, and exactly one accent, turbine green, carries action and selection. Amber, red, and blue appear only when they carry a meaning: warning, fault, or data context. There are no gradients, no glow, and no decorative imagery.

Density is deliberate. The workhorse prose size is 13px, numerals are tabular, and the 12px label step carries the metadata that keeps a conclusion auditable. Severity never travels alone: every status chip pairs a hue with an icon and a word.

This document describes the code as built, token for token. The app is a synthetic demo. Every SCADA series, alarm, event, and work order comes from a deterministic generator — the shipped preset with its fixed seed, or a custom scenario generated in the browser from a visitor-supplied seed on the 场景实验 page — and the interface says so on every page. It is not a real SCADA system, it reads no real turbine, and it controls nothing.

**Key Characteristics:**

- Dark graphite ground, cool slate panels, one green accent
- Fixed seven-step type scale with tabular numerals and a system sans stack
- Flat surfaces, one-pixel rules, shadows only on layers that float
- Status, severity, and data quality always pair color with an icon and a word
- Motion limited to short state transitions, charts never animate
- Synthetic data and drafted text labelled where they appear

## Colors

The palette is a cool, low-chroma night palette with one saturated accent and three meaning-bearing signal colors. The frontmatter above is the machine-readable source; the list below repeats the same values with the token names used in `src/styles/tokens.css`.

### Primary

- **Turbine Green** (`--primary`, #35D0A0): the only accent. Primary buttons, the current nav item, the selected funnel stage, the primary queue action, and the synthetic-data badge.
- **Deep Green Ink** (`--primary-foreground`, #052E24): text and icons on turbine green.
- **Focus Green** (`--ring`, #35D0A0): the focus ring and focus border on every interactive element.
- **Sidebar Turbine Green** (`--sidebar-primary`, #35D0A0), **Sidebar Deep Green Ink** (`--sidebar-primary-foreground`, #052E24), **Sidebar Focus Green** (`--sidebar-ring`, #35D0A0): the parallel sidebar palette declared in the token file and bridged into the Tailwind theme. No component class consumes them yet.

### Secondary

- **Alarm Red** (`--destructive`, #F25C5C): confirmed anomaly, high severity, rejection, destructive actions, invalid fields, and error text.
- **Amber** (`--warning`, #F5A524): medium severity, external constraint, lost-energy figures, the AI-draft chip, and the event-window band in charts.
- **Signal Blue** (`--info`, #5B9DFF): data quality, planned maintenance, informational notices, and the data-quality banner.

### Neutral

- **Night Graphite** (`--background`, #0B1220): the page ground, and the fill of outline buttons and inputs.
- **Instrument White** (`--foreground`, #E6EDF7): primary text, and the tooltip surface with inverted text.
- **Panel Slate** (`--card`, #111A2B): card, metric, and sidebar surface.
- **Panel Text** (`--card-foreground`, #E6EDF7): text inside cards.
- **Popover Slate** (`--popover`, #111A2B) and **Popover Text** (`--popover-foreground`, #E6EDF7): dialogs, menus, the mobile drawer, and toasts.
- **Raised Slate** (`--secondary`, #1A2638): secondary button fill and hover fill for rows and links.
- **Raised Text** (`--secondary-foreground`, #E6EDF7): body text inside raised and hover surfaces.
- **Muted Slate** (`--muted`, #1A2638): muted fill, table row hover, and skeleton blocks.
- **Steel Gray** (`--muted-foreground`, #8A9BB4): secondary text, field help, axis labels, and chart text.
- **Hover Slate** (`--accent`, #1E2A3F): selected and active fill, and the text selection background.
- **Accent Text** (`--accent-foreground`, #E6EDF7): text on the accent fill.
- **Rule Gray** (`--border`, #1E2A3F): every one-pixel rule, divider, and card border.
- **Field Stroke** (`--input`, #1E2A3F): input, select, and textarea borders, and the disabled field fill.
- **Sidebar Panel** (`--sidebar`, #111A2B), **Sidebar Text** (`--sidebar-foreground`, #E6EDF7), **Sidebar Hover** (`--sidebar-accent`, #1E2A3F), **Sidebar Accent Text** (`--sidebar-accent-foreground`, #E6EDF7), **Sidebar Rule** (`--sidebar-border`, #1E2A3F): the rest of the parallel sidebar palette. Only `--sidebar-border` is read by the shipped sidebar CSS; the sidebar surface and states come from the core tokens.

**The One Accent Rule.** Turbine green is the only accent. It marks the primary action, the current selection, the synthetic-data label, and focus. Red, amber, and blue never decorate; they carry severity or status.

**The Label Beside The Hue Rule.** No state is carried by color alone. Every severity, status, and data-quality chip pairs its hue with an icon and a word.

## Typography

**Display Font:** the system sans stack (`--font-system`): -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif. No webfont ships, so the app renders the platform UI face with CJK fallbacks.

**Body Font:** the same stack.

**Label/Mono Font:** the platform monospace stack, used for identifiers, alarm thresholds, seeds, and the health-score formula.

**Character:** one family and one weight axis. Hierarchy comes from size and weight, never from a second typeface.

### Hierarchy

- **Display** (650, 40px, line-height 1.25): the top step of the scale. Declared and bridged into the Tailwind theme, but no component uses it yet.
- **Headline** (650, 28px, line-height 1.25, letter-spacing -0.02em): page titles, one per route, and the large metric value.
- **Title** (600, 20px, line-height 1.5): section headings, the turbine verdict headline, and the large figures in the data card.
- **Body** (400, 14px, line-height 1.5): the document default on `html` and `body`, and the text inside inputs.
- **Dense** (400, 13px, line-height 1.5): the workhorse size for descriptions, list items, buttons, table cells, and navigation.
- **Label** (500, 12px, line-height 1.5): field labels, metadata, chart captions, and chips.

### Scale

| Step | Token | Tailwind utility | Where it lands |
| --- | --- | --- | --- |
| 12 | `--font-size-12` | `text-xs` | labels, metadata, chips, axis captions |
| 13 | `--font-size-13` | `text-sm` | most prose, buttons, table cells, navigation |
| 14 | `--font-size-14` | `text-base` | document default, inputs, long summaries |
| 16 | `--font-size-16` | `text-lg` | chart card titles |
| 20 | `--font-size-20` | `text-xl` | section headings, verdict headline, data-card figures |
| 28 | `--font-size-28` | `text-2xl` | page titles, metric values, funnel counts |
| 40 | `--font-size-40` | `text-3xl` | declared, currently unused |

**The Tabular Rule.** Numerals are tabular across the whole document, so a column of readings aligns without extra work.

Two observed exceptions sit outside the scale: the small button size sets 0.8rem (12.8px), and long explanation paragraphs use 24px and 28px leading on the 13px step.

## Layout

The shell is a two-column grid: a sticky sidebar at `--sidebar-width` (240px) and a flexible workspace. The sidebar is 100vh and sticky; the top bar is sticky at `--topbar-height` (64px) with a one-pixel bottom rule. Main content is centered with `--content-max-width` (1440px) and padded with `--space-32` top, `--space-24` sides, and `--space-48` bottom.

Responsive behavior:

- At 1024px and below the sidebar collapses to `--sidebar-rail-width` (64px) and hides its labels and footer.
- At 768px and below the sidebar disappears, a 32px menu button appears in the top bar, and navigation opens as a top sheet. Main padding becomes 24px, 16px, and 32px.
- At 640px and below the work-order action row stretches its buttons to full width.
- Tailwind breakpoints in use: sm 640px, md 768px, lg 1024px, xl 1280px.

Rhythm and grids:

- Page sections stack with a 24px gap; cards use 16px padding on narrow screens and 24px on wide ones.
- Two-column splits appear at xl with 3/2 and 2/3 column spans; the KPI strip runs 2 columns, then 4 at xl; the farm grid runs 2, then 3 at md, then 5 at xl.
- Prose is capped at 65ch or 75ch so a line never runs the full width of a wide screen.
- The guided demo path is a fixed bottom sheet with a one-pixel accent border. Main content reserves `--guided-path-clearance` (144px) of bottom padding, or `--guided-path-clearance-mobile` (192px) on narrow screens, so the sheet never covers content.

**The Structure First Rule.** Loading keeps the shape of the page. The same cards and headers render with skeleton blocks where content will land, so the layout does not jump when data arrives.

## Elevation & Depth

The system is flat and uses tonal layering. Depth comes from the tone step between surfaces: `--background` for the page, `--card` for panels, `--secondary` and `--muted` for raised and hover states, and `--accent` for selected states. Every boundary is a one-pixel rule in `--border`.

Shadows appear only on layers that float above the page:

- **Menu** (`0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`): the select popup.
- **Drawer** (`0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): the sheet, except the mobile navigation sheet, which removes the shadow.
- **Tab** (`0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`): the active tab in the default tab list.

The dialog backdrop is a 10% black scrim with a 4px backdrop blur where the browser supports it.

**The Flat By Default Rule.** Surfaces are flat at rest. A shadow is a signal that a layer floats, never decoration on a card.

## Shapes

There are two radii. `--radius-sm` (6px) rounds small controls: sidebar links, the brand mark, the guided-path steps, and inline code chips. `--radius-md`, `--radius-lg`, and `--radius` (all 8px) round everything else: cards, buttons, inputs, dialogs, popovers, and status chips. The Tailwind radius utilities are bridged to these two values, so `rounded-md`, `rounded-lg`, `rounded-xl`, and `rounded-4xl` all resolve to 8px.

Two deliberate exceptions: the tooltip arrow tip is 2px, and 6px status dots and scrollbar thumbs are fully round.

Borders are one pixel everywhere. Emphasis changes the border color, never the border width.

## Components

### Buttons

- **Shape:** 8px radius, 32px default height, 6px icon gap, 10px horizontal padding, 13px medium text, no text wrap.
- **Primary:** turbine green fill with deep green ink text; hover drops the fill to 80%.
- **Secondary:** raised slate fill; hover mixes 5% of the foreground into it.
- **Outline:** one-pixel border on the page ground; hover fills with muted slate.
- **Ghost:** no fill; hover fills with muted slate.
- **Destructive:** 10% alarm red fill with red text; hover rises to 20%.
- **Link:** accent text with an underline on hover.
- **Focus:** a 3px ring at 50% accent plus a ring-colored border. **Active:** a 1px downward press. **Disabled:** 50% opacity and no pointer events.
- **Sizes:** xs 24px, sm 28px, default 32px, lg 36px, and square icon buttons at 24, 28, 32, and 36px.
- **As a link:** the same variants apply to router links through the shared variant function.

### Chips and badges

- **Status chips:** one-pixel border at 40% of the tone, 10% tone fill, tone-colored text, 8px radius, 12px semibold text, and a leading icon.
- **Tones:** success (green), danger (red), warning (amber), info (blue), and neutral (border plus secondary fill).
- **AI-draft chip:** amber border at 40%, amber fill at 5%, amber text, and a document icon.
- **Rule-template chip:** the same amber treatment carries `规则模板生成，需人工确认` on prose computed for a custom scenario — the two chip texts share one tone, and no new accent exists.
- **Mode banner:** the scenario lab pairs its hue with an icon and a word — signal blue with an info icon for 预置场景, amber with a warning icon for 自定义场景.
- **Synthetic-data badge:** accent border on the accent fill, accent text, 12px semibold.

### Cards and panels

- **Section card:** card surface, one-pixel border, 8px radius, no ring. The header uses 16px padding on narrow screens and 24px on wide ones, the content matches, and an optional footer sits behind a top rule.
- **Metric tile:** card surface, one-pixel border, 16px padding, 13px muted label, 28px semibold value, 13px muted unit, and a 12px muted description.
- **Empty state:** dashed border, card surface, centered icon, title, description, and an optional action.

### Inputs and fields

- **Style:** 8px radius, one-pixel `--input` border, transparent fill, 32px height, and 13px text (14px on small screens).
- **Focus:** accent border plus a 3px ring at 50% accent.
- **Invalid:** alarm red border plus a 3px red ring at 20%.
- **Disabled:** 50% opacity over an input-toned fill.
- **Labels:** 13px medium above the field, with 12px muted help text below.

### Navigation

- **Sidebar links:** 6px radius, 40px minimum height, 12px icon gap, 8px and 12px padding, 14px muted text. Hover fills with secondary and brightens the text; the current page fills with accent, takes a border, and turns the text and icon green at weight 600.
- **Sidebar destinations:** five links — 全场总览, 单机诊断, 工单建议, 数据与模型, and the demo-only 场景实验 (flask icon). In preset mode 单机诊断 and 工单建议 keep their fixed preset targets; in a custom scenario they follow the active scenario's first confirmed turbine and first work order, falling back to the lab when the scenario has neither.
- **Top bar:** sticky, 64px minimum height, shift date at 14px semibold, shift label at 12px muted, and the synthetic-data badge on the right. The date shows the preset demo date in preset mode and the scenario's end date in a custom scenario; a mode badge beside it links to the lab — neutral `预置场景` on the preset, amber `自定义场景` with a warning icon in a custom scenario, with a ghost `恢复预置` action appearing next to it.
- **Mobile:** a 32px square menu button toggles a top sheet that holds the same navigation.
- **Guided path:** a fixed bottom sheet with three step links, a live description, and previous, next, and skip controls. The current step takes an accent border and accent text. The guided demo is pinned to preset routes; in a custom scenario it is gated off and an amber notice links to 场景实验 instead.

### Signature component: the convergence funnel

Four stacked stage buttons, each with an 8px radius and a one-pixel border, a 13px medium label, a 12px muted note, and a 28px semibold count, separated by small arrows. The selected stage takes an accent border, a 10% accent fill, and an accent count; unselected stages hover to secondary and press to accent. `aria-pressed` carries the state, and a live line under the list names the current stage.

### Tables

Header rows use 12px muted text over a bottom rule; cells use 12px padding and 13px text; rows tint at 50% muted on hover. Long tables scroll horizontally inside a focusable region instead of widening the page.

### Dialogs and toasts

Dialogs use the popover surface, an 8px radius, 16px padding, and a maximum width of 24rem. Toasts use the popover surface, a one-pixel border, the 8px radius, and a state icon.

## Do's and Don'ts

### Do:

- **Do** keep the ground at #0B1220 and panels at #111A2B, and let tone steps carry depth.
- **Do** pair every status color with an icon and a word.
- **Do** use the seven-step type scale, with 13px as the prose default and 12px for labels.
- **Do** keep numerals tabular and put units in 12px muted text beside the value.
- **Do** render loading, empty, and error states inside the same card structure as the ready state.
- **Do** label synthetic data and drafted text where they appear.

### Don't:

- **Don't** add a second accent, a gradient, a glow, or decorative imagery.
- **Don't** animate charts or add entrance animations.
- **Don't** let color alone carry severity, status, or data quality.
- **Don't** ship a webfont or a second typeface; the system stack is the design.
- **Don't** thicken a border for emphasis; change its color instead.
- **Don't** use a radius outside 6px and 8px for surfaces and controls.

## Motion

Motion is limited to state changes the operator causes.

- **State transitions:** 150ms ease-out on color and background for sidebar links, queue rows, turbine cards, funnel stages, and the skip link.
- **Overlays:** 100ms for popover, menu, and dialog enter and exit.
- **Drawer:** 200ms ease-in-out for the sheet.
- **Press:** buttons translate 1px down while active.
- **Loading:** skeleton blocks pulse; the shared skeleton wrapper turns the pulse off under reduced motion.
- **Charts:** both chart options set animation off, so a chart never animates.
- **Reduced motion:** a global `prefers-reduced-motion: reduce` block sets scroll behavior to auto and removes every animation and transition. No content depends on motion to be understood.

**The No Entrance Rule.** Nothing animates in on page load. If motion is not a response to an action, it does not ship.

## Accessibility

- **Focus:** the global focus-visible outline is 2px in the accent with a 3px offset, and components add a 3px ring at 50% accent. Focus is never removed.
- **Skip link:** the first focusable element, hidden until focused, jumps to the main content.
- **Landmarks:** the shell uses labeled `aside`, `nav`, `header`, and `main` elements, and a route change moves focus to the main region.
- **Live regions:** loading, empty, and status messages use `role="status"` or `role="alert"`, and every chart carries a screen-reader table with the same rows.
- **Color independence:** every chip pairs a hue with an icon and a word, so severity survives a monochrome display.
- **Keyboard:** interactive elements are native buttons, links, and inputs, and long tables sit inside a focusable scroll region.
- **Measured contrast:** foreground on the ground is 15.89:1, muted foreground on the ground is 6.62:1, turbine green on the ground is 9.52:1, deep green ink on turbine green is 7.51:1, alarm red on the ground is 5.76:1, amber on the ground is 9.17:1, and signal blue on the ground is 6.88:1. Rules are deliberately quiet: the border token sits at 1.30:1 against the ground, so separation relies on tone steps and spacing as much as on the rule.
- **Targets:** nav links are at least 40px tall, default buttons are 32px, and the primary queue action is a 36px block.

## Charts

Charts are ECharts, themed at runtime by reading the CSS tokens from the chart container.

- **Series colors, in order:** turbine green, signal blue, amber, alarm red.
- **Axes:** axis lines, ticks, and split lines use the border token; axis labels and legend text use muted foreground; chart text uses the system font stack; the chart background is transparent.
- **Tooltip:** card surface, one-pixel border, foreground text.
- **Animation:** off in every chart option.
- **Grid:** 8px side padding with contained labels, and 32px or 48px on top for the legend.
- **Lines:** 2px for the observed series, 1.5px dashed for the comparison series, no point symbols, and no interpolation across missing samples.
- **Bands:** event windows and operating constraints render as translucent bands at 16% opacity with a label in the foreground color.
- **Fallback:** every chart ships a screen-reader data table with the same rows and a caption.

**The Gap Is Data Rule.** A missing sample is never bridged. The line breaks, and the table shows the gap.

## Data Display

- **One numeric treatment:** the value in the foreground or a tone color, the unit in 12px muted text beside it, and the method or time window in 12px muted text below.
- **Evidence rows:** metric, baseline, observed value, deviation, and method in a five-column grid that collapses to two columns under 768px, with the column labels repeated inline.
- **Deviation:** always signed, so a negative change reads as negative.
- **Health score:** below 80 renders in alarm red, below 100 in amber, and 100 in the foreground.
- **Empty values:** a dash placeholder with the note that no inference is made.
- **Tables:** identifiers, thresholds, and formulas in monospace; row hover at 50% muted.
- **No orphan numbers:** a figure never appears without its unit or its window.

**The Method Column Rule.** A computed number states the window and the method that produced it, and says what it does not replace.

## Synthetic Data

- **Synthetic demo, not real SCADA:** every SCADA series, alarm, event, and work order comes from a deterministic generator — the shipped preset with its fixed seed, or a custom scenario generated in the browser on the 场景实验 page. Nothing is read from a real turbine, a real farm, or a production system.
- **Always labelled:** the synthetic-data badge sits in the top bar on every route, with an accent border on the accent fill at 12px semibold, and the data card repeats it in its section header.
- **Drafted text labelled:** preset prose carries the amber chip `AI 草稿，需人工确认` and the explanation card states that the page makes no model call at runtime; prose computed for a custom scenario carries `规则模板生成，需人工确认`, and the lab states its copy comes from rule templates — not AI, not real data.
- **Scenario config only:** a custom scenario persists only its synthetic config — the localStorage key `windops.scenario.v1` and a `?scenario=` share link capped at 4096 characters — never work-order edits, decisions, or feedback. `恢复预置` clears both and returns to the shipped preset.
- **Local decisions:** the work-order page carries a persistent notice that state is local, resets on refresh, is never dispatched, and is never persisted.
- **No performance claims:** no accuracy, precision, recall, or F1 figure appears anywhere in the interface.
