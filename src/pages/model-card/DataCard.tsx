import { SectionCard } from "@/components/common"
import type { DataCardData } from "@/data/repository"
import type { EventRecord, WorkOrder } from "@/domain/types"
import {
  computeClassificationHistogram,
  convergenceDescription,
  histogramHeading,
  workOrderBoundaryCopy,
} from "./model-card-content"

const rawAlarmPolicies = [
  { id: "A1", signal: "齿轮箱油温", threshold: "gb_oil_t > 75°C", emission: "逐间隔" },
  { id: "A2", signal: "发电机绕组温度", threshold: "gen_t > 110°C", emission: "逐间隔" },
  { id: "A3", signal: "变桨不对称", threshold: "不对称 > 2.0° 且 ws ≥ 8 m/s", emission: "逐间隔" },
  { id: "A4", signal: "偏航误差", threshold: "abs(circ_diff(wd, nacelle_pos)) > 20°", emission: "逐间隔" },
  { id: "A5", signal: "功率不足", threshold: "ws ≥ 3 m/s 且 p < 0.85 × expected_power(ws)", emission: "逐间隔" },
  { id: "A6", signal: "通信边沿", threshold: "ws 在 null 与非 null 之间切换", emission: "仅边沿" },
  { id: "A7", signal: "振动", threshold: "vib > 4.5 mm/s", emission: "逐间隔" },
  { id: "A8", signal: "状态切换", threshold: "st[i] ≠ st[i-1]，排除 nodata / curtail 切换", emission: "仅边沿" },
] as const

const classificationNotes = [
  { label: "确认异常", note: "R1–R4" },
  { label: "数据质量", note: "DQ1 / DQ2" },
  { label: "外部约束", note: "XC1" },
  { label: "计划维护", note: "MN1" },
  { label: "已排除良性", note: "BEN1" },
] as const

type DataCardProps = {
  data: DataCardData
  /** The active scenario's events; the histogram is computed from them. */
  events: EventRecord[]
  /** The active scenario's work orders; drives the boundary copy. */
  workOrders: WorkOrder[]
  /** Origin-panel provenance note (generated mode only; preset keeps the shipped copy). */
  provenanceNote?: string | null
}

