/**
 * scripts/scenario-smoke.ts — real-browser QA on the built static site (Todo 12).
 *
 * Self-contained harness for the plan's eight QA scenarios (preset +
 * generated). It serves dist/ on 127.0.0.1:4173 with GitHub-Pages-like
 * semantics (unknown paths fall back to 404.html with status 404 — the same
 * SPA behavior a Pages deep link gets), launches headless Chrome on a clean
 * temp profile with --remote-debugging-port=9222, and drives it over CDP
 * through Bun.WebView. A fresh Bun.WebView chrome spawn does not work on
 * this workstation (Chrome is not on PATH; the spawn fails with "Chrome
 * process closed the pipe"), so — exactly like scripts/smoke.ts — the
 * harness attaches to the CDP endpoint of the Chrome process IT spawned.
 * Chrome missing, CDP never becoming ready, or any failed assertion fails
 * the run loudly; nothing is skipped.
 *
 * Evidence lands in .omo/evidence/wind-ops-scenario-lab/ (task-12-*.png
 * screenshots, task-12-smoke-route.log preset-route smoke output,
 * task-12-scenario-smoke.json machine-readable results). The run tears down
 * everything it started and records a read-back cleanup receipt.
 *
 * Run: bun scripts/scenario-smoke.ts   (from the repo root, after bun run build)
 */

import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"
import { generateScenario } from "../src/scenario/generate"
import { canonicalJson } from "../src/scenario/codec"
import { FLEET_FIXED } from "../src/scenario/config"
import type { CustomScenarioConfig } from "../src/scenario/config"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ROOT = resolve(__dirname, "..")
const DIST = join(ROOT, "dist")
const EVIDENCE_DIR = join(ROOT, ".omo", "evidence", "wind-ops-scenario-lab")

const HOST = "127.0.0.1"
const PORT = 4173
const BASE = `http://${HOST}:${PORT}`
const CDP_PORT = 9222
const CDP_VERSION_URL = `http://${HOST}:${CDP_PORT}/json/version`

const CHROME_CANDIDATES = [
  process.env.SMOKE_CHROME_EXE,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter((candidate): candidate is string => typeof candidate === "string")

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json",
}

/** The custom scenario the whole generated-mode QA drives: R1 on WT-05. */
const CUSTOM_SEED = 20261215
const CUSTOM_CONFIG: CustomScenarioConfig = {
  version: 1,
  seed: CUSTOM_SEED,
  fleet: { ...FLEET_FIXED },
  injections: [
    {
      id: "inj-lab-1",
      turbineId: "WT-05",
      window: { startDay: 5, startHour: 0, endDay: 7, endHour: 0 },
      archetype: "R1",
      magnitude: { oilResidualC: 11, vibAddMmS: 2 },
    },
  ],
}

/** Distinct seeds for the 20 performance runs (all uint32). */
const PERF_SEEDS: number[] = Array.from({ length: 20 }, (_, index) => CUSTOM_SEED + (index + 1) * 7919)

const PRESET_DATE = "2026-12-13"
const GENERATED_DATE = "2026-01-30" // scenario end (fleet.startDate + 30d - 10min, UTC date)
const PRESET_QUEUE_CONFIRMED = 4 // shipped preset: 218 alarms / 14 events / 4 confirmed

/** Preset WT-03 narrative literals that must never leak into generated copy. */
const PRESET_LITERAL_STAINS = ["D17", "EVT-04"]

// ---------------------------------------------------------------------------
// Evidence records
// ---------------------------------------------------------------------------

type Check = { name: string; pass: boolean; details?: unknown }
type ScenarioRecord = {
  id: string
  name: string
  status: "pass" | "fail"
  checks: Check[]
  error?: string
}
const scenarios: ScenarioRecord[] = []
const cleanupReceipt: Record<string, unknown> = {}
let hardFailures: string[] = []
const shots: string[] = []

function recordCheck(scenario: ScenarioRecord, name: string, pass: boolean, details?: unknown): boolean {
  scenario.checks.push({ name, pass, details })
  console.log(`${pass ? "PASS" : "FAIL"} [${scenario.id}] ${name}${details !== undefined ? ` :: ${JSON.stringify(details).slice(0, 300)}` : ""}`)
  return pass
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(message)
}

async function runScenario(id: string, name: string, body: (scenario: ScenarioRecord) => Promise<void>): Promise<ScenarioRecord> {
  const scenario: ScenarioRecord = { id, name, status: "pass", checks: [] }
  scenarios.push(scenario)
  console.log(`\n=== SCENARIO ${id}: ${name} ===`)
  try {
    await body(scenario)
  } catch (error) {
    scenario.status = "fail"
    scenario.error = error instanceof Error ? error.message : String(error)
    console.log(`FAIL [${id}] aborted: ${scenario.error}`)
  }
  if (scenario.checks.some((check) => !check.pass)) scenario.status = "fail"
  console.log(`=== SCENARIO ${id} ${scenario.status.toUpperCase()} ===`)
  return scenario
}

// ---------------------------------------------------------------------------
// Static server with GitHub-Pages-like 404.html fallback
// ---------------------------------------------------------------------------

const servedStatus = new Map<string, { status: number; count: number }>()

function recordServed(pathname: string, status: number): void {
  const key = pathname.split("?")[0]
  const entry = servedStatus.get(key)
  if (entry) entry.count += 1
  else servedStatus.set(key, { status, count: 1 })
}

function startServer() {
  const indexHtml = join(DIST, "index.html")
  const fallbackHtml = join(DIST, "404.html")
  expect(existsSync(indexHtml), `dist/index.html missing at ${indexHtml} — run bun run build first`)
  expect(existsSync(fallbackHtml), `dist/404.html missing at ${fallbackHtml} — postbuild did not run`)
  const indexHead = readFileSync(indexHtml, "utf8").slice(0, 4000)
  expect(
    !indexHead.includes("/wind-ops-demo/"),
    "dist was built with GITHUB_PAGES=true (base /wind-ops-demo/); rebuild with `bun run build` before serving on 127.0.0.1:4173",
  )

  return Bun.serve({
    hostname: HOST,
    port: PORT,
    fetch(request): Response {
      const url = new URL(request.url)
      let pathname = decodeURIComponent(url.pathname)
      if (pathname.endsWith("/")) pathname += "index.html"
      const candidate = resolve(DIST, `.${pathname}`)
      if (candidate.startsWith(DIST) && existsSync(candidate) && statSync(candidate).isFile()) {
        recordServed(pathname, 200)
        const extension = candidate.slice(candidate.lastIndexOf("."))
        return new Response(Bun.file(candidate), {
          headers: { "content-type": MIME[extension] ?? "application/octet-stream" },
        })
      }
      // GitHub Pages semantics: unknown paths get the SPA shell (404.html,
      // a copy of index.html) with a 404 status; the client router boots.
      recordServed(pathname, 404)
      return new Response(Bun.file(fallbackHtml), {
        status: 404,
        headers: { "content-type": MIME[".html"] },
      })
    },
  })
}

/** PIDs of chrome.exe processes carrying our temp profile marker. */
function chromePidsByProfile(profileMarker: string): number[] {
  const query = Bun.spawnSync(
    [
      "powershell",
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -like '*' + '" + profileMarker + "' + '*' } | Select-Object -ExpandProperty ProcessId",
    ],
    { stdout: "pipe", stderr: "pipe" },
  )
  return query.stdout
    .toString()
    .split(/\s+/)
    .map((value) => Number(value))
    .filter((pid) => Number.isInteger(pid) && pid > 0)
}

function killChromeTree(profileMarker: string): number[] {
  const pids = chromePidsByProfile(profileMarker)
  for (const pid of pids) {
    Bun.spawnSync(["taskkill", "/PID", String(pid), "/T", "/F"], { stdout: "pipe", stderr: "pipe" })
  }
  return pids
}

// ---------------------------------------------------------------------------
// Browser plumbing (Bun.WebView over the CDP endpoint of our own Chrome)
// ---------------------------------------------------------------------------

type NetworkRequestEvent = Event & { data?: { request?: { url?: string } } }

type ViewHandle = {
  view: import("bun").WebView
  label: string
  width: number
  height: number
}

const views: ViewHandle[] = []
const consoleErrors: { view: string; label: string; text: string }[] = []
const externalRequests: { view: string; label: string; url: string }[] = []
const sameOriginRequests = new Map<string, number>()

let cdpBrowserUrl = ""

