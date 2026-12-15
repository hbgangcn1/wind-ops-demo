/**
 * narrative.ts — rule/classification-keyed narrative templates.
 *
 * One template per rule id (R1-R4, DQ1, DQ2, XC1, MN1, BEN1): headline,
 * summary, explanation, differential candidates, falsifiers, manual
 * citations and an action note. Every number in the generated copy is
 * interpolated from the computed evidence stats (src/scenario/evidence.ts)
 * — there is no per-turbine prose and no preset literal (EVT-04 / 312.4 /
 * D17 or similar) anywhere in the output. The explanation carries the
 * honesty label 规则模板生成，需人工确认 (no LLM, no runtime AI claims).
 *
 * The exported predicates/guards mirror the corrected rule semantics: the
 * R1 predicate states the actual code contract — residual against the
 * per-turbine baseline mean, sustained for ≥12 consecutive valid intervals
 * (the shipped rule copy's "≥6 / T_expected" wording is wrong and is fixed
 * in the UI by Todo 9).
 *
 * Browser-safe (no Node globals).
 */
import type { Alternative, EventRecord } from '../domain/types';
import type { EvidenceStat } from './evidence';
import { GENERATED_DRAFT_LABEL } from './artifacts';

export type NarrativeTone = 'anomaly' | 'quality' | 'constraint' | 'maintenance' | 'normal';

export interface GeneratedNarrative {
  ruleId: string;
  headline: string;
  summary: string;
  explanation: string;
  tone: NarrativeTone;
  candidates: Alternative[];
  falsifiers: string[];
  citations: string[];
  actionNote: string;
  /** Shown where the preset uses an empty differential panel. */
  emptyDifferential: string;
  /** Corrected rule predicate (machine-checked against the rule code). */
  predicate: string;
  /** Corrected guard outcomes for the rule. */
  guards: string[];
  /** Honesty label: rule-template text, human confirmation required. */
  label: string;
}

export interface NarrativeInput {
  event: EventRecord;
  stats: EvidenceStat[];
}

// ---------------------------------------------------------------------------
// Corrected rule predicates and guards
// ---------------------------------------------------------------------------

export const narrativeRulePredicates: Readonly<Record<string, string>> = {
  R1: 'gb_oil_t − 基线拟合均值 > +8°C，连续 ≥12 个有效间隔；全场热浪与温度冻结守卫均不触发。',
  R2: 'max(pitch1, pitch2, pitch3) − min(pitch1, pitch2, pitch3) > 2.5°，连续 ≥6 个有效间隔且 ws ≥ 4 m/s；偏差桨叶 pmc > 1.5 × sibling_avg(pmc)；14 天内 ≥4 个 qualifying runs 或单个 ≥6 间隔长运行段；pitch_frozen 守卫不触发。',
  R3: 'abs(mean(circ_diff(wd, nacelle_pos))) > 10°，符号一致性 ≥80%；run length ≥6 个间隔，30 天内 ≥3 个 runs；vane_frozen 守卫不触发。',
  R4: 'Region 2（3 ≤ ws < 12 m/s）power residual < -10%，连续 ≥12 个有效间隔；cap-signature、icing（amb_t < 2°C）与 anemo_frozen 守卫均不触发。',
  DQ1: '风向读数连续 ≥18 个间隔（3 小时）恒定，且同期机舱位置变化 > 5°。',
  DQ2: '连续 ≥6 个间隔 st="nodata" 或关键遥测量缺失。',
  XC1: '日历限功率窗口内的 A5 运行段，或功率以固定比例低于期望（cap signature）。',
  MN1: '报警与日历维护窗口重叠，状态变化按计划工作分流。',
  BEN1: '归并报警组未匹配任何 R1-R4/DQ1/DQ2/XC1/MN1 规则，按良性事件保留。',
};

export const narrativeRuleGuards: Readonly<Record<string, readonly string[]>> = {
  R1: ['全场热浪：未触发', 'temp_frozen：未触发（油温未恒定 ≥3h）'],
  R2: ['pitch_frozen：未触发（桨角未恒定 ≥3h）', '电机电流附加证据：满足'],
  R3: ['vane_frozen：未触发（风向未恒定 ≥3h 且机舱位置变化）', '符号一致性与运行段要求：满足'],
  R4: ['cap-signature：未触发', 'icing：未触发（amb_t ≥2°C）', 'anemo_frozen：未触发'],
  DQ1: ['按数据质量分流，不形成设备故障假设'],
  DQ2: ['缺失间隔不参与设备故障规则推断'],
  XC1: ['按外部约束分流，不形成设备故障假设'],
  MN1: ['维护窗口内报警按计划工作分流'],
  BEN1: ['无持续规则触发，保留原始报警供复查'],
};