export function DataCard({ data, events, workOrders, provenanceNote }: DataCardProps) {
  const histogram = computeClassificationHistogram(events)
  const histogramValues = [
    histogram.confirmedAnomalies,
    histogram.dataQuality,
    histogram.externalConstraint,
    histogram.maintenance,
    histogram.dismissedBenign,
  ]
  const classificationRows = classificationNotes.map((row, index) => ({
    ...row,
    value: histogramValues[index],
  }))
  const coverage = [
    { label: "风机", value: `${data.coverage.turbines} 台` },
    { label: "时间覆盖", value: `${data.coverage.days} 天` },
    { label: "采样粒度", value: `${data.coverage.intervalMin} 分钟` },
    { label: "单机时间点", value: data.coverage.intervalsPerTurbine.toLocaleString("en-US") },
    { label: "总时间点", value: data.coverage.totalTimestamps.toLocaleString("en-US") },
  ]
  const funnelStages = [
    { label: "原始报警", value: data.funnel.rawAlarms, note: "A1–A8 逐条保留 ID" },
    { label: "归并事件", value: data.funnel.events, note: "同机同类与重叠窗口归并" },
    { label: "非良性事件", value: data.funnel.nonBenign, note: "排除 BEN1" },
    { label: "确认异常", value: data.funnel.confirmed, note: "R1–R4 与证据同时成立" },
  ]

  return (
    <>
      <SectionCard
        id="data-origin"
        title="合成数据与覆盖范围"
        description="固定种子生成的可复现 SCADA；用于演示规则与交互，不对应任何在运风场。"
        actions={<span className="synthetic-badge">合成数据</span>}
        className="scroll-mt-20"
        tabIndex={-1}
      >
        <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 xl:grid-cols-5">
          {coverage.map((item) => (
            <div key={item.label} className="min-w-0 bg-background p-4">
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="m-0 mt-2 text-xl font-semibold text-foreground">{item.value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div>
            <h3 className="m-0 text-sm font-semibold">确定性种子</h3>
            <p className="mb-0 mt-2 text-sm text-muted-foreground">
              <code className="font-mono text-foreground">{data.seed}</code>；相同源码与种子生成相同数据。
            </p>
            {provenanceNote ? (
              <p className="mb-0 mt-2 text-sm font-medium text-warning" data-testid="data-card-provenance-note">
                {provenanceNote}
              </p>
            ) : null}
          </div>
          <div>
            <h3 className="m-0 text-sm font-semibold">风况设定</h3>
            <p className="mb-0 mt-2 text-sm text-muted-foreground">{data.windRegime}</p>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        id="baseline-policy"
        title="基线与原始报警策略"
        description="先建立不含异常窗口的对照，再产生可解释的 A1–A8 原始报警。"
        className="scroll-mt-20"
        tabIndex={-1}
      >
        <div className="grid gap-6 xl:grid-cols-2">
          <section>
            <h3 className="m-0 text-sm font-semibold">基线拟合</h3>
            <p className="mb-0 mt-2 max-w-prose text-sm leading-6 text-muted-foreground">
              {data.baselineMethod}。所有确认异常窗口均排除在基线拟合集之外，避免把异常形态学习成“正常”。
            </p>
          </section>
          <section>
            <h3 className="m-0 text-sm font-semibold">报警职责</h3>
            <p className="mb-0 mt-2 max-w-prose text-sm leading-6 text-muted-foreground">
              {data.alarmPolicy}。原始报警只标记阈值或状态变化，不直接等于设备故障。
            </p>
          </section>
        </div>
        <div
          className="mt-6 max-w-full overflow-x-auto"
          role="region"
          aria-label="A1 至 A8 原始报警阈值表，可横向滚动"
          tabIndex={0}
        >
          <table className="w-full min-w-max border-collapse text-left text-sm">
            <caption className="sr-only">A1 至 A8 原始报警阈值与发出方式</caption>
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium" scope="col">编号</th>
                <th className="px-3 py-2 font-medium" scope="col">信号</th>
                <th className="px-3 py-2 font-medium" scope="col">阈值 / 条件</th>
                <th className="px-3 py-2 font-medium" scope="col">发出方式</th>
              </tr>
            </thead>
            <tbody>
              {rawAlarmPolicies.map((policy) => (
                <tr key={policy.id} className="border-b border-border last:border-0">
                  <th className="px-3 py-3 font-semibold text-primary" scope="row">{policy.id}</th>
                  <td className="px-3 py-3">{policy.signal}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{policy.threshold}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{policy.emission}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        id="convergence"
        title="报警收敛与事件分类"
        description={convergenceDescription(data.funnel)}
        className="scroll-mt-20"
        tabIndex={-1}
      >
        <div className="grid gap-6 xl:grid-cols-2">
          <section aria-labelledby="funnel-heading">
            <h3 id="funnel-heading" className="m-0 text-sm font-semibold">收敛漏斗</h3>
            <ol className="m-0 list-none p-0">
              {funnelStages.map((stage) => (
                <li key={stage.label} className="flex items-center justify-between gap-4 border-b border-border py-3 last:border-0">
                  <div className="min-w-0">
                    <p className="m-0 text-sm font-medium">{stage.label}</p>
                    <p className="mb-0 mt-1 text-xs text-muted-foreground">{stage.note}</p>
                  </div>
                  <strong className="shrink-0 text-xl font-semibold">{stage.value}</strong>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="histogram-heading">
            <h3 id="histogram-heading" className="m-0 text-sm font-semibold">{histogramHeading(histogram)}</h3>
            <dl className="m-0">
              {classificationRows.map((row) => (
                <div key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 border-b border-border py-3 last:border-0">
                  <dt className="text-sm">{row.label}</dt>
                  <dd className="m-0 text-sm text-muted-foreground">{row.note}</dd>
                  <dd className="m-0 w-6 text-right text-sm font-semibold">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </SectionCard>

      <SectionCard
        id="score-work-order"
        title="健康分与工单策略"
        description="排序分与行动边界都公开；分数不是故障概率，工单也不等于自动派发。"
        className="scroll-mt-20"
        tabIndex={-1}
      >
        <h3 className="m-0 text-sm font-semibold">健康分公式</h3>
        <code className="mt-3 block max-w-full overflow-x-auto rounded-md border border-border bg-background px-4 py-3 font-mono text-sm text-primary" data-testid="health-formula">
          {data.healthFormula}
        </code>
        <p className="mb-0 mt-3 text-sm leading-6 text-muted-foreground">
          high、medium、data_quality 分别表示高风险、中风险和数据质量计数；健康分只用于本 demo 的相对排序。
        </p>
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <section>
            <h3 className="m-0 text-sm font-semibold">工单边界</h3>
            <p className="mb-0 mt-2 text-sm leading-6 text-muted-foreground" data-testid="work-order-boundary">
              {workOrderBoundaryCopy(events, workOrders)}
            </p>
          </section>
          <section>
            <h3 className="m-0 text-sm font-semibold">大模型边界</h3>
            <p className="mb-0 mt-2 text-sm leading-6 text-muted-foreground">{data.llmRole}。</p>
          </section>
        </div>
      </SectionCard>
    </>
  )
}
