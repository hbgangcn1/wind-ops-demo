import { createContext, useContext, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { useScenario } from "@/state/scenario"
import { loadDemoScript } from "@/data/repository"
import type { DemoScript } from "@/data/repository"

export type GuidedDemoStep = DemoScript["steps"][number]

const requiredRoutes = ["/", "/diagnosis/wt-03", "/work-order/wo-03"] as const

type DemoSessionContextValue = {
  active: boolean
  /** ?demo=1 was requested but suppressed because a generated scenario is active. */
  unavailable: boolean
  currentStep: number
  steps: GuidedDemoStep[]
  loading: boolean
  error: string | null
  selectStep: (step: number) => void
  skip: () => void
}

const DemoSessionContext = createContext<DemoSessionContextValue | null>(null)

function stepForPath(pathname: string) {
  if (pathname.startsWith("/diagnosis/")) return 2
  if (pathname.startsWith("/work-order/")) return 3
  return 1
}

function normalizeSteps(script: DemoScript): GuidedDemoStep[] {
  if (script.steps.length !== requiredRoutes.length) {
    throw new Error("演示脚本必须包含三个步骤。")
  }

  return requiredRoutes.map((route, index) => {
    const stepNumber = index + 1
    const source = script.steps.find((step) => step.step === stepNumber)
    if (!source) throw new Error(`演示脚本缺少第 ${stepNumber} 步。`)

    // The brief canonicalizes WT-03's work-order alias to /work-order/wo-03.
    return { ...source, route }
  })
}

export function DemoSessionProvider({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const { mode } = useScenario()
  const demoRequested = new URLSearchParams(search).get("demo") === "1"
  // The guided script pins preset routes (/diagnosis/wt-03, /work-order/wo-03);
  // in a generated scenario those can dead-end, so the demo never loads or
  // renders there. AppShell shows a note linking to the lab instead.
  const demoActive = demoRequested && mode === "preset"
  const unavailable = demoRequested && !demoActive
  const [steps, setSteps] = useState<GuidedDemoStep[]>([])
  const [currentStep, setCurrentStep] = useState(() => stepForPath(pathname))
  const [loading, setLoading] = useState(demoActive)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!demoActive) {
      setSteps([])
      setLoading(false)
      setError(null)
      return
    }

    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError(null)

    loadDemoScript(controller.signal)
      .then((script) => {
        if (active) setSteps(normalizeSteps(script))
      })
      .catch((caught: unknown) => {
        if (!active || (caught instanceof DOMException && caught.name === "AbortError")) return
        setSteps([])
        setError(caught instanceof Error ? caught.message : "演示路径暂时不可用。")
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [demoActive])

  useEffect(() => {
    if (demoActive) setCurrentStep(stepForPath(pathname))
  }, [demoActive, pathname])

  function selectStep(step: number) {
    if (steps.some((candidate) => candidate.step === step)) setCurrentStep(step)
  }

  function skip() {
    const remaining = new URLSearchParams(search)
    remaining.delete("demo")
    const nextSearch = remaining.toString()
    navigate({ pathname, search: nextSearch ? `?${nextSearch}` : "" }, { replace: true })
  }

  const value = useMemo<DemoSessionContextValue>(() => ({
    active: demoActive,
    unavailable,
    currentStep,
    steps,
    loading,
    error,
    selectStep,
    skip,
  }), [currentStep, demoActive, unavailable, error, loading, pathname, search, steps])

  return <DemoSessionContext.Provider value={value}>{children}</DemoSessionContext.Provider>
}

export function useDemoSession() {
  const context = useContext(DemoSessionContext)
  if (!context) throw new Error("useDemoSession 必须在 DemoSessionProvider 内使用。")
  return context
}