// ---------------------------------------------------------------------------
// Evidence interpolation helpers
// ---------------------------------------------------------------------------

type StatField = 'baseline' | 'observed' | 'deviation';

/** Interpolates a computed stat ("54.7°C"); 暂缺 when the stat is missing. */
function fmtStat(stats: EvidenceStat[], id: string, field: StatField): string {
  const stat = stats.find((candidate) => candidate.id === id);
  if (stat === undefined) return '暂缺';
  return `${stat[field]}${stat.unit}`;
}

// ---------------------------------------------------------------------------
// Per-rule templates
// ---------------------------------------------------------------------------

const TONE_BY_RULE: Record<string, NarrativeTone> = {
  R1: 'anomaly',
  R2: 'anomaly',
  R3: 'anomaly',
  R4: 'anomaly',
  DQ1: 'quality',
  DQ2: 'quality',
  XC1: 'constraint',
  MN1: 'maintenance',
  BEN1: 'normal',
};

interface RuleTemplate {
  headline: string;
  summary: (event: EventRecord, stats: EvidenceStat[]) => string;
  explanation: (event: EventRecord, stats: EvidenceStat[]) => string;
  candidates: (stats: EvidenceStat[]) => Alternative[];
  falsifiers: string[];
  citations: string[];
  actionNote: string;
  emptyDifferential: string;
}

