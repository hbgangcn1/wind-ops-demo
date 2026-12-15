import { getRuleSummary } from "@/domain/converge"
import type { Alternative, EventRecord } from "@/domain/types"
import { GENERATED_DRAFT_LABEL } from "@/scenario/artifacts"
import type { EvidenceStat } from "@/scenario/evidence"
import { buildScenarioNarrative } from "@/scenario/narrative"

export const turbineIds = [
  "WT-01",
  "WT-02",
  "WT-03",
  "WT-04",
  "WT-05",
  "WT-06",
  "WT-07",
  "WT-08",
  "WT-09",
  "WT-10",
] as const

export type TurbineId = (typeof turbineIds)[number]
export type CaseTone = "anomaly" | "quality" | "constraint" | "maintenance" | "normal"

export type CaseContent = {
  headline: string
  summary: string
  explanation: string
  tone: CaseTone
  candidates: Alternative[]
  falsifiers: string[]
  manualCitations: string[]
  emptyDifferential?: string
  actionNote?: string
}

export function isTurbineId(value: string): value is TurbineId {
  return turbineIds.includes(value as TurbineId)
}

export const rulePredicates: Readonly<Record<string, string>> = {
  R1: "gb_oil_t - 基线拟合均值 > +8°C，连续 ≥12 个有效间隔；全场热浪守卫与 temp_frozen 守卫均不触发。",
  R2: "max(pitch1, pitch2, pitch3) - min(pitch1, pitch2, pitch3) > 2.5°，连续 ≥6 个有效间隔且 ws >= 4 m/s；偏差桨叶 pmc > 1.5 × sibling_avg(pmc)；14 天内 ≥4 个 qualifying runs；pitch_frozen 守卫不触发。",
  R3: "abs(mean(circ_diff(wd, nacelle_pos))) > 10°，符号一致性 ≥80%；run length ≥6 个间隔，30 天内 ≥3 个 runs；vane_frozen 守卫不触发。",
  R4: "Region 2（3 ≤ ws < 12 m/s）power residual < -10%，连续 ≥12 个有效间隔；cap-signature、icing（amb_t < 2°C）与 anemo_frozen 守卫均不触发。",
  DQ1: "Sensor value constant for ≥3h（18 intervals），同时相关传感器读数发生变化。",
  DQ2: "≥6 consecutive intervals with st=\"nodata\" or all fields null。",
  XC1: "st=\"curtail\" for ≥6 intervals OR power pinned at fixed percentage of expected（cap signature）。",
  MN1: "Alarms overlap with calendar maintenance window。",
  BEN1: "Merged alarm group with no R1-R4, DQ1, DQ2, XC1, or MN1 match。",
}

export const ruleGuards: Readonly<Record<string, readonly string[]>> = {
  R1: ["全场热浪：未触发", "temp_frozen：未触发（油温未恒定 ≥3h）"],
  R2: ["pitch_frozen：未触发（桨角未恒定 ≥3h）", "电机电流附加证据：满足"],
  R3: ["vane_frozen：未触发（风向未恒定 ≥3h 且机舱位置变化）", "符号一致性与运行段要求：满足"],
  R4: ["cap-signature：未触发", "icing：未触发（amb_t ≥2°C）", "anemo_frozen：未触发"],
  DQ1: ["按数据质量分流，不形成设备故障假设"],
  DQ2: ["缺失间隔不参与设备故障规则推断"],
  XC1: ["按外部约束分流，不形成设备故障假设"],
  MN1: ["维护窗口内报警按计划工作分流"],
  BEN1: ["无持续规则触发，保留原始报警供复查"],
}

