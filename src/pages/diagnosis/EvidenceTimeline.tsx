import { useMemo } from "react"
import { EmptyState, SectionCard } from "@/components/common"
import type { BaselineSetZ, CalendarEntryZ, TurbineSeriesZ } from "@/data/schema"
import type { EventRecord, RawAlarm } from "@/domain/types"
import { circularDifference, expectedPower, formatTimestamp, mean, round } from "./diagnosis-utils"

type EvidenceStat = {
  id: string
  metric: string
  baseline: number
  observed: number
  deviation: number
  unit: string
  method: string
  timeLabel: string
  digits: number
}

type EvidenceTimelineProps = {
  series: TurbineSeriesZ
  event: EventRecord
  alarms: RawAlarm[]
  baseline: BaselineSetZ
  calendar: CalendarEntryZ[]
}

function valuesAt(series: TurbineSeriesZ, metric: keyof Pick<
  TurbineSeriesZ,
  "gb_oil_t" | "gen_t" | "vib" | "amb_t" | "pmc1" | "pmc2" | "pmc3"
>, indices: readonly number[]) {
  return indices.map((index) => series[metric][index])
}

function longestNoDataRun(series: TurbineSeriesZ, day: string): number {
  let longest = 0
  let current = 0
  series.st.forEach((status, index) => {
    if (status === "nodata" && series.t[index].startsWith(day)) {
      current += 1
      longest = Math.max(longest, current)
    } else {
      current = 0
    }
  })
  return longest
}

