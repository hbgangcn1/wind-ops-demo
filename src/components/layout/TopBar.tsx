import { Menu, X } from 'lucide-react'

type TopBarProps = {
  drawerOpen: boolean
  onMenuClick: () => void
}

export function TopBar({ drawerOpen, onMenuClick }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar__context">
        <button
          id="navigation-menu-button"
          className="topbar__menu"
          type="button"
          aria-label={drawerOpen ? '关闭导航' : '打开导航'}
          aria-controls="mobile-navigation"
          aria-expanded={drawerOpen}
          onClick={onMenuClick}
        >
          {drawerOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
        <div className="topbar__shift-context">
          <time className="topbar__date" dateTime="2026-12-13">2026-12-13</time>
          <span className="topbar__shift">夜班 · 00:00–08:00</span>
        </div>
      </div>
      <span className="synthetic-badge">合成数据</span>
    </header>
  )
}
