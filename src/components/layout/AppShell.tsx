import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { GuidedPath } from '@/components/demo/GuidedPath'
import { DemoSessionProvider, useDemoSession } from '@/state/demo-session'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

function AppShellContent() {
  const { active } = useDemoSession()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    setDrawerOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!drawerOpen) return

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setDrawerOpen(false)
      document.getElementById('navigation-menu-button')?.focus()
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [drawerOpen])

  return (
    <div className={active ? "app-shell app-shell--demo" : "app-shell"}>
      <a className="skip-link" href="#main-content">跳至主要内容</a>
      <Sidebar />

      <div className="app-shell__workspace">
        <TopBar drawerOpen={drawerOpen} onMenuClick={() => setDrawerOpen((open) => !open)} />

        {drawerOpen ? (
          <div className="mobile-drawer">
            <button
              className="mobile-drawer__scrim"
              type="button"
              aria-label="关闭导航"
              tabIndex={-1}
              onClick={() => setDrawerOpen(false)}
            />
            <div className="mobile-drawer__panel">
              <Sidebar id="mobile-navigation" variant="drawer" onNavigate={() => setDrawerOpen(false)} />
            </div>
          </div>
        ) : null}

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