export function EvidenceTimeline({
  series,
  event,
  alarms,
  baseline,
  calendar,
}: EvidenceTimelineProps) {
  const stats = useMemo<EvidenceStat[]>(() => {
    const eventIndices = series.t.flatMap((timestamp, index) => (
      timestamp >= event.startTime && timestamp <= event.endTime ? [index] : []
    ))
    const alarmById = new Map(alarms.map((alarm) => [alarm.alarmId, alarm]))
    const alarmTimes = new Set(
      event.raw_alarm_ids
        .map((alarmId) => alarmById.get(alarmId)?.timestamp)
        .filter((timestamp): timestamp is string => timestamp !== undefined),
    )
    const alarmIndices = series.t.flatMap((timestamp, index) => alarmTimes.has(timestamp) ? [index] : [])
    const timeLabel = `${formatTimestamp(event.startTime)} — ${formatTimestamp(event.endTime)}`
    const baselineMean = (metric: string) => baseline.baselines[metric]?.mean ?? null

    function stat(
      id: string,
      metric: string,
      baselineValue: number | null,
      observedValue: number | null,
      unit: string,
      method: string,
      digits = 2,
      customTimeLabel = timeLabel,
    ): EvidenceStat | null {
      if (baselineValue === null || observedValue === null) return null
      const normalizedBaseline = round(baselineValue, digits)
      const normalizedObserved = round(observedValue, digits)
      return {
        id,
        metric,
        baseline: normalizedBaseline,
        observed: normalizedObserved,
        deviation: round(normalizedObserved - normalizedBaseline, digits),
        unit,
        method,
        timeLabel: customTimeLabel,
        digits,
      }
    }

    const rawAlarmStat = stat(
      "raw-alarms",
      "归并原始报警",
      0,
      event.raw_alarm_ids.length,
      "条",
      "events.json 的 raw_alarm_ids 计数",
      0,
    )
    let candidates: Array<EvidenceStat | null> = []

    if (event.rule_id === "R1") {
      candidates = [
        stat("oil", "齿轮箱油温", baselineMean("gb_oil_t"), mean(valuesAt(series, "gb_oil_t", eventIndices)), "°C", "事件窗口均值 − 基线拟合均值；不替代 R1 逐点残差"),
        stat("vibration", "振动", baselineMean("vib"), mean(valuesAt(series, "vib", eventIndices)), "mm/s", "事件窗口均值 − 基线拟合均值"),
        stat("ambient", "环境温度", baselineMean("amb_t"), mean(valuesAt(series, "amb_t", eventIndices)), "°C", "事件窗口均值 − 基线拟合均值，用于环境对照"),
        rawAlarmStat,
      ]
    } else if (event.rule_id === "R2") {
      const asymmetries = alarmIndices.map((index) => {
        const angles = [series.pitch1[index], series.pitch2[index], series.pitch3[index]]
        if (angles.some((angle) => angle === null)) return null
        const valid = angles as number[]
        return Math.max(...valid) - Math.min(...valid)
      })
      const siblingBaseline = mean([baselineMean("pmc1"), baselineMean("pmc3")])
      candidates = [
        stat("pitch-asymmetry", "A3 报警点桨角差", 0, mean(asymmetries), "°", "A3 报警时间戳的三桨 max − min 均值；原始 A3 阈值与 R2 不同"),
        stat("pmc2", "2 号变桨电机电流", baselineMean("pmc2"), mean(valuesAt(series, "pmc2", eventIndices)), "A", "事件窗口均值 − 基线拟合均值"),
        stat("pmc-siblings", "1/3 号电机电流", siblingBaseline, mean([
          ...valuesAt(series, "pmc1", eventIndices),
          ...valuesAt(series, "pmc3", eventIndices),
        ]), "A", "兄弟桨叶事件窗口均值 − 两者基线均值"),
        rawAlarmStat,
      ]
    } else if (event.rule_id === "R3") {
      const baselineIndices = series.t.flatMap((timestamp, index) => (
        timestamp >= baseline.fitWindow.startTime && timestamp <= baseline.fitWindow.endTime ? [index] : []
      ))
      const yawAt = (indices: readonly number[]) => mean(indices.map((index) => {
        const windDirection = series.wd[index]
        const nacellePosition = series.nacelle_pos[index]
        return windDirection === null || nacellePosition === null
          ? null
          : circularDifference(windDirection, nacellePosition)
      }))
      candidates = [
        stat("yaw-alarm", "A4 报警点绝对偏航误差", yawAt(baselineIndices), yawAt(alarmIndices), "°", "A4 报警时间戳的 circ_diff 均值；基线取拟合窗口"),
        stat("yaw-event", "事件窗口绝对偏航误差", yawAt(baselineIndices), yawAt(eventIndices), "°", "完整事件窗口均值；包含非报警间隔，不等同 R3 qualifying runs"),
        rawAlarmStat,
      ]
    } else if (event.rule_id === "R4") {
      const powerRatios = alarmIndices.map((index) => {
        const power = series.p[index]
        const windSpeed = series.ws[index]
        if (power === null || windSpeed === null) return null
        const expected = expectedPower(windSpeed)
        return expected > 0 ? power / expected : null
      })
      candidates = [
        stat("power-ratio", "A5 报警点功率/期望功率", 1, mean(powerRatios), "比值", "A5 报警时间戳的实发功率 ÷ 风速期望功率均值"),
        stat("ambient", "环境温度", baselineMean("amb_t"), mean(valuesAt(series, "amb_t", eventIndices)), "°C", "事件窗口均值 − 基线拟合均值，用于结冰守卫对照"),
        rawAlarmStat,
      ]
    } else if (event.rule_id === "DQ1") {
      const day = event.startTime.slice(0, 10)
      const frozenIndices = series.t.flatMap((timestamp, index) => {
        const windDirection = series.wd[index]
        return timestamp.startsWith(day) && windDirection !== null && Math.abs(windDirection - 312.4) < 0.000001
          ? [index]
          : []
      })
      const firstNacelle = frozenIndices.length > 0 ? series.nacelle_pos[frozenIndices[0]] : null
      const nacelleMovement = firstNacelle === null ? null : Math.max(...frozenIndices.map((index) => {
        const position = series.nacelle_pos[index]
        return position === null ? 0 : circularDifference(position, firstNacelle)
      }))
      candidates = [
        stat("frozen-duration", "风向冻结持续", 0, frozenIndices.length / 6, "h", "D9 全日 312.4° 连续读数的十分钟间隔数 ÷ 6", 1, `${day} 全日`),
        stat("frozen-reading", "冻结风向读数", baselineMean("wd"), frozenIndices.length > 0 ? 312.4 : null, "°", "冻结读数 − 基线拟合均值", 2, `${day} 全日`),
        stat("nacelle-motion", "冻结期间机舱位置变化", 0, nacelleMovement, "°", "冻结窗口内相对首点的最大 circular difference", 2, `${day} 全日`),
        rawAlarmStat,
      ]
    } else if (event.rule_id === "DQ2") {
      const day = event.startTime.slice(0, 10)
      const missingCount = series.st.filter((status, index) => status === "nodata" && series.t[index].startsWith(day)).length
      candidates = [
        stat("missing-total", "nodata 总间隔", 0, missingCount, "个", "D17 全日 nodata 计数；累计缺失，不声称全部连续", 0, `${day} 全日`),
        stat("missing-run", "最长连续 nodata", 0, longestNoDataRun(series, day), "个", "D17 全日最长连续 nodata 运行段；用于 DQ2 判定", 0, `${day} 全日`),
        rawAlarmStat,
      ]
    } else if (event.rule_id === "XC1") {
      const curtailIndices = eventIndices.filter((index) => series.st[index] === "curtail")
      const capRatios = curtailIndices.map((index) => {
        const power = series.p[index]
        const windSpeed = series.ws[index]
        if (power === null || windSpeed === null) return null
        const expected = expectedPower(windSpeed)
        return expected > 0 ? power / expected : null
      })
      candidates = [
        stat("curtail-duration", "连续 curtail", 0, curtailIndices.length, "个", "事件窗口 st=\"curtail\" 间隔计数；18 个即 3 小时", 0),
        stat("cap-ratio", "限功率点功率/期望功率", 1, mean(capRatios), "比值", "curtail 间隔实发功率 ÷ 风速期望功率均值；固定比值是 cap signature"),
        stat("oil", "齿轮箱油温", baselineMean("gb_oil_t"), mean(valuesAt(series, "gb_oil_t", eventIndices)), "°C", "事件窗口均值 − 基线拟合均值；仅作设备状态对照"),
      ]
    } else if (event.rule_id === "MN1") {
      const maintenance = calendar.find((entry) => entry.type === "maintenance")
      const duration = maintenance
        ? (Date.parse(maintenance.endTime) - Date.parse(maintenance.startTime)) / 3_600_000
        : null
      candidates = [
        stat("maintenance-window", "计划维护窗口", 0, duration, "h", "calendar.json 维护结束时间 − 开始时间", 1, maintenance ? `${formatTimestamp(maintenance.startTime)} — ${formatTimestamp(maintenance.endTime)}` : timeLabel),
        stat("oil", "齿轮箱油温", baselineMean("gb_oil_t"), mean(valuesAt(series, "gb_oil_t", eventIndices)), "°C", "归并事件窗口均值 − 基线拟合均值"),
        rawAlarmStat,
      ]
    } else {
      const temperatureMetric = event.turbineId === "WT-10" ? "gen_t" : "gb_oil_t"
      const temperatureLabel = event.turbineId === "WT-10" ? "发电机温度" : "齿轮箱油温"
      candidates = [
        stat("benign-temperature", temperatureLabel, baselineMean(temperatureMetric), mean(valuesAt(series, temperatureMetric, alarmIndices)), "°C", "原始报警时间戳均值 − 基线拟合均值；单点越限不等于持续异常"),
        stat("benign-duration", "原始报警持续", 0, event.raw_alarm_ids.length / 6, "h", "原始报警点数 ÷ 6；用于检查持续运行段要求", 1),
        stat("vibration", "振动", baselineMean("vib"), mean(valuesAt(series, "vib", eventIndices)), "mm/s", "事件窗口均值 − 基线拟合均值"),
        rawAlarmStat,
      ]
    }

    return candidates.filter((candidate): candidate is EvidenceStat => candidate !== null)
  }, [alarms, baseline, calendar, event, series])

  return (
    <SectionCard
      title="证据时间线"
      description="基线、观察值与偏差使用同一时间口径；方法列说明统计窗口及其不能替代的规则计算。"
      className="min-w-0"
      contentClassName="min-w-0"
      footer={<p className="m-0 text-xs text-muted-foreground">基线拟合：{formatTimestamp(baseline.fitWindow.startTime)} — {formatTimestamp(baseline.fitWindow.endTime)}</p>}
    >
      {stats.length === 0 ? (
        <EmptyState compact title="暂无可计算的证据统计" description="缺失数据不作替代推断；请先恢复采集。" />
      ) : (
        <div className="min-w-0" data-testid="evidence-timeline">
          <div className="hidden grid-cols-5 gap-3 border-b border-border pb-2 text-xs font-medium text-muted-foreground md:grid" aria-hidden="true">
            <span>指标</span><span>基线</span><span>观察值</span><span>偏差</span><span>方法</span>
          </div>
          <ol className="m-0 list-none p-0">
            {stats.map((item) => (
              <li
                key={item.id}
                className="grid min-w-0 grid-cols-2 gap-3 border-t border-border py-4 first:border-t-0 md:grid-cols-5 md:first:border-t"
                data-testid="evidence-stat"
                data-metric={item.metric}
                data-baseline={item.baseline}
                data-observed={item.observed}
                data-deviation={item.deviation}
              >
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">指标</span>
                  <strong className="block text-sm font-semibold text-foreground">{item.metric}</strong>
                  <time className="mt-1 block text-xs leading-5 text-muted-foreground">{item.timeLabel}</time>
                </div>
                <div className="min-w-0 text-sm">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">基线</span>
                  <span>{item.baseline.toFixed(item.digits)} <span className="text-xs text-muted-foreground">{item.unit}</span></span>
                </div>
                <div className="min-w-0 text-sm font-medium">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">观察值</span>
                  <span>{item.observed.toFixed(item.digits)} <span className="text-xs font-normal text-muted-foreground">{item.unit}</span></span>
                </div>
                <div className="min-w-0 text-sm font-medium">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">偏差</span>
                  <span>{item.deviation > 0 ? "+" : ""}{item.deviation.toFixed(item.digits)} <span className="text-xs font-normal text-muted-foreground">{item.unit}</span></span>
                </div>
                <div className="col-span-2 min-w-0 text-sm leading-6 text-muted-foreground md:col-span-1 md:text-xs">
                  <span className="mb-1 block text-xs text-muted-foreground md:hidden">方法</span>
                  {item.method}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </SectionCard>
  )
}