const TEMPLATES: Record<string, RuleTemplate> = {
  R1: {
    headline: '齿轮箱热异常，需现场核查',
    summary: (event, stats) =>
      `R1 确认${event.turbineId}齿轮箱油温相对基线的残差持续超过 +8°C：事件窗口油温均值 ${fmtStat(stats, 'oil', 'observed')}，基线均值 ${fmtStat(stats, 'oil', 'baseline')}。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：事件窗口油温均值 ${fmtStat(stats, 'oil', 'observed')}（基线 ${fmtStat(stats, 'oil', 'baseline')}，偏差 ${fmtStat(stats, 'oil', 'deviation')}），振动均值 ${fmtStat(stats, 'vibration', 'observed')}（基线 ${fmtStat(stats, 'vibration', 'baseline')}），环境温度均值偏差 ${fmtStat(stats, 'ambient', 'deviation')}。R1 的判定要求残差连续 ≥12 个有效间隔高于 +8°C，全场热浪与温度冻结守卫未触发。解释文本不替代油样、振动频谱或人工判断。`,
    candidates: (stats) => [
      {
        candidate: '齿轮箱机械或润滑异常（假设）',
        strength: '高',
        supporting: [
          'R1 持续油温残差条件已由派生事件确认',
          `事件窗口油温均值 ${fmtStat(stats, 'oil', 'observed')} 高于基线 ${fmtStat(stats, 'oil', 'baseline')}`,
        ],
        contradicting: ['没有油样和振动频谱，不能指定具体零件或损伤形式'],
      },
      {
        candidate: '冷却效率下降（假设）',
        strength: '中',
        supporting: ['油温残差持续偏高可与散热能力下降相容'],
        contradicting: ['缺少冷却回路温度、流量与风机状态，不能单独确认冷却原因'],
      },
      {
        candidate: '环境温度导致的热波动（假设）',
        strength: '低',
        supporting: ['环境温度变化本来就可能影响油温'],
        contradicting: [`事件窗口环境温度均值偏差仅 ${fmtStat(stats, 'ambient', 'deviation')}`, '全场热浪守卫未触发'],
      },
    ],
    falsifiers: [
      '同功率与环境温度下，油温残差回到 +8°C 以下，且不再形成 ≥12 个连续有效间隔的运行段。',
      '现场油样、振动频谱和齿轮箱检查均无异常，同时发现可复现的温度测量偏差。',
    ],
    citations: ['《齿轮箱维护手册》§4.2 热平衡', '《状态监测规程》§2.1 温度与振动联检'],
    actionNote: '优先生成 P1 检查建议，现场完成油样、热像与振动复测后再决定维修。',
    emptyDifferential: '',
  },
  R2: {
    headline: '变桨性能偏差，需检查桨叶与执行机构',
    summary: (event, stats) =>
      `R2 确认${event.turbineId}变桨角不对称持续超过 2.5° 且偏差桨叶电机电流高于兄弟桨叶：A3 报警点桨角差均值 ${fmtStat(stats, 'pitch-asymmetry', 'observed')}。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：A3 报警点桨角差均值 ${fmtStat(stats, 'pitch-asymmetry', 'observed')}，2 号变桨电机电流事件窗口均值 ${fmtStat(stats, 'pmc2', 'observed')}（基线 ${fmtStat(stats, 'pmc2', 'baseline')}），兄弟桨叶电流均值 ${fmtStat(stats, 'pmc-siblings', 'observed')}。R2 的持续运行段和附加电流证据支持变桨性能检查，但 SCADA 均值不能单独指定机械卡涩位置。`,
    candidates: () => [
      {
        candidate: '变桨执行机构异常（假设）',
        strength: '中',
        supporting: ['派生事件满足 R2 的运行段与附加电流条件'],
        contradicting: ['缺少现场扭矩、编码器比对和高频电流，不能确认卡涩机构'],
      },
      {
        candidate: '桨角编码器偏差（假设）',
        strength: '中',
        supporting: ['角度不对称也可能来自测量通道'],
        contradicting: ['电机电流升高不是单独由角度显示偏差自然推出的结果，需要现场比对'],
      },
    ],
    falsifiers: [
      '三支桨叶独立编码器比对后，不对称消失且偏差桨叶电机电流不再超过兄弟桨叶的 1.5 倍。',
      '高频数据证明角度通道冻结或时间对齐错误，R2 的 qualifying runs 不再成立。',
    ],
    citations: ['《变桨维护手册》§4.4 电机电流', '《变桨维护手册》§3.3 编码器比对'],
    actionNote: '生成 P1 变桨检查建议，执行三桨角度、电机电流与编码器同步比对。',
    emptyDifferential: '',
  },
  R3: {
    headline: '偏航性能偏差',
    summary: (event, stats) =>
      `R3 确认${event.turbineId}偏航误差多段同向且满足符号一致性：事件窗口绝对偏航误差均值 ${fmtStat(stats, 'yaw-event', 'observed')}。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：A4 报警点绝对偏航误差均值 ${fmtStat(stats, 'yaw-alarm', 'observed')}（基线窗口 ${fmtStat(stats, 'yaw-alarm', 'baseline')}），完整事件窗口均值 ${fmtStat(stats, 'yaw-event', 'observed')}。R3 的多段同向运行证据支持偏航性能偏差；仅凭 SCADA 无法区分 vane-mount offset（风向标安装偏移）与 encoder offset（编码器偏移），不作机构原因结论。`,
    candidates: () => [
      {
        candidate: 'vane-mount offset（待现场区分）',
        strength: '中',
        supporting: ['多段同向偏航性能偏差可与固定零点偏移相容'],
        contradicting: ['仅凭 SCADA 无法与编码器偏移区分，不作机构原因结论'],
      },
      {
        candidate: 'encoder offset（待现场区分）',
        strength: '中',
        supporting: ['固定编码器零点偏移也可形成同向误差'],
        contradicting: ['仅凭 SCADA 无法与风向标安装偏移区分，需要激光对中'],
      },
    ],
    falsifiers: [
      '激光对中与零点校准后，三个独立运行段不再满足平均偏差、符号一致性或运行段数量要求。',
      '原始风向与机舱位置复核发现时间对齐或点表映射错误，可解释全部同向偏差。',
    ],
    citations: ['《偏航维护手册》§3.1 激光对中', '《偏航维护手册》§2.2 零点与编码器'],
    actionNote: '工单明确执行 laser alignment（激光对中），区分两个零点来源后再复测。',
    emptyDifferential: '',
  },
  R4: {
    headline: 'Region 2 功率性能偏差',
    summary: (event, stats) =>
      `R4 在排除限功率、结冰与风速计冻结后确认${event.turbineId}功率残差持续低于 -10%：A5 报警点功率/期望功率均值 ${fmtStat(stats, 'power-ratio', 'observed')}。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：A5 报警点功率/期望功率均值 ${fmtStat(stats, 'power-ratio', 'observed')}，事件窗口环境温度均值偏差 ${fmtStat(stats, 'ambient', 'deviation')}。派生事件已排除固定限功率签名、低环境温度与风速计冻结；结论是功率性能偏差，不直接指定叶片、发电机或控制器原因。`,
    candidates: () => [
      {
        candidate: '气动或功率性能下降（假设）',
        strength: '中',
        supporting: ['Region 2 功率残差持续满足 R4', '限功率与结冰守卫未触发'],
        contradicting: ['没有叶片检查、湍流强度和更高频控制数据，不能指定气动机制'],
      },
      {
        candidate: '风速测量偏差（假设）',
        strength: '低',
        supporting: ['期望功率依赖风速输入，测量偏差会改变残差'],
        contradicting: ['anemo_frozen 守卫未触发；仍需独立风速测量才能确认偏差'],
      },
    ],
    falsifiers: [
      '使用独立风速计重算后，Region 2 功率残差不再低于 -10% 或持续不足 12 个有效间隔。',
      '发现未登记的限功率指令或结冰记录，能够解释全部功率偏差。',
    ],
    citations: ['《功率曲线手册》§3.0 Region 2', '《现场性能测试》§2.4 独立风速比对'],
    actionNote: '生成 P2 性能检查建议，先核对功率曲线、限功率记录和独立风速。',
    emptyDifferential: '',
  },
  DQ1: {
    headline: '传感器/数据质量：风向读数冻结',
    summary: (event, stats) =>
      `DQ1 识别到${event.turbineId}风向读数在 ${fmtStat(stats, 'frozen-duration', 'observed')} 内恒定为 ${fmtStat(stats, 'frozen-reading', 'observed')}，而机舱位置变化 ${fmtStat(stats, 'nacelle-motion', 'observed')}；先检查风向标，不将读数异常当作偏航故障。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：风向冻结读数 ${fmtStat(stats, 'frozen-reading', 'observed')}（基线均值 ${fmtStat(stats, 'frozen-reading', 'baseline')}），冻结持续 ${fmtStat(stats, 'frozen-duration', 'observed')}，同期机舱位置变化 ${fmtStat(stats, 'nacelle-motion', 'observed')}。这符合 DQ1 的冻结传感器模式，设备故障候选不因此成立，下一步是 P3 风向标检查与校准。`,
    candidates: () => [],
    falsifiers: [
      '现场独立风向测量与冻结读数一致，并证明机舱位置通道才是错误数据源。',
      '更换或校准风向标后，仍出现满足 R3 的三段同向偏航偏差。',
    ],
    citations: ['《传感器手册》§5.2 风向标冻结', '《校准规程》§3.2 风向零点'],
    actionNote: 'P3 传感器检查与校准，不计入确认异常工单。',
    emptyDifferential: '当前证据指向数据质量；没有确认设备故障，不展开故障候选。',
  },
  DQ2: {
    headline: '通信中断（数据质量）',
    summary: (event, stats) =>
      `DQ2 确认${event.turbineId}通信中断：事件窗口 nodata 总间隔 ${fmtStat(stats, 'missing-total', 'observed')}，最长连续 ${fmtStat(stats, 'missing-run', 'observed')}；不生成设备正常或故障结论。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：事件窗口内 nodata 总间隔 ${fmtStat(stats, 'missing-total', 'observed')}，最长连续段 ${fmtStat(stats, 'missing-run', 'observed')}。缺失区间不参与物理量统计或故障候选排序；应先恢复通信与点表采集，再用恢复后的完整数据重新评估。`,
    candidates: () => [],
    falsifiers: [
      '通信恢复且补齐数据后，出现满足 R1-R4 的完整持续证据。',
      '通信与点表复核证明 nodata 标记错误，且原始物理量实际完整可用。',
    ],
    citations: ['《通信运维手册》§2.2 数据中断', '《数据治理规程》§1.1 缺失值边界'],
    actionNote: '先恢复遥测与采集，不生成设备故障工单。',
    emptyDifferential: '没有数据，不做推断；通信恢复前不排列设备故障候选。',
  },
  XC1: {
    headline: '电网限功率，不是设备故障',
    summary: (event, stats) =>
      `XC1 识别到${event.turbineId}限功率窗口：事件窗口连续 curtail ${fmtStat(stats, 'curtail-duration', 'observed')}，功率/期望功率均值 ${fmtStat(stats, 'cap-ratio', 'observed')}；功率不足由外部电网约束解释。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：事件窗口连续 curtail ${fmtStat(stats, 'curtail-duration', 'observed')}，实发功率与期望功率的固定比值 ${fmtStat(stats, 'cap-ratio', 'observed')}。R4 的 cap-signature 守卫因此阻止设备故障推断，下一步是核对调度指令与限功率记录。`,
    candidates: () => [],
    falsifiers: [
      '调度记录证明该窗口没有限功率指令，且解除约束后功率偏差仍满足 R4。',
      '状态通道或功率点表映射被证明错误，固定上限签名不再存在。',
    ],
    citations: ['《并网运行规程》§6.1 调度限功率', '《功率曲线手册》§1.5 上限签名'],
    actionNote: '核对调度指令与限功率记录，不生成设备故障工单。',
    emptyDifferential: '外部限功率已解释功率下降，不展开设备故障候选。',
  },
  MN1: {
    headline: '计划维护，不是新增设备故障',
    summary: (event, stats) =>
      `MN1 将${event.turbineId}状态变化归入已登记维护窗口（持续 ${fmtStat(stats, 'maintenance-window', 'observed')}）；按工作计划执行，不把维护报警升级为异常。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：事件与维护日历重叠（窗口 ${fmtStat(stats, 'maintenance-window', 'observed')}），事件窗口油温均值 ${fmtStat(stats, 'oil', 'observed')}（基线 ${fmtStat(stats, 'oil', 'baseline')}）。规则因此按 MN1 分流；当前页面只呈现计划工作及其边界，不增加设备故障假设。`,
    candidates: () => [],
    falsifiers: [
      '维护日历被证明登记错误，且报警实际发生在计划窗口之外。',
      '维护结束后仍出现满足 R1-R4 的持续证据，则重新打开独立诊断事件。',
    ],
    citations: ['《运行维护规程》§2.3 计划维护', '《交接班手册》§1.4 维护窗口'],
    actionNote: '按维护计划执行并记录边界，不生成额外故障工单。',
    emptyDifferential: '计划维护已解释本组状态变化，不展开设备故障候选。',
  },
  BEN1: {
    headline: '设备正常，短暂报警已排除',
    summary: (event, stats) =>
      `BEN1 保留${event.turbineId}的 ${event.raw_alarm_ids.length} 条原始报警供复查（持续约 ${fmtStat(stats, 'benign-duration', 'observed')}），持续性与附加证据均未满足确认规则。`,
    explanation: (_event, stats) =>
      `${GENERATED_DRAFT_LABEL}：${fmtStat(stats, 'benign-temperature', 'observed')} 的报警点均值相对基线 ${fmtStat(stats, 'benign-temperature', 'baseline')}（偏差 ${fmtStat(stats, 'benign-temperature', 'deviation')}），振动事件窗口均值 ${fmtStat(stats, 'vibration', 'observed')}。报警窗口短，未形成规则要求的持续运行段；一次阈值穿越不等于持续异常，原始报警仍可追溯。`,
    candidates: () => [
      {
        candidate: '短暂运行波动（假设）',
        strength: '中',
        supporting: ['报警窗口短，未形成规则要求的持续运行段'],
        contradicting: ['十分钟均值无法排除更快的瞬态，需要时可用更高频数据复核'],
      },
      {
        candidate: '传感器噪声（假设）',
        strength: '低',
        supporting: ['孤立阈值穿越可与测量噪声相容'],
        contradicting: ['没有独立传感器比对，不能把噪声作为确定原因'],
      },
    ],
    falsifiers: [
      '后续同类残差形成规则要求的连续运行段（例如 R1 需要 ≥12 个连续有效间隔）。',
      '补充独立传感器或高频数据后，证明波动源自可定位的设备缺陷。',
    ],
    citations: ['《报警处置规程》§1.2 短暂波动', '《齿轮箱维护手册》§4.1 阈值与持续性'],
    actionNote: '保持观察，按完整规则而非单点阈值重新评估。',
    emptyDifferential: '',
  },
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Builds the narrative bundle for one event from its computed evidence
 * stats. Unknown rule ids fall back to the BEN1-style honest normal copy.
 */
export function buildScenarioNarrative(input: NarrativeInput): GeneratedNarrative {
  const { event, stats } = input;
  const template = TEMPLATES[event.rule_id] ?? TEMPLATES.BEN1;
  const ruleId = TEMPLATES[event.rule_id] === undefined ? 'BEN1' : event.rule_id;
  return {
    ruleId,
    headline: template.headline,
    summary: template.summary(event, stats),
    explanation: template.explanation(event, stats),
    tone: TONE_BY_RULE[ruleId] ?? 'normal',
    candidates: template.candidates(stats),
    falsifiers: template.falsifiers,
    citations: template.citations,
    actionNote: template.actionNote,
    emptyDifferential: template.emptyDifferential,
    predicate: narrativeRulePredicates[ruleId] ?? '谓词未登记，需回到规则规范复核。',
    guards: [...(narrativeRuleGuards[ruleId] ?? [])],
    label: GENERATED_DRAFT_LABEL,
  };
}
