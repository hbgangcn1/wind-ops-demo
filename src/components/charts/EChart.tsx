import { useEffect, useId, useRef, useState } from "react"
import * as echarts from "echarts"
import type { EChartsOption } from "echarts"
import { cn } from "cn"

export type EChartCell = string | number | null

export type EChartTable = {
  caption: string
  columns: ReadonlyArray<{ key: string; label: string }>
  rows: ReadonlyArray<Readonly<Record<string, EChartCell>>>
}

type EChartProps = {
  option: EChartsOption
  ariaLabel: string
  table: EChartTable
  className?: string
  empty?: boolean
  emptyMessage?: string
  error?: string | null
}

type ChartTheme = {
  backgroundColor: string
  color: string[]
  textStyle: { color: string; fontFamily: string }
  categoryAxis: AxisTheme
  valueAxis: AxisTheme
  legend: { textStyle: { color: string } }
  tooltip: {
    backgroundColor: string
    borderColor: string
    textStyle: { color: string }
  }
}

type AxisTheme = {
  axisLine: { lineStyle: { color: string } }
  axisTick: { lineStyle: { color: string } }
  axisLabel: { color: string }
  splitLine: { lineStyle: { color: string } }
}

function readToken(styles: CSSStyleDeclaration, name: string) {
  return styles.getPropertyValue(name).trim()
}

function chartTheme(element: HTMLDivElement): ChartTheme {
  const styles = getComputedStyle(element)
  const border = readToken(styles, "--border")
  const muted = readToken(styles, "--muted-foreground")

  const axis: AxisTheme = {
    axisLine: { lineStyle: { color: border } },
    axisTick: { lineStyle: { color: border } },
    axisLabel: { color: muted },
    splitLine: { lineStyle: { color: border } },
  }

  return {
    backgroundColor: "transparent",
    color: [
      readToken(styles, "--primary"),
      readToken(styles, "--info"),
      readToken(styles, "--warning"),
      readToken(styles, "--destructive"),
    ],
    textStyle: {
      color: muted,
      fontFamily: readToken(styles, "--font-system"),
    },
    categoryAxis: axis,
    valueAxis: axis,
    legend: { textStyle: { color: muted } },
    tooltip: {
      backgroundColor: readToken(styles, "--card"),
      borderColor: border,
      textStyle: { color: readToken(styles, "--foreground") },
    },
  }
}

export function EChart({
  option,
  ariaLabel,
  table,
  className,
  empty = false,
  emptyMessage = "当前筛选条件下没有可绘制的数据。",
  error = null,
}: EChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const [hasLayout, setHasLayout] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const tableId = useId()
  const isEmpty = empty || table.rows.length === 0 || table.columns.length === 0
  const errorMessage = error ?? renderError

  useEffect(() => {
    const element = containerRef.current
    if (!element) return

    let previousHasLayout: boolean | null = null
    const updateSize = () => {
      const { width, height } = element.getBoundingClientRect()
      const nextHasLayout = width > 0 && height > 0
      if (previousHasLayout !== nextHasLayout) {
        previousHasLayout = nextHasLayout
        setHasLayout(nextHasLayout)
      }
      if (nextHasLayout) chartRef.current?.resize()
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = containerRef.current
    if (!element || !hasLayout || isEmpty || error) {
      chartRef.current?.dispose()
      chartRef.current = null
      return
    }

    let chart: echarts.ECharts | null = null
    try {
      chart = echarts.init(element, chartTheme(element))
      chartRef.current = chart
      chart.setOption(option, { notMerge: true })
      setRenderError(null)
    } catch {
      chart?.dispose()
      if (chartRef.current === chart) chartRef.current = null
      setRenderError("图表渲染失败，请检查数据格式后重试；下方数据表仍可使用。")
    }

    return () => {
      chart?.dispose()
      if (chartRef.current === chart) chartRef.current = null
    }
  }, [error, hasLayout, isEmpty, option])

  return (
    <div className="min-w-0" data-chart-state={errorMessage ? "error" : isEmpty ? "empty" : hasLayout ? "ready" : "zero-size"}>
      <div className={cn("relative h-80 min-h-0 w-full min-w-0", className)}>
        <div
          ref={containerRef}
          className="h-full w-full min-w-0"
          role="img"
          aria-label={ariaLabel}
          aria-describedby={tableId}
        />
        {isEmpty || errorMessage ? (
          <div
            className="absolute inset-0 flex items-center justify-center border border-dashed border-border bg-card px-6 text-center"
            role={errorMessage ? "alert" : "status"}
          >
            <div className="max-w-[65ch]">
              <p className="m-0 text-sm font-medium text-foreground">
                {errorMessage ? "图表暂时无法显示" : "暂无可绘制数据"}
              </p>
              <p className="mb-0 mt-2 text-sm text-muted-foreground">
                {errorMessage ?? emptyMessage}
              </p>
            </div>
          </div>
        ) : null}
      </div>
      {!hasLayout && !isEmpty && !errorMessage ? (
        <p className="mb-0 mt-2 text-sm text-warning" role="status">
          图表区域尺寸为 0，已暂停渲染。请为图表容器设置可见宽度与高度；数据表仍可使用。
        </p>
      ) : null}
      <div className="sr-only" data-testid="chart-data-fallback">
        <table id={tableId} className="w-full table-fixed" data-testid="chart-data-table">
          <caption>{table.caption}</caption>
          <thead>
            <tr>
              {table.columns.map((column) => (
                <th key={column.key} scope="col">{column.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {table.columns.map((column) => (
                  <td key={column.key}>{row[column.key] ?? "无数据"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
