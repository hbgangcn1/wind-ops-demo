import { SectionCard } from "@/components/common"

const rules = [
  {
    id: "R1",
    name: "齿轮箱过热",
    group: "确认异常",
    threshold: "油温残差 gb_oil_t - T_expected(power, amb_t) > +8°C，连续 ≥6 个有效点；全场热浪与温度冻结守卫必须排除。",
    cannot: "不能定位齿轮、轴承或润滑系统的具体失效件，也不能替代油液分析和振动频谱诊断。",
  },
  {
    id: "R2",
    name: "变桨不对称与电机电流",
    group: "确认异常",
    threshold: "变桨不对称 > 2.5°，≥6 个有效点且 ws ≥ 4 m/s；偏差叶片 pmc > 1.5 × sibling_avg(pmc)；14 天内 ≥4 段，并通过变桨冻结守卫。",
    cannot: "不能单独证明液压、电机或编码器中的哪一个部件失效；冻结变桨传感器不会被判为设备异常。",
  },
  {
    id: "R3",
    name: "偏航偏差与符号一致性",
    group: "确认异常",
    threshold: "abs(mean(circ_diff(wd, nacelle_pos))) > 10°，符号一致性 ≥80%，每段 ≥6 个有效点，30 天内 ≥3 段，并通过风向标冻结守卫。",
    cannot: "不能仅凭 SCADA 区分风向标安装偏移与机舱位置编码器偏移；工单要求激光对中复核。",
  },
  {
    id: "R4",
    name: "Region 2 功率残差",
    group: "确认异常",
    threshold: "3 ≤ ws < 12 m/s 时功率残差 < -10%，连续 ≥12 个有效点；限功率特征、amb_t < 2°C 结冰条件和风速计冻结守卫必须排除。",
    cannot: "不能单独区分叶片气动污染、控制策略问题或传动链损耗，也不能给出具体维修部位。",
  },
  {
    id: "DQ1",
    name: "传感器冻结",
    group: "数据质量",
    threshold: "传感器值恒定 ≥3 小时（18 个间隔），同时相关传感器仍在变化；例如 wd 冻结而 nacelle_pos 变化。",
    cannot: "不能发现持续时间短于 3 小时的间歇冻结，也不能仅凭此规则证明机械设备完全正常。",
  },
  {
    id: "DQ2",
    name: "通信缺口",
    group: "数据质量",
    threshold: "st = nodata 或全部字段为 null，连续 ≥6 个间隔。",
    cannot: "缺口期间不做设备状态推断；也不能把少于 6 个间隔的短抖动归为此类事件。",
  },
  {
    id: "XC1",
    name: "电网限功率",
    group: "外部约束",
    threshold: "st = curtail 连续 ≥6 个间隔，或功率相对期望值固定在某一比例且风速仍变化。",
    cannot: "不能识别电网指令的业务原因，也不能利用限功率窗口评价机组正常功率曲线。",
  },
  {
    id: "MN1",
    name: "计划维护",
    group: "计划维护",
    threshold: "报警时间窗口与维护日历中的计划维护窗口重叠。",
    cannot: "不能证明维护已经完成或设备已经恢复，也不能排除维护窗口之外的并发异常。",
  },
  {
    id: "BEN1",
    name: "未命中规则的良性报警",
    group: "已排除",
    threshold: "归并后的报警组未命中 R1–R4、DQ1、DQ2、XC1 或 MN1。",
    cannot: "不能证明绝对无故障；它只表示当前确定性规则与证据没有形成异常结论，仍需保留原始报警供复核。",
  },
] as const

export function RuleCatalog() {
  return (
    <SectionCard
      id="rules"
      title="规则目录与不可检测边界"
      description="阈值适用于这份合成数据集；上下文守卫先排除数据质量、外部约束和维护场景。"
      className="scroll-mt-20"
      tabIndex={-1}
    >
      <div>
        {rules.map((rule) => (
          <article key={rule.id} className="border-b border-border py-4 first:pt-0 last:border-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-3">
              <code className="rounded-sm border border-border bg-background px-2 py-1 font-mono text-xs font-semibold text-primary">{rule.id}</code>
              <h3 className="m-0 text-sm font-semibold">{rule.name}</h3>
              <span className="text-xs text-muted-foreground">{rule.group}</span>
            </div>
            <dl className="m-0 mt-3 grid gap-3 xl:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-muted-foreground">触发条件与守卫</dt>
                <dd className="m-0 mt-1 break-words text-sm leading-6">{rule.threshold}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted-foreground">不能检测 / 不能证明</dt>
                <dd className="m-0 mt-1 text-sm leading-6 text-muted-foreground">{rule.cannot}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </SectionCard>
  )
}
