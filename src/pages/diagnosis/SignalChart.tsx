import { useMemo, useState } from "react"
import type { EChartsOption } from "echarts"
import { ChartFrame } from "@/components/charts/ChartFrame"
import { EChart } from "@/components/charts/EChart"
import { Button } from "@/components/ui/button"
import type { BaselineSetZ, CalendarEntryZ, TurbineSeriesZ } from "@/data/schema"
import type { EventRecord } from "@/domain/types"
import { expectedPower } from "./diagnosis-utils"

type SignalKey = "power" | "temperature" | "vibration"
type RangeKey = "24h" | "7d" | "30d"

type ChartRow = {
  time: string
  observed: number | null
  comparison: number | null
  secondary: number | null
}

const signals: ReadonlyArray<{ id: SignalKey; label: string }> = [
  { id: "power", label: "功率" },
  { id: "temperature", label: "温度" },
  { id: "vibration", label: "振动" },
]

const ranges: ReadonlyArray<{ id: RangeKey; label: string; hours: number; sampleStep: number }> = [
  { id: "24h", label: "24h", hours: 24, sampleStep: 1 },
  { id: "7d", label: "7d", hours: 24 * 7, sampleStep: 3 },
  { id: "30d", label: "30d", hours: 24 * 30, sampleStep: 6 },
]

const signalCopy: Record<SignalKey, {
  title: string
  observed: string
  comparison: string
  secondary?: string
  unit: string
}> = {
  power: { title: "功率与风速期望功率", observed: "实发功率", comparison: "期望功率", unit: "kW" },
  temperature: { title: "齿轮箱油温与环境对照", observed: "齿轮箱油温", comparison: "油温基线", secondary: "环境温度", unit: "°C" },
  vibration: { title: "振动与拟合基线", observed: "振动", comparison: "振动基线", unit: "mm/s" },
}

