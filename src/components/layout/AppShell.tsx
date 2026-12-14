import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { GuidedPath } from '@/components/demo/GuidedPath'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { DemoSessionProvider, useDemoSession } from '@/state/demo-session'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

function AppShellContent() {
  const { active } = useDemoSession()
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
          <Outlet />
        </main>
      </div>
      <GuidedPath />
    </div>
  )
}

export function AppShell() {
  return (
    <DemoSessionProvider>
      <AppShellContent />
    </DemoSessionProvider>
  )
}