async function createView(width: number, height: number, name: string): Promise<ViewHandle> {
  const handle: ViewHandle = { view: null as unknown as ViewHandle["view"], label: name, width, height }
  handle.view = new Bun.WebView({
    width,
    height,
    backend: { type: "chrome", url: cdpBrowserUrl },
    console: (type, ...args) => {
      if (type !== "error") return
      consoleErrors.push({
        view: name,
        label: handle.label,
        text: args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg) ?? String(arg))).join(" "),
      })
    },
  })
  await handle.view.navigate("about:blank")
  handle.view.addEventListener("Network.requestWillBeSent", (rawEvent) => {
    const event = rawEvent as NetworkRequestEvent
    const requestUrl = event.data?.request?.url
    if (!requestUrl) return
    let parsed: URL
    try {
      parsed = new URL(requestUrl)
    } catch {
      return
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return
    if (parsed.origin === BASE) {
      sameOriginRequests.set(`${name}:${handle.label}`, (sameOriginRequests.get(`${name}:${handle.label}`) ?? 0) + 1)
      return
    }
    externalRequests.push({ view: name, label: handle.label, url: requestUrl })
  })
  await handle.view.cdp("Network.enable")
  views.push(handle)
  return handle
}

async function setViewport(handle: ViewHandle): Promise<number> {
  await applyViewport(handle)
  const measured = (await handle.view.evaluate("window.innerWidth")) as number
  return measured
}

async function applyViewport(handle: ViewHandle): Promise<void> {
  try {
    await handle.view.cdp("Emulation.setDeviceMetricsOverride", {
      width: handle.width,
      height: handle.height,
      deviceScaleFactor: 1,
      mobile: false,
    })
  } catch {
    // Bun/CDP may not support the override on this build; the layout gates
    // below compare against the ACTUAL innerWidth, whatever it is.
  }
}

function setLabel(handle: ViewHandle, label: string): void {
  handle.label = label
}

// --- in-page expression builders --------------------------------------------

function waitForExpr(expression: string, timeoutMs: number, label: string): string {
  return `(() => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { observer.disconnect(); reject(new Error(${JSON.stringify(label)} + " not reached within ${timeoutMs}ms")); }, ${timeoutMs});
    const observer = new MutationObserver(() => { void check(); });
    const check = async () => {
      let value;
      try { value = await (${expression}); } catch (error) { return; }
      if (value) { observer.disconnect(); clearTimeout(timeout); resolve(value); }
    };
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
    void check();
  }))()`
}

const selectorPresent = (selector: string) =>
  `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? { text: el.textContent.slice(0, 400) } : null })()`

const clickExpr = (selector: string) =>
  `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error("missing " + ${JSON.stringify(selector)}); el.click(); return true })()`

const setInputValueExpr = (selector: string, value: string) =>
  `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) throw new Error("missing input " + ${JSON.stringify(selector)});
    const proto = input instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    return true;
  })()`

/** Sets a labeled field (label text match) inside a container, input flavor. */
const setInputByLabelExpr = (containerSelector: string, labelPart: string, value: string) =>
  `(() => {
    const container = document.querySelector(${JSON.stringify(containerSelector)});
    if (!container) throw new Error("missing container " + ${JSON.stringify(containerSelector)});
    const label = [...container.querySelectorAll("label")].find((l) => (l.textContent ?? "").replace(/\\s+/g, "").includes(${JSON.stringify(labelPart)}));
    if (!label || !label.htmlFor) throw new Error("missing label " + ${JSON.stringify(labelPart)});
    const input = document.getElementById(label.htmlFor);
    if (!input) throw new Error("missing input for label " + ${JSON.stringify(labelPart)});
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    return true;
  })()`

/** Sets a labeled select inside a container. */
const setSelectByLabelExpr = (containerSelector: string, labelPart: string, value: string) =>
  `(() => {
    const container = document.querySelector(${JSON.stringify(containerSelector)});
    if (!container) throw new Error("missing container " + ${JSON.stringify(containerSelector)});
    const label = [...container.querySelectorAll("label")].find((l) => (l.textContent ?? "").replace(/\\s+/g, "").includes(${JSON.stringify(labelPart)}));
    if (!label || !label.htmlFor) throw new Error("missing label " + ${JSON.stringify(labelPart)});
    const select = document.getElementById(label.htmlFor);
    if (!select) throw new Error("missing select for label " + ${JSON.stringify(labelPart)});
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
    setter.call(select, ${JSON.stringify(value)});
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
    return true;
  })()`

const fleetReadyExpr =
  "(() => (document.querySelector(\"[data-testid='fleet-thesis']\") && document.querySelector(\"[data-testid='queue-count']\")) ? true : null)()"

const dataModelReadyExpr =
  "(() => (document.querySelector(\"[data-testid='data-model-page']\") && document.querySelector('#data-origin code')) ? true : null)()"

const overflowExpr =
  "(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }))()"

const fleetReadExpr = `(() => {
  const readQueueCount = () => {
    const el = document.querySelector("[data-testid='queue-count']");
    if (!el) return null;
    const match = el.textContent.match(/-?\\d+/);
    return match ? Number(match[0]) : null;
  };
  const section = document.querySelector("section[aria-label='全场关键指标']");
  const cards = section ? [...section.firstElementChild.children] : [];
  const readKpi = (label) => {
    const card = cards.find((c) => c.querySelector("p")?.textContent?.trim() === label);
    if (!card) return null;
    const valueEl = [...card.querySelectorAll("p")].find((p) => p.className.includes("text-2xl"));
    const match = valueEl?.textContent?.match(/-?\\d+(\\.\\d+)?/);
    return match ? Number(match[0]) : null;
  };
  const readFunnel = (id) => {
    const btn = document.querySelector("[data-testid='funnel-" + id + "']");
    if (!btn) return null;
    const spans = [...btn.querySelectorAll("span")];
    const value = spans[spans.length - 1]?.textContent?.trim();
    return value === undefined ? null : Number(value);
  };
  const primary = document.querySelector("[data-testid='queue-item'] a[data-testid='primary-action']");
  const primaryItem = primary ? primary.closest("[data-testid='queue-item']") : null;
  return {
    queueCount: readQueueCount(),
    availability: readKpi("全场可利用率"),
    confirmedKpi: readKpi("确认异常"),
    lostEnergyKpi: readKpi("今日估计损失电量"),
    confirmedWorkOrderKpi: readKpi("确认异常工单"),
    funnel: { raw: readFunnel("raw"), events: readFunnel("events"), nonBenign: readFunnel("nonBenign"), confirmed: readFunnel("confirmed") },
    primaryText: primary ? primary.textContent.replace(/\\s+/g, " ").trim() : null,
    primaryHref: primary ? primary.getAttribute("href") : null,
    primaryTurbine: primaryItem ? primaryItem.getAttribute("data-turbine-id") : null,
    topbarDate: document.querySelector(".topbar__date")?.getAttribute("datetime") ?? null,
    sidebar: [...document.querySelectorAll(".sidebar__link")].map((a) => ({ label: a.getAttribute("aria-label"), href: a.getAttribute("href") })),
  };
})()`

const labSummaryExpr = `(() => {
  const summary = document.querySelector("[data-testid='scenario-summary']");
  if (!summary) return null;
  const dds = [...summary.querySelectorAll("dd")];
  const funnelDivs = [...summary.querySelectorAll("[data-testid='scenario-funnel'] > div")];
  return {
    workOrderCount: Number(dds[0]?.textContent?.match(/-?\\d+/)?.[0] ?? -1),
    seed: dds[1]?.textContent?.trim() ?? null,
    durationMs: Number(dds[2]?.textContent?.replace(/[^0-9]/g, "") || -1),
    scenarioId: dds[3]?.textContent?.trim() ?? null,
    funnel: funnelDivs.map((div) => Number(div.querySelector("p:last-child")?.textContent?.trim())),
    shareUrl: summary.querySelector("[data-testid='scenario-share-url']")?.value ?? null,
    diagnostics: [...summary.querySelectorAll("tbody tr")].map((tr) => tr.textContent.replace(/\\s+/g, " ").trim()),
    banner: document.querySelector("[data-testid='scenario-mode-banner']")?.textContent.replace(/\\s+/g, " ").trim() ?? null,
    badge: document.querySelector("[data-testid='scenario-mode-badge']")?.textContent.replace(/\\s+/g, " ").trim() ?? null,
  };
})()`

const diagnosisReadExpr = `(() => {
  const page = document.querySelector("[data-testid='diagnosis-page']");
  if (!page) return null;
  const primary = page.querySelector("[data-testid='primary-action']");
  const ruleArticle = [...page.querySelectorAll("[data-testid='rule-evaluation']")].find((a) => a.getAttribute("data-rule-id") === "R1");
  const label = [...page.querySelectorAll("span")].find((s) => { const t = (s.textContent ?? "").replace(/\\s+/g, ""); return t.includes("AI草稿") || t.includes("规则模板生成"); })?.textContent.replace(/\\s+/g, "") ?? null;
  const body = document.body.innerText;
  return {
    turbineId: page.getAttribute("data-turbine-id"),
    falsePositive: page.getAttribute("data-false-positive"),
    primaryText: primary ? primary.textContent.replace(/\\s+/g, " ").trim() : null,
    primaryHref: primary ? primary.getAttribute("href") : null,
    r1Summary: ruleArticle ? ruleArticle.querySelectorAll("p")[0].textContent.trim() : null,
    explanationLabel: label,
    boundary: page.querySelector("[data-testid='llm-boundary']")?.textContent?.trim() ?? null,
    stains: ${JSON.stringify(PRESET_LITERAL_STAINS)}.filter((stain) => body.includes(stain)),
    generatedTemplate: body.includes("规则模板生成，需人工确认"),
  };
})()`

