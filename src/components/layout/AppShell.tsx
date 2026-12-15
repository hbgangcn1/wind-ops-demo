import { useEffect, useRef, useState } from 'react'
import { Info, TriangleAlert } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { GuidedPath } from '@/components/demo/GuidedPath'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { DemoSessionProvider, useDemoSession } from '@/state/demo-session'
import { ScenarioProvider, useScenario } from '@/state/scenario'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

function ScenarioNotice({ message }: { message: string }) {
  return (
    <aside
      className="flex items-start gap-3 rounded-lg border border-info/40 bg-info/5 p-4"
      role="status"
      aria-live="polite"
      data-testid="scenario-notice"
    >
      <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
      <p className="m-0 text-sm leading-6 text-secondary-foreground">{message}</p>
    </aside>
  )
}

function DemoGatedNotice() {
  return (
    <aside
      className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/5 p-4"
      role="status"
      aria-live="polite"
      data-testid="demo-gated-notice"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <p className="m-0 text-sm leading-6 text-secondary-foreground">
        引导演示已停用：演示路径固定绑定预置场景（/、/diagnosis/wt-03、/work-order/wo-03），当前正在查看自定义场景。可前往
        <Link to="/scenario-lab" className="mx-1 text-primary underline-offset-4 hover:underline">
          场景实验
        </Link>
        查看当前场景，或先恢复预置再进入演示。
      </p>
    </aside>
  )
}

function AppShellContent() {
  const { active, unavailable } = useDemoSession()
  const { notice, scenarioId } = useScenario()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { pathname } = useLocation()
  const previousPathname = useRef(pathname)

  useEffect(() => {
    setDrawerOpen(false)
    if (previousPathname.current === pathname) return

    previousPathname.current = pathname
    document.getElementById('main-content')?.focus()
  }, [pathname])

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 768px)')
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (!event.matches) setDrawerOpen(false)
    }

    mobileViewport.addEventListener('change', closeOnDesktop)
    return () => mobileViewport.removeEventListener('change', closeOnDesktop)
  }, [])

  return (
    <div className={active ? "app-shell app-shell--demo" : "app-shell"}>
      <a className="skip-link" href="#main-content">跳至主要内容</a>
      <Sidebar />

      <div className="app-shell__workspace">
        <TopBar drawerOpen={drawerOpen} onMenuClick={() => setDrawerOpen((open) => !open)} />

        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent
            side="top"
            showCloseButton={false}
            className="mobile-navigation-sheet"
          >
            <SheetTitle className="sr-only">产品导航</SheetTitle>
            <Sidebar id="mobile-navigation" variant="drawer" onNavigate={() => setDrawerOpen(false)} />
          </SheetContent>
        </Sheet>

        <main id="main-content" className="app-main" tabIndex={-1}>
          {notice ? <ScenarioNotice message={notice} /> : null}
          {unavailable ? <DemoGatedNotice /> : null}
          {/* Keyed by scenarioId: a scenario switch remounts the routed pages,
              resetting page-local work-order edits and false-positive flags. */}
          <Outlet key={scenarioId} />
        </main>
      </div>
      <GuidedPath />
    </div>
  )
}

export function AppShell() {
  return (
    <ScenarioProvider>
      <DemoSessionProvider>
        <AppShellContent />
      </DemoSessionProvider>
    </ScenarioProvider>
  )
}
