import { useMemo } from "react"
import type { EChartsOption } from "echarts"
import { ChartFrame } from "@/components/charts/ChartFrame"
import { EChart } from "@/components/charts/EChart"
import type { EventRecord } from "@/domain/types"

type AlarmTrendProps = {
  events: EventRecord[]
}

type TrendRow = {
  date: string
  rawAlarms: number
  events: number
}

export function AlarmTrend({ events }: AlarmTrendProps) {
  const rows = useMemo<TrendRow[]>(() => {
    const startTimes = events.map((event) => Date.parse(event.startTime))
    const endTimes = events.map((event) => Date.parse(event.endTime))
    const first = new Date(Math.min(...startTimes))
    const last = new Date(Math.max(...endTimes))
    const cursor = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1))
    const lastDay = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate())
    const result: TrendRow[] = []

    while (cursor.getTime() <= lastDay) {
      const day = cursor.toISOString().slice(0, 10)
      const dayEvents = events.filter((event) => event.startTime.slice(0, 10) === day)
      result.push({
        date: day.slice(5).replace("-", "/"),
        rawAlarms: dayEvents.reduce((total, event) => total + event.raw_alarm_ids.length, 0),
        events: dayEvents.length,
      })
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }

    return result
  }, [events])

  const option = useMemo<EChartsOption>(() => ({
    animation: false,
    tooltip: { trigger: "axis" },
    legend: { top: 0 },
    grid: { left: 8, right: 8, top: 32, bottom: 8, containLabel: true },
    xAxis: {
      type: "category",
      data: rows.map((row) => row.date),
      axisLabel: { interval: 4, hideOverlap: true },
    },
    yAxis: [
      { type: "value", name: "原始报警", minInterval: 1 },
      { type: "value", name: "事件", minInterval: 1, splitLine: { show: false } },
    ],
    series: [
      {
        name: "原始报警",
        type: "bar",
        data: rows.map((row) => row.rawAlarms),
        barMaxWidth: 16,
      },
      {
        name: "归并事件",
        type: "line",
        yAxisIndex: 1,
        data: rows.map((row) => row.events),
        showSymbol: false,
        lineStyle: { width: 2 },
      },
    ],
  }), [rows])

  return (
    <div className="min-w-0">
      <ChartFrame
        title="报警趋势"
        subtitle="按事件开始日归集 218 条原始报警与 14 个事件；不是逐条报警时间序列。"
      >
        <EChart
          option={option}
          ariaLabel="一月份原始报警与归并事件趋势，按事件开始日统计"
          table={{
            caption: "报警趋势数据，按事件开始日归集",
            columns: [
              { key: "date", label: "日期" },
              { key: "rawAlarms", label: "原始报警" },
              { key: "events", label: "归并事件" },
            ],
            rows,
          }}
        />
      </ChartFrame>
    </div>
  )
}