const workOrderReadExpr = `(() => {
  const page = document.querySelector("[data-testid='work-order-page']");
  if (!page) return null;
  const body = document.body.innerText;
  return {
    workOrderId: page.getAttribute("data-work-order-id"),
    turbineId: page.getAttribute("data-turbine-id"),
    saveState: page.getAttribute("data-save-state"),
    dueTime: page.querySelector("[data-testid='due-time-input']")?.value ?? null,
    acceptPresent: page.querySelector("[data-testid='accept-action']") !== null,
    generatedLabel: body.includes("规则模板生成，需人工确认"),
    presetLabel: body.includes("AI 草稿"),
    notesValue: page.querySelector("[data-testid='notes-input']")?.value ?? null,
  };
})()`

const dataModelReadExpr = `(() => {
  const page = document.querySelector("[data-testid='data-model-page']");
  if (!page) return null;
  const histogramSection = document.getElementById("histogram-heading")?.closest("section");
  const readRow = (label) => {
    if (!histogramSection) return null;
    const row = [...histogramSection.querySelectorAll("dl > div")].find((div) => div.querySelector("dt")?.textContent?.trim() === label);
    if (!row) return null;
    const dds = [...row.querySelectorAll("dd")];
    return Number(dds[dds.length - 1]?.textContent?.trim());
  };
  const funnelSection = document.getElementById("funnel-heading")?.closest("section");
  const funnelValues = funnelSection ? [...funnelSection.querySelectorAll("ol li strong")].map((s) => Number(s.textContent.trim())) : null;
  return {
    provenanceNote: page.querySelector("[data-testid='data-card-provenance-note']")?.textContent?.trim() ?? null,
    seed: document.querySelector("#data-origin code")?.textContent?.trim() ?? null,
    histogram: {
      confirmed: readRow("确认异常"),
      dataQuality: readRow("数据质量"),
      external: readRow("外部约束"),
      maintenance: readRow("计划维护"),
      benign: readRow("已排除良性"),
    },
    dataCardFunnel: funnelValues,
  };
})()`

// --- view helpers -----------------------------------------------------------

async function open(handle: ViewHandle, path: string): Promise<void> {
  setLabel(handle, path)
  await handle.view.navigate(new URL(path, BASE).href)
  await applyViewport(handle)
}

async function waitFor(handle: ViewHandle, expression: string, timeoutMs = 20000, label = "state"): Promise<unknown> {
  return (await handle.view.evaluate(waitForExpr(expression, timeoutMs, label))) as unknown
}

async function read(handle: ViewHandle, expression: string): Promise<unknown> {
  return (await handle.view.evaluate(expression)) as unknown
}

async function shoot(handle: ViewHandle, name: string): Promise<string> {
  const path = join(EVIDENCE_DIR, `${name}.png`)
  await Bun.write(path, await handle.view.screenshot())
  const size = statSync(path).size
  console.log(`SHOT ${name}.png (${(size / 1024).toFixed(0)} KB)`)
  if (size < 10240) throw new Error(`screenshot ${name}.png looks blank (${size} bytes)`)
  return `${name}.png`
}


async function shootAndRecord(handle: ViewHandle, name: string): Promise<void> {
  shots.push(await shoot(handle, name))
}

async function assertNoOverflow(handle: ViewHandle, scenario: ScenarioRecord, label: string): Promise<void> {
  const metrics = (await read(handle, overflowExpr)) as { scrollWidth: number; innerWidth: number }
  recordCheck(
    scenario,
    `no horizontal overflow at ${label}`,
    metrics.scrollWidth <= metrics.innerWidth,
    metrics,
  )
}

// ---------------------------------------------------------------------------
// Preflight
// ---------------------------------------------------------------------------

mkdirSync(EVIDENCE_DIR, { recursive: true })

// Ports must be free: never attach to a browser or server this run did not spawn.
for (const port of [PORT, CDP_PORT]) {
  let occupied = false
  try {
    const probe = await fetch(`http://${HOST}:${port}/`)
    occupied = probe.ok || probe.status < 500
  } catch {
    occupied = false
  }
  expect(!occupied, `port ${port} is already serving HTTP; refusing to run against processes this run does not own`)
}

const chromeExe = CHROME_CANDIDATES.find((candidate) => existsSync(candidate))
expect(chromeExe !== undefined, "no Chrome/Edge executable found (tried SMOKE_CHROME_EXE and the standard install paths); real-browser QA cannot run — FAIL LOUDLY, never skip")

const profileDir = await mkdtemp(join(tmpdir(), "windops-smoke-profile-"))
console.log(`Chrome: ${chromeExe}`)
console.log(`Temp profile: ${profileDir}`)

// Start the resources, and never leak them: if anything below throws (dist
// built with the wrong base, Chrome exiting early, CDP never ready), the
// catch kills exactly what this run spawned and rethrows.
let server: ReturnType<typeof Bun.serve> | null = null
let chrome: ReturnType<typeof Bun.spawn> | null = null
let cdpBrowserVersion = ""
try {
  server = startServer()
  console.log(`Serving ${DIST} on ${BASE} (GitHub-Pages-like 404.html fallback)`)

  const chromeArgs = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--no-proxy-server",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profileDir}`,
    "about:blank",
  ]
  chrome = Bun.spawn([chromeExe, ...chromeArgs], {
    env: process.env,
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  })
  console.log(`Chrome PID ${chrome.pid} launched on CDP ${CDP_PORT}`)

  let cdpVersion: { Browser?: string; webSocketDebuggerUrl?: string } | null = null
  // chrome.exe on Windows is a launcher that exits 0 right after handing off to
  // the real browser tree; readiness is the CDP endpoint, not the launcher.
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(CDP_VERSION_URL)
      if (response.ok) {
        cdpVersion = (await response.json()) as typeof cdpVersion
        break
      }
    } catch {
      // not ready yet
    }
    await Bun.sleep(250)
  }
  expect(cdpVersion !== null, `Chrome CDP endpoint ${CDP_VERSION_URL} never became ready`)
  expect(
    typeof cdpVersion?.webSocketDebuggerUrl === "string",
    "Chrome CDP endpoint did not expose a browser websocket",
  )
  cdpBrowserUrl = cdpVersion.webSocketDebuggerUrl as string
  cdpBrowserVersion = cdpVersion?.Browser ?? "unknown browser"
  console.log(`CDP ready: ${cdpBrowserVersion}`)
} catch (error) {
  // teardown() is hoisted; it kills exactly what this run spawned so far.
  await teardown()
  throw error
}

// ---------------------------------------------------------------------------
// Expected values computed with the same engine the browser runs
// ---------------------------------------------------------------------------

const expectedBundle = generateScenario(CUSTOM_CONFIG)
const expectedHistogram = {
  confirmed: 0,
  dataQuality: 0,
  external: 0,
  maintenance: 0,
  benign: 0,
}
for (const event of expectedBundle.events) {
  if (event.classification === "confirmed_anomaly") expectedHistogram.confirmed += 1
  else if (event.classification === "data_quality") expectedHistogram.dataQuality += 1
  else if (event.classification === "external_constraint") expectedHistogram.external += 1
  else if (event.classification === "maintenance") expectedHistogram.maintenance += 1
  else if (event.classification === "dismissed_benign") expectedHistogram.benign += 1
}
const expectedWorkOrder = expectedBundle.workOrders[0]

/** The work-order form renders dueTime through toDateTimeLocal (browser-local). */
function toDateTimeLocal(value: string): string {
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}
const expectedDueLocal = toDateTimeLocal(expectedWorkOrder.dueTime)
console.log("Expected generated bundle:", JSON.stringify({
  scenarioId: expectedBundle.scenarioId,
  funnel: expectedBundle.fleetSummary.convergenceFunnel,
  confirmed: expectedHistogram.confirmed,
  workOrders: expectedBundle.workOrders.map((order) => `${order.workOrderId}/${order.turbineId}/${order.priority}`),
  diagnostics: expectedBundle.diagnostics.map((diag) => `${diag.turbineId}/${diag.archetype}/${diag.reason}`),
}))

// A token whose payload decodes but fails validation (unknown turbine WT-99):
// the URL fallback path must show the notice, not a half-applied dataset.
const invalidTurbineToken = Buffer.from(
  canonicalJson({ ...CUSTOM_CONFIG, injections: [{ ...CUSTOM_CONFIG.injections[0], turbineId: "WT-99" }] }),
  "utf8",
).toString("base64url")
const corruptToken = "not-valid-base64-token"