export const caseContent: Record<TurbineId, CaseContent> = {
  "WT-01": {
    headline: "计划维护，不是新增设备故障",
    summary: "MN1 将状态变化归入已登记维护窗口；按工作计划执行，不把维护报警升级为异常。",
    explanation: "事件 EVT-01 与维护日历重叠，规则因此按 MN1 分流。油温与振动的事件窗口均值接近各自基线，当前页面只呈现计划工作及其边界，不增加设备故障假设。",
    tone: "maintenance",
    candidates: [],
    emptyDifferential: "计划维护已解释本组状态变化，不展开设备故障候选。",
    falsifiers: [
      "维护日历被证明登记错误，且报警实际发生在计划窗口之外。",
      "维护结束后仍出现满足 R1-R4 的持续证据，则重新打开独立诊断事件。",
    ],
    manualCitations: ["《运行维护规程》§2.3 计划维护", "《交接班手册》§1.4 维护窗口"],
  },
  "WT-02": {
    headline: "传感器/数据质量，设备很可能正常",
    summary: "DQ1 识别到风向读数冻结，而机舱位置仍有变化；先检查风向标，不将读数异常当作偏航故障。",
    explanation: "D9 的风向读数固定为 312.4°，持续 54 个十分钟间隔；同一窗口机舱位置发生阶跃变化。这符合 DQ1 的冻结传感器模式，设备故障候选不因此成立，下一步是 P3 风向标检查与校准。",
    tone: "quality",
    candidates: [],
    emptyDifferential: "当前证据指向数据质量；没有确认设备故障，不展开故障候选。",
    falsifiers: [
      "现场独立风向测量与冻结读数一致，并证明机舱位置通道才是错误数据源。",
      "更换或校准风向标后，仍出现满足 R3 的三段同向偏航偏差。",
    ],
    manualCitations: ["《传感器手册》§5.2 风向标冻结", "《校准规程》§3.2 风向零点"],
    actionNote: "P3 传感器检查与校准，不计入确认异常工单。",
  },
  "WT-03": {
    headline: "齿轮箱热异常，需现场核查",
    summary: "R1 的持续油温残差与振动上升共同构成确认异常；具体零件原因仍需油样、频谱和现场检查。",
    explanation: "EVT-04 的油温事件均值高于拟合基线，振动同期上升，而环境温度均值仅小幅变化。R1 的持续性与守卫结果支持优先检查齿轮箱；解释文本不替代油样、振动频谱或人工判断。",
    tone: "anomaly",
    candidates: [
      {
        candidate: "齿轮箱机械或润滑异常（假设）",
        strength: "高",
        supporting: ["R1 持续油温残差条件已由派生事件确认", "事件窗口油温与振动均值均高于基线"],
        contradicting: ["没有油样和振动频谱，不能指定具体零件或损伤形式"],
      },
      {
        candidate: "冷却效率下降（假设）",
        strength: "中",
        supporting: ["油温残差持续偏高可与散热能力下降相容"],
        contradicting: ["缺少冷却回路温度、流量与风机状态；振动上升也不能仅由冷却解释"],
      },
      {
        candidate: "环境温度导致的热波动",
        strength: "低",
        supporting: ["环境温度变化本来就可能影响油温"],
        contradicting: ["全场热浪守卫未触发", "事件窗口环境温度均值相对基线仅约 +0.10°C"],
      },
    ],
    falsifiers: [
      "同功率与环境温度下，油温残差回到 +8°C 以下，且不再形成 ≥12 个连续有效间隔的运行段。",
      "现场油样、振动频谱和齿轮箱检查均无异常，同时发现可复现的温度测量偏差。",
    ],
    manualCitations: ["《齿轮箱维护手册》§4.2 热平衡", "《状态监测规程》§2.1 温度与振动联检"],
    actionNote: "优先生成 P1 检查建议，现场完成油样、热像与振动复测后再决定维修。",
  },
  "WT-04": {
    headline: "设备正常，短暂报警已排除",
    summary: "BEN1 保留油温与桨角短暂波动供复查，但持续性和附加证据均未满足确认规则。",
    explanation: "WT-04 的 A1 与 A3 报警分别形成短暂事件，未满足 R1 或 R2 的完整条件。当前按正常设备处理，原始报警仍可追溯；一次阈值穿越不等于持续异常。",
    tone: "normal",
    candidates: [
      {
        candidate: "短暂运行波动",
        strength: "中",
        supporting: ["报警窗口短，未形成规则要求的持续运行段"],
        contradicting: ["十分钟均值无法排除更快的瞬态，需要时可用更高频数据复核"],
      },
      {
        candidate: "传感器噪声",
        strength: "低",
        supporting: ["孤立阈值穿越可与测量噪声相容"],
        contradicting: ["没有独立传感器比对，不能把噪声作为确定原因"],
      },
    ],
    falsifiers: [
      "后续油温残差形成 ≥12 个连续有效间隔并超过 +8°C。",
      "桨角不对称与电机电流同时满足 R2，且 14 天内达到规定运行段数。",
    ],
    manualCitations: ["《报警处置规程》§1.2 短暂波动", "《齿轮箱维护手册》§4.1 阈值与持续性"],
  },
  "WT-05": {
    headline: "Region 2 功率性能偏差",
    summary: "R4 在排除限功率、结冰与风速计冻结后仍满足持续功率残差条件，需检查功率曲线与现场工况。",
    explanation: "A5 报警点的实发功率与期望功率比值持续低于基线，派生事件已排除固定限功率签名、低环境温度与风速计冻结。结论是功率性能偏差，不直接指定叶片、发电机或控制器原因。",
    tone: "anomaly",
    candidates: [
      {
        candidate: "气动或功率性能下降（假设）",
        strength: "中",
        supporting: ["Region 2 功率残差持续满足 R4", "限功率与结冰守卫未触发"],
        contradicting: ["没有叶片检查、湍流强度和更高频控制数据，不能指定气动机制"],
      },
      {
        candidate: "风速测量偏差（假设）",
        strength: "低",
        supporting: ["期望功率依赖风速输入，测量偏差会改变残差"],
        contradicting: ["anemo_frozen 守卫未触发；仍需独立风速测量才能确认偏差"],
      },
    ],
    falsifiers: [
      "使用独立风速计重算后，Region 2 功率残差不再低于 -10% 或持续不足 12 个有效间隔。",
      "发现未登记的限功率指令或结冰记录，能够解释全部功率偏差。",
    ],
    manualCitations: ["《功率曲线手册》§3.0 Region 2", "《现场性能测试》§2.4 独立风速比对"],
    actionNote: "生成 P2 性能检查建议，先核对功率曲线、限功率记录和独立风速。",
  },
  "WT-06": {
    headline: "没有数据，不做推断",
    summary: "D17 共有 72 个 nodata 间隔；DQ2 只确认通信与数据质量问题，不生成设备正常或故障结论。",
    explanation: "本机事件日内共有 72 个 nodata 间隔，最长连续段为 20 个间隔。缺失区间不参与物理量统计或故障候选排序；应先恢复通信与点表采集，再用恢复后的完整数据重新评估。",
    tone: "quality",
    candidates: [],
    emptyDifferential: "没有数据，不做推断；通信恢复前不排列设备故障候选。",
    falsifiers: [
      "通信恢复且补齐数据后，出现满足 R1-R4 的完整持续证据。",
      "通信与点表复核证明 nodata 标记错误，且原始物理量实际完整可用。",
    ],
    manualCitations: ["《通信运维手册》§2.2 数据中断", "《数据治理规程》§1.1 缺失值边界"],
    actionNote: "先恢复遥测与采集，不生成设备故障工单。",
  },
  "WT-07": {
    headline: "变桨性能偏差，需检查 2 号桨叶",
    summary: "R2 的派生事件结合桨角不对称与 2 号电机电流异常；现场需区分执行机构与编码器问题。",
    explanation: "EVT-09 归集了 22 条 A3 报警，事件窗口 2 号变桨电机电流均值明显高于拟合基线。R2 的持续运行段和附加电流证据支持变桨性能检查，但 SCADA 均值不能单独指定机械卡涩位置。",
    tone: "anomaly",
    candidates: [
      {
        candidate: "2 号变桨执行机构异常（假设）",
        strength: "中",
        supporting: ["派生事件满足 R2 的运行段与附加电流条件", "2 号电机电流事件均值高于基线"],
        contradicting: ["缺少现场扭矩、编码器比对和高频电流，不能确认卡涩机构"],
      },
      {
        candidate: "桨角编码器偏差（假设）",
        strength: "中",
        supporting: ["角度不对称也可能来自测量通道"],
        contradicting: ["电机电流升高不是单独由角度显示偏差自然推出的结果，需要现场比对"],
      },
    ],
    falsifiers: [
      "三支桨叶独立编码器比对后，不对称消失且 2 号电机电流不再超过兄弟桨叶的 1.5 倍。",
      "高频数据证明角度通道冻结或时间对齐错误，R2 的 qualifying runs 不再成立。",
    ],
    manualCitations: ["《变桨维护手册》§4.4 电机电流", "《变桨维护手册》§3.3 编码器比对"],
    actionNote: "生成 P1 变桨检查建议，执行三桨角度、电机电流与编码器同步比对。",
  },
  "WT-08": {
    headline: "电网限功率，不是设备故障",
    summary: "XC1 识别 18 个连续 curtail 间隔及固定功率上限签名；功率不足由外部电网约束解释。",
    explanation: "D13 13:00-16:00 的状态为 curtail，实发功率随风速对应的期望值按固定比例受限。R4 的 cap-signature 守卫因此阻止设备故障推断，下一步是核对调度指令与限功率记录。",
    tone: "constraint",
    candidates: [],
    emptyDifferential: "外部限功率已解释功率下降，不展开设备故障候选。",
    falsifiers: [
      "调度记录证明该窗口没有限功率指令，且解除约束后功率偏差仍满足 R4。",
      "状态通道或功率点表映射被证明错误，固定上限签名不再存在。",
    ],
    manualCitations: ["《并网运行规程》§6.1 调度限功率", "《功率曲线手册》§1.5 上限签名"],
    actionNote: "核对调度指令与限功率记录，不生成设备故障工单。",
  },
  "WT-09": {
    headline: "偏航性能偏差",
    summary: "R3 给出偏航性能层面的结论。仅凭 SCADA 无法区分 vane-mount offset（风向标安装偏移）与 encoder offset（编码器偏移）；建议工单执行激光对中。",
    explanation: "A4 报警点的绝对偏航误差均高于原始报警阈值，R3 的三段同向运行证据支持偏航性能偏差。SCADA alone cannot distinguish vane-mount offset from encoder offset；因此不宣称具体机构原因，工单要求 laser alignment（激光对中）后再复测。",
    tone: "anomaly",
    candidates: [
      {
        candidate: "vane-mount offset（待现场区分）",
        strength: "中",
        supporting: ["多段同向偏航性能偏差可与固定零点偏移相容"],
        contradicting: ["仅凭 SCADA 无法与编码器偏移区分，不作机构原因结论"],
      },
      {
        candidate: "encoder offset（待现场区分）",
        strength: "中",
        supporting: ["固定编码器零点偏移也可形成同向误差"],
        contradicting: ["仅凭 SCADA 无法与风向标安装偏移区分，需要激光对中"],
      },
    ],
    falsifiers: [
      "激光对中与零点校准后，三个独立运行段不再满足平均偏差、符号一致性或运行段数量要求。",
      "原始风向与机舱位置复核发现时间对齐或点表映射错误，可解释全部同向偏差。",
    ],
    manualCitations: ["《偏航维护手册》§3.1 激光对中", "《偏航维护手册》§2.2 零点与编码器"],
    actionNote: "工单明确执行 laser alignment（激光对中），区分两个零点来源后再复测。",
  },
  "WT-10": {
    headline: "设备正常，短暂报警已排除",
    summary: "发电机温度与偏航误差的短暂报警均未形成完整确认规则，BEN1 将其归为良性事件。",
    explanation: "WT-10 的 A2 与 A4 各自只有短暂报警窗口，缺少持续温度异常或同向偏航运行段。当前设备按正常处理，后续仍以完整规则而非单点阈值重新评估。",
    tone: "normal",
    candidates: [
      {
        candidate: "短暂运行波动",
        strength: "中",
        supporting: ["报警窗口短，未形成 R 规则要求的持续模式"],
        contradicting: ["十分钟聚合可能隐藏快速变化，需要时以高频数据复核"],
      },
      {
        candidate: "湍流或测量噪声",
        strength: "低",
        supporting: ["孤立偏航误差与温度阈值穿越可与外部扰动相容"],
        contradicting: ["没有独立气象和传感器比对，不能确定扰动来源"],
      },
    ],
    falsifiers: [
      "发电机温度形成持续异常并出现独立绝缘或冷却证据。",
      "偏航误差达到 R3 的符号一致性、运行长度与三段运行要求。",
    ],
    manualCitations: ["《报警处置规程》§1.2 短暂波动", "《偏航维护手册》§2.1 湍流影响"],
  },
}

