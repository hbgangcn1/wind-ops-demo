import { CircleDashed } from "lucide-react"
import { SectionCard } from "@/components/common"

const pilotItems = [
  {
    title: "数据访问",
    description: "获得只读 SCADA 历史数据、状态字、维护日历与时间范围授权，先验证完整性、连续性和时间同步。",
  },
  {
    title: "点位映射",
    description: "逐机确认风速、风向、功率、变桨、温度、振动和状态点位的语义、单位、时区、缺失值与质量码。",
  },
  {
    title: "故障标签",
    description: "把检修记录、现场检查和明确故障窗口关联起来，区分确认故障、疑似故障、数据质量与未知结果。",
  },
  {
    title: "按机型建立基线",
    description: "按风机型号、控制策略、季节和运行区拟合基线，并确保训练窗口不包含待识别异常。",
  },
  {
    title: "工单集成",
    description: "明确建议进入现有工单系统的人工审批、编辑、驳回、责任人和回写边界；演示页不会自动派发。",
  },
  {
    title: "反馈闭环",
    description: "记录现场检查结论与处置结果，用这些结果复核规则、阈值、替代解释和改判条件。",
  },
  {
    title: "安全",
    description: "落实最小权限、传输与存储保护、审计日志、数据保留策略和网络隔离；决策支持通道与控制通道分离。",
  },
] as const

export function RealPilotChecklist() {
  return (
    <SectionCard
      id="real-pilot"
      title="真实试点清单"
      description="从合成演示进入现场试点前，以下条件必须逐项确认；当前没有一项被标记为已完成。"
      className="scroll-mt-20"
      tabIndex={-1}
    >
      <ol className="m-0 list-none p-0">
        {pilotItems.map((item) => (
          <li key={item.title} className="flex items-start gap-3 border-b border-border py-4 first:pt-0 last:border-0 last:pb-0">
            <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="m-0 text-sm font-semibold">{item.title}</h3>
              <p className="mb-0 mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{item.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </SectionCard>
  )
}