// ---------------------------------------------------------------------------
// Scenario 1 — preset regression (smoke routes, R1 copy, ?demo=1, screenshots)
// ---------------------------------------------------------------------------

let desktop: ViewHandle
let mobile: ViewHandle
let desktopWidth = 0
let mobileWidth = 0
try {
  desktop = await createView(1440, 900, "desktop")
  mobile = await createView(390, 844, "mobile")
  desktopWidth = await setViewport(desktop)
  mobileWidth = await setViewport(mobile)
  console.log(`desktop innerWidth ${desktopWidth}, mobile innerWidth ${mobileWidth}`)
} catch (error) {
  await teardown()
  throw error
}

await runScenario("1", "preset regression on the built static site", async (scenario) => {
  // 1a. The existing five-route smoke harness, verbatim, against our server.
  const bunExe = Bun.which("bun") ?? process.execPath
  const smoke = Bun.spawn([bunExe, "run", "smoke"], {
    cwd: ROOT,
    env: { ...process.env, SMOKE_BASE_URL: BASE, SMOKE_CDP_VERSION_URL: CDP_VERSION_URL },
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
  })
  let smokeOutput = ""
  const decoder = new TextDecoder()
  const readStream = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      smokeOutput += decoder.decode(value)
    }
  }
  await Promise.all([readStream(smoke.stdout as ReadableStream<Uint8Array>), readStream(smoke.stderr as ReadableStream<Uint8Array>)])
  const smokeExit = await smoke.exited
  await Bun.write(join(EVIDENCE_DIR, "task-12-smoke-route.log"), smokeOutput)
  recordCheck(scenario, "bun run smoke: 5 preset routes + CTA + 0 console errors + 0 external requests", smokeExit === 0 && smokeOutput.includes("SMOKE PASS"), { exit: smokeExit, tail: smokeOutput.split("\n").slice(-3).join(" | ") })

  // 1b. Preset R1 truth: the UI shows the corrected ≥12 / baseline-mean copy
  // (RuleEvaluation on the diagnosis page) while events.json keeps its bytes.
  await open(desktop, "/diagnosis/wt-03")
  await waitFor(desktop, selectorPresent("[data-testid='diagnosis-page']"), 20000, "preset diagnosis page")
  const presetDiagnosis = (await read(desktop, diagnosisReadExpr)) as {
    r1Summary: string | null
    explanationLabel: string | null
    boundary: string | null
  }
  const r1Ok =
    presetDiagnosis.r1Summary !== null &&
    presetDiagnosis.r1Summary.includes("≥12") &&
    presetDiagnosis.r1Summary.includes("基线拟合均值") &&
    !presetDiagnosis.r1Summary.includes("≥6")
  recordCheck(scenario, "preset RuleEvaluation shows R1 ≥12 + baseline-mean (not ≥6)", r1Ok, presetDiagnosis.r1Summary)
  recordCheck(
    scenario,
    "preset explanation keeps the AI 草稿 chip",
    (presetDiagnosis.explanationLabel ?? "").includes("AI草稿") === true,
    presetDiagnosis.explanationLabel,
  )

  // The work-order EvidenceSummary renders the same corrected summary.
  await open(desktop, "/work-order/wo-03")
  await waitFor(desktop, selectorPresent("[data-testid='work-order-page']"), 20000, "preset work order")
  const woSummary = (await read(
    desktop,
    `(() => {
      const page = document.querySelector("[data-testid='work-order-page']");
      if (!page) return null;
      const dt = [...page.querySelectorAll("dt")].find((d) => d.textContent.trim() === "判定条件");
      const r1 = dt ? dt.nextElementSibling?.textContent.trim() ?? null : null;
      const label = [...page.querySelectorAll("span")].find((s) => (s.textContent ?? "").replace(/\\s+/g, "").includes("AI草稿"))?.textContent.replace(/\\s+/g, "") ?? null;
      return { r1, label, id: page.querySelector("[data-testid='work-order-id']")?.textContent?.trim() ?? null };
    })()`,
  )) as { r1: string | null; label: string | null; id: string | null }
  recordCheck(
    scenario,
    "preset work-order EvidenceSummary shows R1 ≥12 + baseline-mean (chip still AI 草稿)",
    woSummary.r1 !== null && woSummary.r1.includes("≥12") && woSummary.r1.includes("基线拟合均值") && !woSummary.r1.includes("≥6") && (woSummary.label ?? "").includes("AI草稿"),
    woSummary,
  )
  await shootAndRecord(desktop, "task-12-preset-diagnosis-wt03-1440")

  // 1c. ?demo=1 still works in preset mode (guided path + demo step aside).
  await open(desktop, "/?demo=1")
  await waitFor(desktop, selectorPresent("[data-testid='demo-step']"), 20000, "demo step aside")
  const demoPreset = (await read(desktop, `(() => ({
    guided: document.querySelector("[data-testid='guided-path']") !== null,
    step: document.querySelector("[data-testid='demo-step']")?.getAttribute("data-step") ?? null,
  }))()`)) as { guided: boolean; step: string | null }
  recordCheck(scenario, "?demo=1 preset: guided path + demo step 1 render", demoPreset.guided && demoPreset.step === "1", demoPreset)
  await shootAndRecord(desktop, "task-12-preset-demo-1440")

  // 1d. Preset fleet + data-model + work-order screenshots at 1440 and 390,
  // with overflow probes and the preset shift date.
  await open(desktop, "/fleet")
  await waitFor(desktop, fleetReadyExpr, 20000, "preset fleet")
  const presetFleet = (await read(desktop, fleetReadExpr)) as {
    queueCount: number
    confirmedKpi: number
    topbarDate: string | null
    primaryText: string | null
    primaryHref: string | null
    primaryTurbine: string | null
  }
  recordCheck(scenario, "preset fleet: queue 4 confirmed, CTA 查看 WT-03 证据链 → /diagnosis/wt-03", presetFleet.queueCount === PRESET_QUEUE_CONFIRMED && presetFleet.primaryText?.includes("查看 WT-03 证据链") === true && presetFleet.primaryHref === "/diagnosis/wt-03" && presetFleet.primaryTurbine === "WT-03", presetFleet)
  recordCheck(scenario, "preset TopBar date 2026-12-13", presetFleet.topbarDate === PRESET_DATE, presetFleet.topbarDate)
  await assertNoOverflow(desktop, scenario, "1440 preset fleet")
  await shootAndRecord(desktop, "task-12-preset-fleet-1440")
  await shootAndRecord(desktop, "task-12-preset-work-order-wo03-1440")

  await open(desktop, "/data-model")
  await waitFor(desktop, dataModelReadyExpr, 20000, "preset data model")
  const presetDataModel = (await read(desktop, dataModelReadExpr)) as {
    provenanceNote: string | null
    seed: string | null
    histogram: { confirmed: number }
    dataCardFunnel: number[] | null
  }
  recordCheck(
    scenario,
    "preset data model: seed 20261213, histogram 4 confirmed, no generated provenance note",
    presetDataModel.seed === "20261213" && presetDataModel.histogram.confirmed === 4 && presetDataModel.provenanceNote === null,
    presetDataModel,
  )
  await shootAndRecord(desktop, "task-12-preset-data-model-1440")

  for (const [handle, width] of [
    [mobile, mobileWidth],
    [desktop, desktopWidth],
  ] as const) {
    for (const path of ["/fleet", "/diagnosis/wt-03", "/work-order/wo-03", "/data-model"]) {
      await open(handle, path)
      const readySelector =
        path === "/fleet" ? "[data-testid='fleet-thesis']" : path === "/diagnosis/wt-03" ? "[data-testid='diagnosis-page']" : path === "/work-order/wo-03" ? "[data-testid='work-order-page']" : "[data-testid='data-model-page']"
      await waitFor(handle, selectorPresent(readySelector), 20000, `preset ${path}`)
      await assertNoOverflow(handle, scenario, `${width} preset ${path}`)
    }
  }
  await shootAndRecord(mobile, "task-12-preset-fleet-390")
  await shootAndRecord(mobile, "task-12-preset-diagnosis-wt03-390")
  await shootAndRecord(mobile, "task-12-preset-work-order-wo03-390")
  await shootAndRecord(mobile, "task-12-preset-data-model-390")

  // 1e. events.json bytes unchanged (checked again in the final gates).
  const gitDiff = Bun.spawnSync(["git", "diff", "--stat", "--", "public/data"], { cwd: ROOT })
  recordCheck(scenario, "public/data has no pending diff (events.json bytes unchanged)", gitDiff.stdout.toString().trim() === "", gitDiff.stdout.toString().trim())
})

// ---------------------------------------------------------------------------
// Scenario 2 — /scenario-lab at 1440 and 390
// ---------------------------------------------------------------------------