type SignalChartProps = {
  series: TurbineSeriesZ
  event: EventRecord
  baseline: BaselineSetZ
  calendar: CalendarEntryZ[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
}

function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

export function SignalChart({
  series,
  event,
  baseline,
  calendar,
  loading = false,
  error = null,
  onRetry,
}: SignalChartProps) {
  const [signal, setSignal] = useState<SignalKey>("temperature")
  const [range, setRange] = useState<RangeKey>("24h")
  const copy = signalCopy[signal]

  const rows = useMemo<ChartRow[]>(() => {
    const selectedRange = ranges.find((candidate) => candidate.id === range) ?? ranges[0]
    const maintenance = calendar.find((entry) => entry.type === "maintenance")
    const anchor = event.rule_id === "MN1" && maintenance ? maintenance.endTime : event.endTime
    const end = Date.parse(anchor)
    const start = end - selectedRange.hours * 60 * 60 * 1000
    const selectedIndices = series.t.flatMap((timestamp, index) => {
      const time = Date.parse(timestamp)
      return time >= start && time <= end ? [index] : []
    })
    const sampledIndices = selectedIndices.filter((_, position) => (
      position % selectedRange.sampleStep === 0 || position === selectedIndices.length - 1
    ))

    return sampledIndices.map((index) => {
      if (signal === "power") {
        const windSpeed = series.ws[index]
        return {
          time: series.t[index],
          observed: series.p[index],
          comparison: windSpeed === null ? null : expectedPower(windSpeed),
          secondary: null,
        }
      }
      if (signal === "vibration") {
        return {
          time: series.t[index],
          observed: series.vib[index],
          comparison: baseline.baselines.vib?.mean ?? null,
          secondary: null,
        }
      }
      return {
        time: series.t[index],
        observed: series.gb_oil_t[index],
        comparison: baseline.baselines.gb_oil_t?.mean ?? null,
        secondary: series.amb_t[index],
      }
    })
  }, [baseline, calendar, event, range, series, signal])

  const option = useMemo<EChartsOption>(() => {
    const warning = readToken("--warning")
    const info = readToken("--info")
    const foreground = readToken("--foreground")
    const firstTime = rows[0]?.time
    const lastTime = rows[rows.length - 1]?.time
    const requestedAreas = [
      { start: event.startTime, end: event.endTime, label: "事件窗口", color: warning, position: "insideTop" as const },
      ...calendar
        .filter((entry) => entry.type === "maintenance" || entry.type === "curtailment")
        .map((entry) => ({
          start: entry.startTime,
          end: entry.endTime,
          label: entry.type === "maintenance" ? "计划维护" : "电网限功率",
          color: entry.type === "maintenance" ? info : warning,
          position: "insideBottom" as const,
        })),
    ]
    const areas = firstTime && lastTime ? requestedAreas.flatMap((area) => {
      if (area.end < firstTime || area.start > lastTime) return []
      return [{
        ...area,
        start: area.start < firstTime ? firstTime : area.start,
        end: area.end > lastTime ? lastTime : area.end,
        showLabel: area.start >= firstTime && area.end <= lastTime,
      }]
    }) : []
    const seriesData: EChartsOption["series"] = [
      {
        name: copy.observed,
        type: "line",
        data: rows.map((row) => row.observed),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 2 },
        emphasis: { focus: "series" },
        markArea: {
          silent: true,
          data: areas.map((area) => [
            {
              name: area.label,
              xAxis: area.start,
              itemStyle: { color: area.color, opacity: 0.16 },
              label: { show: area.showLabel, position: area.position, color: foreground, formatter: area.label },
            },
            { xAxis: area.end },
          ]),
        },
      },
      {
        name: copy.comparison,
        type: "line",
        data: rows.map((row) => row.comparison),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.5, type: "dashed" },
      },
    ]
    if (copy.secondary) {
      seriesData.push({
        name: copy.secondary,
        type: "line",
        data: rows.map((row) => row.secondary),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.5 },
      })
    }

    return {
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { top: 0, type: "scroll" },
      grid: { left: 8, right: 16, top: 48, bottom: 8, containLabel: true },
      xAxis: {
        type: "category",
        data: rows.map((row) => row.time),
        axisLabel: {
          hideOverlap: true,
          formatter: (value: string | number) => {
            const timestamp = String(value)
            return range === "24h" ? timestamp.slice(11, 16) : timestamp.slice(5, 10)
          },
        },
      },
      yAxis: { type: "value", name: copy.unit, scale: signal !== "power" },
      series: seriesData,
    }
  }, [calendar, copy, event, range, rows, signal])

  const hasObservedData = rows.some((row) => row.observed !== null)
  const selectedRange = ranges.find((candidate) => candidate.id === range) ?? ranges[0]

  return (
    <div className="min-w-0" data-testid="signal-chart" data-signal={signal} data-range={range}>
      <ChartFrame
        title="信号对照"
        subtitle={`${copy.title} · 截至事件结束；${range === "24h" ? "10 分钟原始点" : range === "7d" ? "30 分钟抽样" : "60 分钟抽样"}。缺失点不连线。`}
        loading={loading}
        error={error}
        onRetry={onRetry}
        empty={!hasObservedData}
        emptyAction={<Button variant="outline" onClick={() => setRange("30d")}>查看 30 天</Button>}
        actions={(
          <div className="flex max-w-full flex-col gap-2">
            <div className="flex max-w-full flex-wrap gap-1" role="group" aria-label="信号类型">
              {signals.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  size="xs"
                  variant={signal === item.id ? "default" : "outline"}
                  aria-pressed={signal === item.id}
                  onClick={() => setSignal(item.id)}
                  data-testid={`signal-tab-${item.id}`}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="flex max-w-full flex-wrap gap-1" role="group" aria-label="时间范围">
              {ranges.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  size="xs"
                  variant={range === item.id ? "secondary" : "ghost"}
                  aria-pressed={range === item.id}
                  onClick={() => setRange(item.id)}
                  data-testid={`signal-range-${item.id}`}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>
        )}
        legend={(
          <>
            <span>虚线：{copy.comparison}</span>
            <span>浅色区：事件窗口</span>
            <span>{selectedRange.label} 视图</span>
          </>
        )}
      >
        <EChart
          option={option}
          ariaLabel={`${event.turbineId} ${copy.title}，${selectedRange.label}范围，包含事件窗口及运行约束标记`}
          table={{
            caption: `${event.turbineId} ${copy.title}，${selectedRange.label}范围`,
            columns: [
              { key: "time", label: "时间" },
              { key: "observed", label: `${copy.observed}（${copy.unit}）` },
              { key: "comparison", label: `${copy.comparison}（${copy.unit}）` },
              ...(copy.secondary ? [{ key: "secondary", label: `${copy.secondary}（${copy.unit}）` }] : []),
            ],
            rows,
          }}
        />
      </ChartFrame>
    </div>
  )
}
