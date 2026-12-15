import { Info, Menu, RotateCcw, TriangleAlert, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useScenario } from '@/state/scenario'
import type { CustomScenarioConfig } from '@/scenario'

/** Date of the shipped preset's demo shift. */
const PRESET_DATE = '2026-12-13'

/** Scenario end date (the last 10-minute sample), YYYY-MM-DD in UTC. */
function scenarioEndDate(config: CustomScenarioConfig): string {
  const endMs =
    Date.parse(config.fleet.startDate) +
    config.fleet.days * 24 * 60 * 60 * 1000 -
    config.fleet.intervalMin * 60 * 1000
  return new Date(endMs).toISOString().slice(0, 10)
}

type TopBarProps = {
  drawerOpen: boolean
  onMenuClick: () => void
}

export function TopBar({ drawerOpen, onMenuClick }: TopBarProps) {
  const { config, resetToPreset } = useScenario()
  const customConfig = 'preset' in config ? null : config
  const dateLabel = customConfig ? scenarioEndDate(customConfig) : PRESET_DATE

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
          <time className="topbar__date" dateTime={dateLabel}>{dateLabel}</time>
          <span className="topbar__shift">夜班 · 00:00–08:00</span>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {customConfig ? (
          <Button
            variant="ghost"
            size="sm"
            className="hidden whitespace-nowrap sm:inline-flex"
            onClick={resetToPreset}
          >
            <RotateCcw aria-hidden="true" />
            恢复预置
          </Button>
        ) : null}
        <Link
          to="/scenario-lab"
          data-testid="scenario-mode-badge"
          title="打开场景实验"
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-semibold transition-colors hover:bg-muted ${
            customConfig
              ? 'border-warning/40 bg-warning/10 text-warning'
              : 'border-border bg-secondary text-secondary-foreground'
          }`}
        >
          {customConfig ? (
            <TriangleAlert className="size-3.5" aria-hidden="true" />
          ) : (
            <Info className="size-3.5" aria-hidden="true" />
          )}
          {customConfig ? '自定义场景' : '预置场景'}
        </Link>
        <span className="synthetic-badge">合成数据</span>
      </div>
    </header>
  )
}