let labShareToken = ""
let customScenarioId = ""

await runScenario("2", "/scenario-lab renders, random-generates, applies, restores at 1440 and 390", async (scenario) => {
  const controls = `(() => {
    const required = ["scenario-lab", "scenario-mode-banner", "scenario-mode-badge", "scenario-seed-input", "random-seed", "random-scenario", "add-injection", "apply-scenario"];
    const missing = required.filter((id) => document.querySelector("[data-testid='" + id + "']") === null);
    return missing.length === 0 ? { ok: true, badge: document.querySelector("[data-testid='scenario-mode-badge']")?.textContent.replace(/\\s+/g, "").trim() } : { ok: false, missing };
  })()`

  for (const [handle, width] of [
    [desktop, desktopWidth],
    [mobile, mobileWidth],
  ] as const) {
    const tag = `${width}`

    // Preset-mode lab.
    await open(handle, "/scenario-lab")
    await waitFor(handle, selectorPresent("[data-testid='scenario-lab']"), 20000, `lab ${tag}`)
    const presetControls = (await read(handle, controls)) as { ok: boolean; missing?: string[]; badge?: string }
    recordCheck(scenario, `lab ${tag}: controls present, preset badge`, presetControls.ok && presetControls.badge?.includes("预置场景") === true, presetControls)
    await assertNoOverflow(handle, scenario, `${tag} lab preset`)
    await shootAndRecord(handle, `task-12-preset-scenario-lab-${tag}`)

    // 随机生成 fills the editor, 生成并应用 swaps the dataset.
    await handle.view.evaluate(clickExpr("[data-testid='random-scenario']"))
    await waitFor(handle, selectorPresent("[data-testid='injection-list']"), 20000, `random rows ${tag}`)
    await handle.view.evaluate(clickExpr("[data-testid='apply-scenario']"))
    const applied = (await waitFor(handle, labSummaryExpr, 30000, `applied summary ${tag}`)) as {
      badge: string
      funnel: number[]
      workOrderCount: number
      scenarioId: string
    }
    recordCheck(
      scenario,
      `lab ${tag}: 随机生成 → 生成并应用 → summary + 自定义场景 badge`,
      applied.badge?.includes("自定义场景") === true && applied.funnel.length === 4 && applied.scenarioId !== "",
      applied,
    )
    await assertNoOverflow(handle, scenario, `${tag} lab generated`)
    await shootAndRecord(handle, `task-12-lab-random-${tag}`)

    // 恢复预置 returns to the shipped dataset.
    await handle.view.evaluate(clickExpr("[data-testid='restore-preset']"))
    const restored = (await waitFor(
      handle,
      `(() => {
        const badge = document.querySelector("[data-testid='scenario-mode-badge']")?.textContent.replace(/\\s+/g, "").trim();
        return badge && badge.includes("预置场景") ? { badge, summary: document.querySelector("[data-testid='scenario-summary']") !== null } : null;
      })()`,
      20000,
      `restored ${tag}`,
    )) as { badge: string; summary: boolean }
    recordCheck(scenario, `lab ${tag}: 恢复预置 → badge 预置场景, summary gone`, restored.badge.includes("预置场景") && restored.summary === false, restored)
  }
})

// ---------------------------------------------------------------------------
// Scenario 3 — custom R1 on WT-05: cross-artifact equality everywhere
// ---------------------------------------------------------------------------

