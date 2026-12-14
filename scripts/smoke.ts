const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:4173"
const previewOrigin = new URL(baseUrl).origin
const cdpVersionUrl = process.env.SMOKE_CDP_VERSION_URL ?? "http://127.0.0.1:9222/json/version"

type RouteCheck = {
  path: string
  heading: string
  readySelector: string
  actionSelector: string
  actionText: string
  actionHref?: string
}

type RouteResult = {
  route: string
  access: "direct-url"
  heading: string
  action: string
  actionHref: string | null
  sameOriginRequests: number
  status: "pass"
}

type ConsoleError = {
  route: string
  text: string
}

type ExternalRequest = {
  route: string
  url: string
}

type NetworkRequestEvent = Event & {
  data?: {
    request?: {
      url?: string
    }
  }
}

const routes: RouteCheck[] = [
  {
    path: "/",
    heading: "全场总览",
    readySelector: "[data-testid='fleet-thesis']",
    actionSelector: "[data-testid='primary-action']",
    actionText: "查看 WT-03 证据链",
    actionHref: "/diagnosis/wt-03",
  },
  {
    path: "/fleet",
    heading: "全场总览",
    readySelector: "[data-testid='fleet-thesis']",
    actionSelector: "[data-testid='primary-action']",
    actionText: "查看 WT-03 证据链",
    actionHref: "/diagnosis/wt-03",
  },
  {
    path: "/diagnosis/wt-03",
    heading: "WT-03 单机诊断",
    readySelector: "[data-testid='diagnosis-page']",
    actionSelector: "[data-testid='primary-action']",
    actionText: "生成工单建议",
    actionHref: "/work-order/wo-03",
  },
  {
    path: "/work-order/wo-03",
    heading: "WT-03 工单建议",
    readySelector: "[data-testid='work-order-page']",
    actionSelector: "[data-testid='accept-action']",
    actionText: "接受建议",
  },
  {
    path: "/data-model",
    heading: "数据与模型卡",
    readySelector: "[data-testid='data-model-page']",
    actionSelector: "a[href='#real-pilot']",
    actionText: "查看真实试点清单",
    actionHref: "#real-pilot",
  },
]

function normalize(value: string): string {
  return value.replace(/\s+/g, " ").trim()
}

function formatConsoleValue(value: unknown): string {
  if (typeof value === "string") return value
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function waitExpression(route: RouteCheck): string {
  const expected = JSON.stringify(route)
  return `(() => new Promise((resolve, reject) => {
    const expected = ${expected};
    const normalize = (value) => value.replace(/\\s+/g, " ").trim();
    const timeout = setTimeout(() => {
      observer.disconnect();
      const heading = document.querySelector("h1")?.textContent ?? "<missing h1>";
      reject(new Error("Timed out waiting for " + expected.path + "; current heading: " + heading));
    }, 15000);
    const check = () => {
      const heading = document.querySelector("h1");
      const ready = document.querySelector(expected.readySelector);
      const action = document.querySelector(expected.actionSelector);
      if (!heading || !ready || !action) return;
      const headingText = normalize(heading.textContent ?? "");
      const actionText = normalize(action.textContent ?? "");
      const actionHref = action.getAttribute("href");
      const actionable = action.getClientRects().length > 0 && !action.matches(":disabled");
      const hrefMatches = expected.actionHref === undefined || actionHref === expected.actionHref;
      if (!headingText.includes(expected.heading) || !actionText.includes(expected.actionText) || !actionable || !hrefMatches) return;
      observer.disconnect();
      clearTimeout(timeout);
      resolve({ heading: headingText, action: actionText, actionHref });
    };
    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
    check();
  }))()`
}

async function main() {
  const routeResults: RouteResult[] = []
  const consoleErrors: ConsoleError[] = []
  const externalRequests: ExternalRequest[] = []
  const sameOriginRequests = new Map<string, number>()
  let currentRoute = "about:blank"

  const createView = (backend: { type: "chrome"; url: string | false }) => new Bun.WebView({
    width: 1440,
    height: 900,
    backend,
    console: (type, ...args) => {
      if (type !== "error") return
      consoleErrors.push({
        route: currentRoute,
        text: args.map(formatConsoleValue).join(" "),
      })
    },
  })

  let browserConnection = "fresh Chrome spawn"
  const view = await (async () => {
    let spawned: Bun.WebView | undefined
    try {
      spawned = createView({ type: "chrome", url: false })
      await spawned.navigate("about:blank")
      return spawned
    } catch (spawnError) {
      spawned?.close()
      const message = spawnError instanceof Error ? spawnError.message : String(spawnError)
      console.log(`Fresh Chrome spawn failed (${message}); connecting to ${cdpVersionUrl}`)

      // Windows fallback: reuse the existing headless Chrome CDP browser and close only this tab.
      const response = await fetch(cdpVersionUrl)
      if (!response.ok) throw new Error(`Chrome CDP version endpoint returned ${response.status}`)
      const version = await response.json() as { webSocketDebuggerUrl?: string }
      if (!version.webSocketDebuggerUrl) throw new Error("Chrome CDP endpoint did not expose a browser websocket")
      const connected = createView({ type: "chrome", url: version.webSocketDebuggerUrl })
      try {
        await connected.navigate("about:blank")
      } catch (error) {
        connected.close()
        throw error
      }
      browserConnection = `existing Chrome CDP (${cdpVersionUrl})`
      console.log(`Connected to existing Chrome CDP at ${cdpVersionUrl}`)
      return connected
    }
  })()

  try {
    view.addEventListener("Network.requestWillBeSent", (rawEvent) => {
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
      if (parsed.origin === previewOrigin) {
        sameOriginRequests.set(currentRoute, (sameOriginRequests.get(currentRoute) ?? 0) + 1)
        return
      }
      externalRequests.push({ route: currentRoute, url: requestUrl })
    })
    await view.cdp("Network.enable")

    for (const route of routes) {
      currentRoute = route.path
      await view.navigate(new URL(route.path, baseUrl).href)
      const result = await view.evaluate(waitExpression(route)) as {
        heading: string
        action: string
        actionHref: string | null
      }
      const routeResult: RouteResult = {
        route: route.path,
        access: "direct-url",
        heading: normalize(result.heading),
        action: normalize(result.action),
        actionHref: result.actionHref,
        sameOriginRequests: sameOriginRequests.get(route.path) ?? 0,
        status: "pass",
      }
      routeResults.push(routeResult)
      console.log(`PASS ${route.path} | ${routeResult.heading} | ${routeResult.action}`)
    }
  } finally {
    view.close()
  }

  const summary = {
    baseUrl,
    browserConnection,
    routes: routeResults,
    consoleErrors,
    externalRequests,
    pass: routeResults.length === routes.length && consoleErrors.length === 0 && externalRequests.length === 0,
  }
  console.log(JSON.stringify(summary, null, 2))
  if (!summary.pass) {
    throw new Error("Smoke failed: console errors, external requests, or missing routes were observed.")
  }
  console.log(`SMOKE PASS: ${routeResults.length}/${routes.length} direct-url routes; 0 console errors; 0 external requests.`)
}

await main()