// ---------------------------------------------------------------------------
// Honesty labels and section copy (preset vs generated)
// ---------------------------------------------------------------------------

/** Preset prose is a pre-generated AI draft; the chip text is kept byte-identical. */
export const PRESET_EXPLANATION_LABEL = "AI 草稿，需人工确认"
export const PRESET_BOUNDARY_CAPTION = "故障假设由规则与证据给出，大模型只解释与起草"

/** Generated prose is rule-template text; no LLM is involved at any point. */
export const GENERATED_BOUNDARY_CAPTION = "本场景说明由规则与证据模板生成，不调用大模型"
export const PRESET_SIMILAR_CASES_DESCRIPTION =
  "来自合成 work-orders.json，按本机与同优先级检索；仅作检查路径参考，不代表历史故障标签。"
export const GENERATED_SIMILAR_CASES_DESCRIPTION =
  "来自当前场景的合成工单，按本机与同优先级检索；仅作检查路径参考，不代表历史故障标签。"

// ---------------------------------------------------------------------------
// R1 truth alignment (GAP-9)
// ---------------------------------------------------------------------------

/**
 * Displayed rule summary. The shipped `events.json` still carries the legacy
 * R1 copy ("≥6 个间隔"， bytes must not change), and generated events already
 * carry the corrected summary; this helper guarantees the UI never shows the
 * wrong R1 predicate, in either mode. Non-R1 summaries pass through verbatim.
 */