await runScenario("3", "custom R1 on WT-05: every artifact follows the generated scenario", async (scenario) => {
  // Build the config through the form: seed, one row, turbine WT-05, apply.
  await open(desktop, "/scenario-lab")
  await waitFor(desktop, selectorPresent("[data-testid='scenario-lab']"), 20000, "lab preset")
  await desktop.view.evaluate(setInputValueExpr("[data-testid='scenario-seed-input']", String(CUSTOM_SEED)))
  await desktop.view.evaluate(clickExpr("[data-testid='add-injection']"))
  await waitFor(desktop, selectorPresent("[data-testid='injection-row']"), 20000, "new injection row")
  await desktop.view.evaluate(setSelectByLabelExpr("[data-testid='injection-row']", "机组", "WT-05"))
  await desktop.view.evaluate(clickExpr("[data-testid='apply-scenario']"))
  const summary = (await waitFor(desktop, labSummaryExpr, 30000, "custom applied summary")) as {
    workOrderCount: number
    seed: string
    durationMs: number
    scenarioId: string
    funnel: number[]
    shareUrl: string | null
    diagnostics: string[]
    banner: string
    badge: string
  }
  customScenarioId = summary.scenarioId
  const shareTokenMatch = summary.shareUrl?.match(/[?&]scenario=([^&#]+)/)
  labShareToken = shareTokenMatch ? (shareTokenMatch[1] as string) : ""
  recordCheck(
    scenario,
    "lab: custom config applied, funnel 64/1/1/1, WO 1, diagnostics ok",
    summary.funnel.every((value, index) => value === Object.values(expectedBundle.fleetSummary.convergenceFunnel)[index]) &&
      summary.workOrderCount === expectedBundle.workOrders.length &&
      summary.scenarioId === expectedBundle.scenarioId &&
      summary.diagnostics.some((row) => row.includes("ok")),
    summary,
  )
  await shootAndRecord(desktop, "task-12-generated-scenario-lab-1440")

  // Fleet: queue-count, confirmed KPI, funnel, WO KPI, TopBar date, sidebar,
  // primary action target — all equal to the generated bundle.
  await open(desktop, "/fleet")
  await waitFor(desktop, fleetReadyExpr, 20000, "generated fleet")
  const fleet = (await read(desktop, fleetReadExpr)) as {
    queueCount: number
    confirmedKpi: number
    confirmedWorkOrderKpi: number
    funnel: { raw: number; events: number; nonBenign: number; confirmed: number }
    topbarDate: string | null
    sidebar: { label: string; href: string }[]
    primaryText: string | null
    primaryHref: string | null
    primaryTurbine: string | null
  }
  recordCheck(
    scenario,
    "fleet: queue-count == confirmed KPI == funnel.confirmed == 1",
    fleet.queueCount === expectedHistogram.confirmed && fleet.confirmedKpi === expectedHistogram.confirmed && fleet.funnel.confirmed === expectedHistogram.confirmed,
    { queueCount: fleet.queueCount, confirmedKpi: fleet.confirmedKpi, funnel: fleet.funnel },
  )
  recordCheck(
    scenario,
    "fleet: funnel stages equal the generated bundle (64/1/1/1)",
    fleet.funnel.raw === expectedBundle.fleetSummary.convergenceFunnel.rawAlarms &&
      fleet.funnel.events === expectedBundle.fleetSummary.convergenceFunnel.events &&
      fleet.funnel.nonBenign === expectedBundle.fleetSummary.convergenceFunnel.nonBenign &&
      fleet.funnel.confirmed === expectedBundle.fleetSummary.convergenceFunnel.confirmed,
    fleet.funnel,
  )
  recordCheck(
    scenario,
    "fleet: 确认异常工单 KPI equals bundle work orders",
    fleet.confirmedWorkOrderKpi === expectedBundle.workOrders.length,
    fleet.confirmedWorkOrderKpi,
  )
  recordCheck(
    scenario,
    "fleet: primary action targets WT-05 (/diagnosis/wt-05)",
    fleet.primaryTurbine === "WT-05" && fleet.primaryHref === "/diagnosis/wt-05" && fleet.primaryText?.includes("查看 WT-05 证据链") === true,
    fleet,
  )
  recordCheck(
    scenario,
    "fleet: sidebar 单机诊断/工单建议 follow the generated scenario",
    fleet.sidebar.some((item) => item.label === "单机诊断" && item.href === "/diagnosis/wt-05") &&
      fleet.sidebar.some((item) => item.label === "工单建议" && item.href === `/work-order/${expectedWorkOrder.workOrderId.toLowerCase()}`),
    fleet.sidebar,
  )
  recordCheck(scenario, "fleet: TopBar date is the scenario end 2026-01-30", fleet.topbarDate === GENERATED_DATE, fleet.topbarDate)
  await assertNoOverflow(desktop, scenario, "1440 generated fleet")
  await shootAndRecord(desktop, "task-12-generated-fleet-1440")

  // Diagnosis: generated rule template, no preset WT-03 prose.
  await open(desktop, "/diagnosis/wt-05")
  const diagnosis = (await waitFor(desktop, diagnosisReadExpr, 20000, "generated diagnosis")) as {
    turbineId: string
    falsePositive: string
    primaryHref: string | null
    primaryText: string | null
    r1Summary: string | null
    explanationLabel: string | null
    boundary: string | null
    stains: string[]
    generatedTemplate: boolean
  }
  recordCheck(
    scenario,
    "diagnosis: WT-05 page, primary action → generated work order",
    diagnosis.turbineId === "WT-05" && diagnosis.primaryHref === `/work-order/${expectedWorkOrder.workOrderId.toLowerCase()}` && diagnosis.primaryText?.includes("生成工单建议") === true,
    diagnosis,
  )
  recordCheck(
    scenario,
    "diagnosis: generated template label + boundary, R1 copy ≥12",
    diagnosis.generatedTemplate === true &&
      diagnosis.explanationLabel?.includes("规则模板生成") === true &&
      diagnosis.boundary?.includes("规则与证据模板生成") === true &&
      diagnosis.r1Summary?.includes("≥12") === true,
    { label: diagnosis.explanationLabel, boundary: diagnosis.boundary, r1: diagnosis.r1Summary },
  )
  recordCheck(
    scenario,
    "diagnosis: no preset WT-03 narrative literals leak",
    diagnosis.stains.length === 0,
    diagnosis.stains,
  )
  await assertNoOverflow(desktop, scenario, "1440 generated diagnosis")
  await shootAndRecord(desktop, "task-12-generated-diagnosis-wt05-1440")

  // Work order: generated id, template label, scenario-relative due time.
  await open(desktop, `/work-order/${expectedWorkOrder.workOrderId.toLowerCase()}`)
  const workOrder = (await waitFor(desktop, workOrderReadExpr, 20000, "generated work order")) as {
    workOrderId: string | null
    turbineId: string | null
    saveState: string | null
    dueTime: string | null
    acceptPresent: boolean
    generatedLabel: boolean
    presetLabel: boolean
  }
  recordCheck(
    scenario,
    "work order: generated WO-EVT-01 on WT-05, accept action present",
    workOrder.workOrderId === expectedWorkOrder.workOrderId && workOrder.turbineId === "WT-05" && workOrder.acceptPresent === true,
    workOrder,
  )
  recordCheck(
    scenario,
    "work order: 规则模板生成 label (never AI 草稿), due time = scenario end + 7d (datetime-local)",
    workOrder.generatedLabel === true && workOrder.presetLabel === false && workOrder.dueTime === expectedDueLocal,
    { dueTime: workOrder.dueTime, expected: expectedDueLocal, raw: expectedWorkOrder.dueTime },
  )
  await assertNoOverflow(desktop, scenario, "1440 generated work order")
  await shootAndRecord(desktop, "task-12-generated-work-order-1440")

  // Data model: provenance, seed, histogram, funnel from the scenario.
  await open(desktop, "/data-model")
  await waitFor(desktop, dataModelReadyExpr, 20000, "generated data model")
  const dataModel = (await read(desktop, dataModelReadExpr)) as {
    provenanceNote: string | null
    seed: string | null
    histogram: { confirmed: number; dataQuality: number; external: number; maintenance: number; benign: number }
    dataCardFunnel: number[] | null
  }
  recordCheck(
    scenario,
    "data model: provenance note + scenario seed + histogram equals bundle",
    dataModel.provenanceNote === "非预置场景，合成数据" &&
      dataModel.seed === String(CUSTOM_SEED) &&
      JSON.stringify(dataModel.histogram) === JSON.stringify(expectedHistogram) &&
      JSON.stringify(dataModel.dataCardFunnel) === JSON.stringify(Object.values(expectedBundle.fleetSummary.convergenceFunnel)),
    dataModel,
  )
  await assertNoOverflow(desktop, scenario, "1440 generated data model")
  await shootAndRecord(desktop, "task-12-generated-data-model-1440")

  // The same generated pages at 390 (storage carries the config).
  for (const path of ["/scenario-lab", "/fleet", "/diagnosis/wt-05", `/work-order/${expectedWorkOrder.workOrderId.toLowerCase()}`, "/data-model"]) {
    await open(mobile, path)
    const readySelector = path === "/scenario-lab" ? "[data-testid='scenario-lab']" : path === "/fleet" ? "[data-testid='fleet-thesis']" : path.startsWith("/diagnosis") ? "[data-testid='diagnosis-page']" : path.startsWith("/work-order") ? "[data-testid='work-order-page']" : "[data-testid='data-model-page']"
    await waitFor(mobile, selectorPresent(readySelector), 20000, `generated ${path} at 390`)
    await assertNoOverflow(mobile, scenario, `390 generated ${path}`)
  }
  await shootAndRecord(mobile, "task-12-generated-scenario-lab-390")
  await shootAndRecord(mobile, "task-12-generated-fleet-390")
  await shootAndRecord(mobile, "task-12-generated-diagnosis-wt05-390")
  await shootAndRecord(mobile, "task-12-generated-work-order-390")
  await shootAndRecord(mobile, "task-12-generated-data-model-390")
})

// ---------------------------------------------------------------------------
// Scenario 4 — invalid configs never half-apply
// ---------------------------------------------------------------------------

await runScenario("4", "invalid configs show inline role=alert errors, dataset stays rendered", async (scenario) => {
  // The generated scenario from scenario 3 is active; every failed apply
  // must keep it (no half-apply).
  await open(desktop, "/scenario-lab")
  const before = (await waitFor(desktop, labSummaryExpr, 20000, "lab before invalid applies")) as { scenarioId: string; badge: string }

  // 4a. Seed -1.
  await desktop.view.evaluate(setInputValueExpr("[data-testid='scenario-seed-input']", "-1"))
  await desktop.view.evaluate(clickExpr("[data-testid='apply-scenario']"))
  const seedError = (await waitFor(desktop, selectorPresent("#scenario-seed-error"), 10000, "seed error")) as { text: string }
  recordCheck(scenario, "seed -1 → inline role=alert field error", seedError.text.trim().length > 0, seedError.text.trim())
  const afterSeed = (await read(desktop, labSummaryExpr)) as { scenarioId: string; badge: string }
  recordCheck(
    scenario,
    "seed -1: previous generated dataset still active (same scenarioId)",
    afterSeed.scenarioId === before.scenarioId && afterSeed.badge?.includes("自定义场景") === true,
    { before: before.scenarioId, after: afterSeed.scenarioId },
  )
  await shootAndRecord(desktop, "task-12-invalid-seed-1440")

  // 4b. Magnitude out of band (R1 oilResidualC 50, band is 10–12).
  await desktop.view.evaluate(setInputValueExpr("[data-testid='scenario-seed-input']", String(CUSTOM_SEED)))
  await desktop.view.evaluate(setInputByLabelExpr("[data-testid='injection-row']", "油温残差", "50"))
  await desktop.view.evaluate(clickExpr("[data-testid='apply-scenario']"))
  const magnitudeError = (await waitFor(
    desktop,
    `(() => { const alert = document.querySelector("[data-testid='injection-row'] [role='alert']"); return alert ? { text: alert.textContent.trim() } : null })()`,
    10000,
    "magnitude error",
  )) as { text: string }
  recordCheck(scenario, "magnitude 50 → inline role=alert error in the row", magnitudeError.text.trim().length > 0, magnitudeError.text.trim())
  const afterMagnitude = (await read(desktop, labSummaryExpr)) as { scenarioId: string; badge: string }
  recordCheck(
    scenario,
    "magnitude out of band: previous dataset still active",
    afterMagnitude.scenarioId === before.scenarioId && afterMagnitude.badge?.includes("自定义场景") === true,
    { before: before.scenarioId, after: afterMagnitude.scenarioId },
  )

  // 4c. Corrupt ?scenario= token → fallback notice + preset, no half-apply.
  await open(desktop, `/fleet?scenario=${encodeURIComponent(corruptToken)}`)
  const corruptFallback = (await waitFor(
    desktop,
    `(() => {
      const notice = document.querySelector("[data-testid='scenario-notice']");
      const badge = document.querySelector("[data-testid='scenario-mode-badge']")?.textContent.replace(/\\s+/g, "").trim();
      const queue = document.querySelector("[data-testid='queue-count']")?.textContent.match(/-?\\d+/)?.[0];
      return notice && badge && queue !== undefined ? { notice: notice.textContent.trim(), badge, queue: Number(queue) } : null;
    })()`,
    20000,
    "corrupt token fallback",
  )) as { notice: string; badge: string; queue: number }
  recordCheck(
    scenario,
    "corrupt ?scenario= → notice + preset rendered",
    corruptFallback.badge.includes("预置场景") && corruptFallback.notice.includes("回退到预置场景") && corruptFallback.queue === PRESET_QUEUE_CONFIRMED,
    corruptFallback,
  )
  await shootAndRecord(desktop, "task-12-corrupt-token-1440")

  // 4d. Decodable token whose payload fails validation (unknown turbine).
  await open(desktop, `/fleet?scenario=${encodeURIComponent(invalidTurbineToken)}`)
  const invalidFallback = (await waitFor(
    desktop,
    `(() => {
      const notice = document.querySelector("[data-testid='scenario-notice']");
      const badge = document.querySelector("[data-testid='scenario-mode-badge']")?.textContent.replace(/\\s+/g, "").trim();
      const queue = document.querySelector("[data-testid='queue-count']")?.textContent.match(/-?\\d+/)?.[0];
      return notice && badge && queue !== undefined ? { notice: notice.textContent.trim(), badge, queue: Number(queue) } : null;
    })()`,
    20000,
    "invalid turbine token fallback",
  )) as { notice: string; badge: string; queue: number }
  recordCheck(
    scenario,
    "unknown-turbine token → notice + preset rendered",
    invalidFallback.badge.includes("预置场景") && invalidFallback.notice.includes("场景参数无效") && invalidFallback.queue === PRESET_QUEUE_CONFIRMED,
    invalidFallback,
  )
})

// ---------------------------------------------------------------------------
// Scenario 5 — persistence and share links
// ---------------------------------------------------------------------------

await runScenario("5", "reload keeps the scenario; share URL reproduces it; corrupt link falls back", async (scenario) => {
  // 5a. localStorage keeps the generated scenario across reloads.
  await open(desktop, "/fleet")
  await waitFor(desktop, fleetReadyExpr, 20000, "generated fleet first load")
  const firstLoad = (await read(desktop, fleetReadExpr)) as { queueCount: number; topbarDate: string | null }
  await open(desktop, "/fleet") // fresh document load = reload
  await waitFor(desktop, fleetReadyExpr, 20000, "generated fleet reload")
  const secondLoad = (await read(desktop, fleetReadExpr)) as { queueCount: number; topbarDate: string | null }
  recordCheck(
    scenario,
    "reload keeps generated badge/counts (storage)",
    firstLoad.queueCount === expectedHistogram.confirmed && secondLoad.queueCount === expectedHistogram.confirmed && secondLoad.topbarDate === GENERATED_DATE,
    { first: firstLoad.queueCount, second: secondLoad.queueCount },
  )

  // 5b. Share URL in a fresh context reproduces the same counts.
  expect(labShareToken !== "", "scenario 3 did not capture a share token")
  const fresh = await createView(1440, 900, "share-fresh")
  await setViewport(fresh)
  await open(fresh, "/fleet")
  await fresh.view.evaluate("(() => { localStorage.clear(); return true })()")
  await open(fresh, `/scenario-lab?scenario=${encodeURIComponent(labShareToken)}`)
  const shared = (await waitFor(fresh, labSummaryExpr, 30000, "shared lab summary")) as {
    scenarioId: string
    funnel: number[]
    workOrderCount: number
    seed: string
  }
  recordCheck(
    scenario,
    "share URL in a cleared context reproduces the same scenarioId/counts",
    shared.scenarioId === customScenarioId && JSON.stringify(shared.funnel) === JSON.stringify(Object.values(expectedBundle.fleetSummary.convergenceFunnel)) && shared.workOrderCount === expectedBundle.workOrders.length,
    shared,
  )
  // The share link's scenario lives in provider memory: in-app navigation
  // (sidebar, like a user) keeps it; a fresh load without the query falls
  // back to preset by design. Click through the app, then read the fleet.
  await fresh.view.evaluate(clickExpr("a[href='/fleet']"))
  await waitFor(fresh, fleetReadyExpr, 20000, "shared fleet via in-app navigation")
  const sharedFleet = (await read(fresh, fleetReadExpr)) as { queueCount: number; topbarDate: string | null }
  recordCheck(
    scenario,
    "in-app navigation from the share link keeps the generated counts",
    sharedFleet.queueCount === expectedHistogram.confirmed && sharedFleet.topbarDate === GENERATED_DATE,
    sharedFleet,
  )

  // 5c. Corrupt link in a fresh context falls back to the preset with a notice.
  await fresh.view.evaluate("(() => { localStorage.clear(); return true })()")
  await open(fresh, `/fleet?scenario=${encodeURIComponent(corruptToken)}`)
  const corruptFresh = (await waitFor(
    fresh,
    `(() => {
      const notice = document.querySelector("[data-testid='scenario-notice']");
      const badge = document.querySelector("[data-testid='scenario-mode-badge']")?.textContent.replace(/\\s+/g, "").trim();
      const queue = document.querySelector("[data-testid='queue-count']")?.textContent.match(/-?\\d+/)?.[0];
      return notice && badge && queue !== undefined ? { notice: notice.textContent.trim(), badge, queue: Number(queue) } : null;
    })()`,
    20000,
    "corrupt fresh fallback",
  )) as { notice: string; badge: string; queue: number }
  recordCheck(
    scenario,
    "corrupt link, cleared context → preset + visible notice",
    corruptFresh.badge.includes("预置场景") && corruptFresh.notice.includes("回退到预置场景") && corruptFresh.queue === PRESET_QUEUE_CONFIRMED,
    corruptFresh,
  )
})

// ---------------------------------------------------------------------------
// Scenario 6 — scenario switch resets page-local edits
// ---------------------------------------------------------------------------

await runScenario("6", "scenario switch resets work-order edits and false-positive flags", async (scenario) => {
  // Storage was cleared by scenario 5's fresh-context probes → preset mode.
  // 6a. Edit the preset work order; the flag must say edited.
  await open(desktop, "/work-order/wo-03")
  await waitFor(desktop, selectorPresent("[data-testid='work-order-page']"), 20000, "preset work order")
  await desktop.view.evaluate(setInputValueExpr("[data-testid='notes-input']", "QA 重置语义测试"))
  const edited = (await read(desktop, workOrderReadExpr)) as { saveState: string | null; notesValue: string | null }
  recordCheck(scenario, "work-order edit flips data-save-state to edited", edited.saveState === "edited", edited)

  // 6b. Flag WT-03 as a false positive.
  await open(desktop, "/diagnosis/wt-03")
  await waitFor(desktop, selectorPresent("[data-testid='diagnosis-page']"), 20000, "preset diagnosis")
  await desktop.view.evaluate(clickExpr("[data-testid='false-positive-action']"))
  const flagged = (await waitFor(
    desktop,
    `(() => { const page = document.querySelector("[data-testid='diagnosis-page']"); return page && page.getAttribute("data-false-positive") === "true" ? { flagged: true } : null })()`,
    10000,
    "false positive flag",
  )) as { flagged: boolean }
  recordCheck(scenario, "false-positive action flips data-false-positive to true", flagged.flagged === true)

  // 6c. Switch the scenario (in-app apply, same SPA session).
  await open(desktop, "/scenario-lab")
  await waitFor(desktop, selectorPresent("[data-testid='scenario-lab']"), 20000, "lab for switch")
  await desktop.view.evaluate(setInputValueExpr("[data-testid='scenario-seed-input']", String(CUSTOM_SEED)))
  await desktop.view.evaluate(clickExpr("[data-testid='add-injection']"))
  await waitFor(desktop, selectorPresent("[data-testid='injection-row']"), 20000, "row for switch")
  await desktop.view.evaluate(setSelectByLabelExpr("[data-testid='injection-row']", "机组", "WT-05"))
  await desktop.view.evaluate(clickExpr("[data-testid='apply-scenario']"))
  await waitFor(desktop, labSummaryExpr, 30000, "switched summary")

  // 6d. The generated work order starts clean; the generated diagnosis has
  // no false-positive flag.
  await open(desktop, `/work-order/${expectedWorkOrder.workOrderId.toLowerCase()}`)
  const resetOrder = (await waitFor(desktop, workOrderReadExpr, 20000, "generated work order after switch")) as { saveState: string | null; notesValue: string | null }
  recordCheck(
    scenario,
    "after scenario switch data-save-state is clean (no stale edit)",
    resetOrder.saveState === "clean" && (resetOrder.notesValue ?? "") === "",
    resetOrder,
  )
  await open(desktop, "/diagnosis/wt-05")
  const resetFlag = (await waitFor(desktop, diagnosisReadExpr, 20000, "generated diagnosis after switch")) as { falsePositive: string }
  recordCheck(scenario, "after scenario switch data-false-positive is false", resetFlag.falsePositive === "false", resetFlag.falsePositive)
})

// ---------------------------------------------------------------------------
// Scenario 7 — performance: 20 generate+apply runs, p90 ≤ 300 ms
// ---------------------------------------------------------------------------

const perfSamples: { seed: number; wallMs: number; durationMs: number }[] = []

await runScenario("7", "20 generate+apply runs via performance.now, p90 ≤ 300 ms", async (scenario) => {
  await open(desktop, "/scenario-lab")
  await waitFor(desktop, selectorPresent("[data-testid='scenario-lab']"), 20000, "lab for perf")

  const measureExpr = (seed: number) => `(() => new Promise((resolve, reject) => {
    const apply = document.querySelector("[data-testid='apply-scenario']");
    if (!apply) return reject(new Error("apply button missing"));
    const seedSeen = () => [...document.querySelectorAll("[data-testid='scenario-mode-banner'] span")].some((s) => s.textContent.trim() === ${JSON.stringify(`种子 ${seed}`)});
    const t0 = performance.now();
    apply.click();
    const observer = new MutationObserver(() => {
      if (!seedSeen()) return;
      const summary = document.querySelector("[data-testid='scenario-summary']");
      const dds = summary ? [...summary.querySelectorAll("dd")] : [];
      observer.disconnect();
      clearTimeout(timeout);
      resolve({ wallMs: performance.now() - t0, durationMs: Number((dds[2]?.textContent || "").replace(/[^0-9]/g, "")) });
    });
    const timeout = setTimeout(() => { observer.disconnect(); reject(new Error("apply did not commit within 20s")); }, 20000);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
  }))()`

  for (const seed of PERF_SEEDS) {
    await desktop.view.evaluate(setInputValueExpr("[data-testid='scenario-seed-input']", String(seed)))
    const sample = (await desktop.view.evaluate(measureExpr(seed))) as { wallMs: number; durationMs: number }
    perfSamples.push({ seed, wallMs: Math.round(sample.wallMs * 10) / 10, durationMs: sample.durationMs })
    console.log(`PERF seed ${seed}: wall ${perfSamples[perfSamples.length - 1].wallMs} ms, generator ${sample.durationMs} ms`)
  }
  recordCheck(scenario, "20 generate+apply samples recorded", perfSamples.length === 20, perfSamples)

  const sorted = [...perfSamples].sort((a, b) => a.wallMs - b.wallMs)
  const p90 = sorted[Math.floor(sorted.length * 0.9) - 1] ?? sorted[sorted.length - 1]
  const generatorSorted = [...perfSamples].sort((a, b) => a.durationMs - b.durationMs)
  const generatorP90 = generatorSorted[Math.floor(generatorSorted.length * 0.9) - 1] ?? generatorSorted[generatorSorted.length - 1]
  recordCheck(
    scenario,
    `p90 wall-clock generate+apply ≤ 300 ms (measured p90 ${p90.wallMs} ms; generator-internal p90 ${generatorP90.durationMs} ms)`,
    p90.wallMs <= 300,
    { p90WallMs: p90.wallMs, p90GeneratorMs: generatorP90.durationMs, maxWallMs: sorted[sorted.length - 1].wallMs },
  )
})

// ---------------------------------------------------------------------------
// Scenario 8 — ?scenario= deep link through the 404.html fallback
// ---------------------------------------------------------------------------

await runScenario("8", "?scenario= deep link renders through 404.html (GitHub-Pages semantics)", async (scenario) => {
  expect(labShareToken !== "", "scenario 3 did not capture a share token")
  await open(desktop, "/fleet")
  await desktop.view.evaluate("(() => { localStorage.clear(); return true })()")
  const servedBefore = servedStatus.get("/diagnosis/wt-05")?.count ?? 0
  const deepLink = `/diagnosis/wt-05?scenario=${encodeURIComponent(labShareToken)}`
  await open(desktop, deepLink)
  const deep = (await waitFor(desktop, diagnosisReadExpr, 30000, "deep-linked diagnosis")) as {
    turbineId: string
    primaryHref: string | null
    r1Summary: string | null
    generatedTemplate: boolean
  }
  const served = servedStatus.get("/diagnosis/wt-05")
  recordCheck(
    scenario,
    "deep link through 404.html renders generated /diagnosis/wt-05",
    deep.turbineId === "WT-05" && deep.primaryHref === `/work-order/${expectedWorkOrder.workOrderId.toLowerCase()}` && deep.generatedTemplate === true,
    deep,
  )
  recordCheck(
    scenario,
    "the server answered the deep link with 404.html (GitHub-Pages semantics)",
    served?.status === 404 && (served?.count ?? 0) > servedBefore,
    { served, servedBefore },
  )
  await shootAndRecord(desktop, "task-12-deep-link-404-1440")
})

// ---------------------------------------------------------------------------
// Global console/network gate + evidence write + teardown
// ---------------------------------------------------------------------------

async function teardown() {
  // Every step is defensive: a preflight failure may leave parts unborn.
  // 1. Close every view this run created.
  for (const handle of views) {
    try {
      handle.view.close()
    } catch {
      // already gone
    }
  }
  cleanupReceipt.viewsClosed = views.length

  // 2. Stop the static server and read the port back.
  try {
    server?.stop(true)
  } catch {
    // not started
  }
  let siteDown = false
  try {
    await fetch(`${BASE}/`)
  } catch {
    siteDown = true
  }
  cleanupReceipt.siteDown = siteDown

  // 3. Kill the Chrome process tree this run spawned (matched by the unique
  //    temp-profile marker, never by the short-lived launcher pid), then
  //    read the CDP endpoint back.
  const killedPids = killChromeTree(basename(profileDir))
  cleanupReceipt.chromePidsKilled = killedPids
  cleanupReceipt.chromeLauncherPid = typeof chrome !== "undefined" && chrome ? chrome.pid : null
  let cdpDown = false
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await fetch(CDP_VERSION_URL)
      await Bun.sleep(250)
    } catch {
      cdpDown = true
      break
    }
  }
  cleanupReceipt.cdpDown = cdpDown

  // 4. Remove the temp Chrome profile.
  let profileRemoved = false
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      rmSync(profileDir, { recursive: true, force: true })
      profileRemoved = !existsSync(profileDir)
      if (profileRemoved) break
    } catch {
      await Bun.sleep(300)
    }
  }
  cleanupReceipt.profileRemoved = profileRemoved
  cleanupReceipt.profileDir = profileDir
}

