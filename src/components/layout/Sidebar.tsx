import { Activity, ClipboardCheck, Database, LayoutDashboard, Wind } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'

const navItems = [
  { to: '/fleet', match: '/fleet', label: '全场总览', icon: LayoutDashboard },
  { to: '/diagnosis/wt-03', match: '/diagnosis', label: '单机诊断', icon: Activity },
  { to: '/work-order/wo-03', match: '/work-order', label: '工单建议', icon: ClipboardCheck },
  { to: '/data-model', match: '/data-model', label: '数据与模型', icon: Database },
]

type SidebarProps = {
  id?: string
  variant?: 'desktop' | 'drawer'
  onNavigate?: () => void
}

export function Sidebar({ id, variant = 'desktop', onNavigate }: SidebarProps) {
  const { pathname } = useLocation()

  return (
    <aside
      id={id}
      className={`sidebar sidebar--${variant}`}
      aria-label={variant === 'desktop' ? '主导航' : '移动导航'}
    >
      <Link
        to="/fleet"
        className="sidebar__brand"
        aria-label="岭海风场 · 风巡 WindOps"
        onClick={onNavigate}
      >
        <span className="sidebar__brand-mark" aria-hidden="true">
          <Wind size={20} />
        </span>
        <span className="sidebar__brand-copy">
          <span className="sidebar__site">岭海风场</span>
          <span className="sidebar__product">风巡 WindOps</span>
        </span>
      </Link>

      <nav className="sidebar__nav" aria-label="产品页面">
        {navItems.map((item) => {
          const Icon = item.icon
          const isCurrent = item.match === '/fleet'
            ? pathname === '/' || pathname === '/fleet'
            : pathname === item.match || pathname.startsWith(`${item.match}/`)

          return (
            <Link
              key={item.to}
              to={item.to}
              className="sidebar__link"
              aria-current={isCurrent ? 'page' : undefined}
              aria-label={item.label}
              title={item.label}
              onClick={onNavigate}
            >
              <Icon size={20} aria-hidden="true" />
              <span className="sidebar__label">{item.label}</span>
            </Link>
          )
        })}
      </nav>

      <div className="sidebar__footer">
        <strong>夜班运维工作台</strong>
        <span>L2–L3 · 决策支持</span>
      </div>
    </aside>
  )
}