export function formatRuleSummary(event: Pick<EventRecord, "rule_id" | "rule_summary">): string {
  if (event.rule_id === "R1") return getRuleSummary("R1", "generated")
  return event.rule_summary
}

// ---------------------------------------------------------------------------
// Diagnosis surface: one narrative seam for preset and generated modes
// ---------------------------------------------------------------------------

export type DiagnosisMode = "preset" | "generated"

export type DiagnosisSurface = {
  /** Verdict panel copy plus differential/falsifier/action content. */
  content: CaseContent
  /** Chip label on the explanation card (AI 草稿 vs 规则模板生成). */
  explanationLabel: string
  /** Boundary caption rendered under the explanation body. */
  boundaryCaption: string
  /** 相似案例 section description (work-orders.json vs 当前场景合成工单). */
  similarCasesDescription: string
}

/** Generated-mode fallback when the scenario data could not be loaded. */
const GENERATED_UNAVAILABLE_CONTENT: CaseContent = {
  headline: "诊断数据暂时不可用",
  summary: "当前场景的数据未能加载，无法基于规则与证据形成诊断结论。",
  explanation: "",
  tone: "normal",
  candidates: [],
  falsifiers: [],
  manualCitations: [],
}

/**
 * Resolves the diagnosis copy for the active scenario mode — the single place
 * where curated preset prose and generated rule templates meet. Preset keeps
 * the curated per-turbine `caseContent`; generated mode builds the narrative
 * from the computed evidence stats, with no per-turbine preset text.
 */