try {
  // Global zero-error gates.
  const consoleScenario: ScenarioRecord = { id: "global", name: "console/network gates", status: "pass", checks: [] }
  recordCheck(
    consoleScenario,
    "zero console errors across every scenario and view",
    consoleErrors.length === 0,
    consoleErrors.slice(0, 10),
  )
  recordCheck(
    consoleScenario,
    "zero external requests across every scenario and view",
    externalRequests.length === 0,
    externalRequests.slice(0, 10),
  )
  if (consoleScenario.checks.some((check) => !check.pass)) consoleScenario.status = "fail"
  scenarios.push(consoleScenario)

  const anyFail = scenarios.some((scenario) => scenario.status !== "pass")
  const result = {
    task: "Todo 12 — real-browser QA on the built static site (preset + generated)",
    bunVersion: Bun.version,
    chrome: { exe: chromeExe, pid: chrome.pid, cdp: CDP_VERSION_URL, browser: cdpBrowserVersion },
    server: { baseUrl: BASE, semantics: "static dist with GitHub-Pages-like 404.html fallback on 127.0.0.1:4173", servedStatus: Object.fromEntries(servedStatus) },
    viewport: { requested: { desktop: 1440, mobile: 390 }, measured: { desktop: desktopWidth, mobile: mobileWidth } },
    expectedGeneratedBundle: {
      config: CUSTOM_CONFIG,
      scenarioId: expectedBundle.scenarioId,
      funnel: expectedBundle.fleetSummary.convergenceFunnel,
      histogram: expectedHistogram,
      workOrders: expectedBundle.workOrders.map((order) => ({ id: order.workOrderId, turbineId: order.turbineId, priority: order.priority, dueTime: order.dueTime })),
    },
    scenarios: scenarios.map((scenario) => ({
      id: scenario.id,
      name: scenario.name,
      status: scenario.status,
      checks: scenario.checks,
      error: scenario.error ?? null,
    })),
    performance: { samples: perfSamples, budgetMs: 300 },
    consoleErrors,
    externalRequests,
    sameOriginRequests: Object.fromEntries(sameOriginRequests),
    screenshots: shots,
    cleanup: cleanupReceipt,
    pass: !anyFail,
  }

  await teardown()
  result.cleanup = cleanupReceipt
  await Bun.write(join(EVIDENCE_DIR, "task-12-scenario-smoke.json"), JSON.stringify(result, null, 2))
  console.log(`\nCleanup receipt: ${JSON.stringify(cleanupReceipt)}`)
  if (!cleanupReceipt.siteDown || !cleanupReceipt.cdpDown || !cleanupReceipt.profileRemoved) {
    hardFailures.push("cleanup incomplete — see receipt")
  }

  console.log(`\n${anyFail ? "SCENARIO SMOKE FAILED" : "SCENARIO SMOKE PASS"}: ${scenarios.filter((s) => s.status === "pass").length}/${scenarios.length} scenarios passed; ${consoleErrors.length} console errors; ${externalRequests.length} external requests.`)
  if (anyFail || hardFailures.length > 0) process.exit(1)
} catch (error) {
  await teardown()
  console.error(`FATAL: ${error instanceof Error ? error.message : String(error)}`)
  console.error(`Cleanup receipt: ${JSON.stringify(cleanupReceipt)}`)
  process.exit(1)
}