export function resolveDiagnosisSurface(input: {
  mode: DiagnosisMode
  turbineId: TurbineId
  event: EventRecord | null
  stats?: EvidenceStat[]
}): DiagnosisSurface {
  if (input.mode === "generated") {
    if (input.event === null) {
      return {
        content: GENERATED_UNAVAILABLE_CONTENT,
        explanationLabel: GENERATED_DRAFT_LABEL,
        boundaryCaption: GENERATED_BOUNDARY_CAPTION,
        similarCasesDescription: GENERATED_SIMILAR_CASES_DESCRIPTION,
      }
    }
    const narrative = buildScenarioNarrative({ event: input.event, stats: input.stats ?? [] })
    return {
      content: {
        headline: narrative.headline,
        summary: narrative.summary,
        explanation: narrative.explanation,
        tone: narrative.tone,
        candidates: narrative.candidates,
        falsifiers: narrative.falsifiers,
        manualCitations: narrative.citations,
        emptyDifferential: narrative.emptyDifferential || undefined,
        actionNote: narrative.actionNote,
      },
      explanationLabel: narrative.label,
      boundaryCaption: GENERATED_BOUNDARY_CAPTION,
      similarCasesDescription: GENERATED_SIMILAR_CASES_DESCRIPTION,
    }
  }
  return {
    content: caseContent[input.turbineId],
    explanationLabel: PRESET_EXPLANATION_LABEL,
    boundaryCaption: PRESET_BOUNDARY_CAPTION,
    similarCasesDescription: PRESET_SIMILAR_CASES_DESCRIPTION,
  }
}
