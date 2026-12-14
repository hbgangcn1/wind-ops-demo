import { Info } from "lucide-react"
import { SectionCard } from "@/components/common"

const limitationDetails: Record<string, string> = {
  "10 分钟平均掩盖快速动态": "瞬态冲击、短周期振荡和快速保护动作可能已经被平均掉。",
  "无振动频谱分析": "只有合成振动总量，没有频率、阶次、包络或高频波形。",
  "无叶片检查数据": "没有无人机图像、叶片内部检查或现场外观记录。",
  "无控制动作记录": "无法分析变桨、偏航或转矩控制指令的执行过程，也不会下发控制。",
  "无真实故障标签": "注入场景由生成器指定，不是现场检修结论或独立标注集。",
}

type LimitationsProps = {
  limitations: string[]
  noAccuracyClaims: boolean
}

export function Limitations({ limitations, noAccuracyClaims }: LimitationsProps) {
  return (
    <SectionCard
      id="limitations"
      title="局限与声明"
      description="规则能解释这份合成数据中的模式，但不能越过传感器的观测边界。"
      className="scroll-mt-20"
      tabIndex={-1}
    >
      {limitations.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground" role="status">数据卡没有提供局限条目。</p>
      ) : (
        <ul className="m-0 list-disc space-y-3 pl-5 marker:text-muted-foreground">
          {limitations.map((limitation) => (
            <li key={limitation} className="pl-1 text-sm leading-6">
              <strong className="font-medium text-foreground">{limitation}</strong>
              {limitationDetails[limitation] ? (
                <span className="mt-1 block text-muted-foreground">{limitationDetails[limitation]}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {noAccuracyClaims ? (
        <aside className="mt-6 flex items-start gap-3 rounded-lg border border-info/40 bg-info/5 p-4" aria-label="无准确率声明">
          <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
          <div>
            <strong className="text-sm font-semibold">无准确率声明</strong>
            <p className="mb-0 mt-1 max-w-prose text-sm leading-6 text-muted-foreground">
              本页不报告准确率、精确率、召回率或 F1。合成注入不是独立的现场标注验证集，不能据此推断部署后的诊断表现。
            </p>
          </div>
        </aside>
      ) : null}
      <p className="mb-0 mt-4 max-w-prose text-sm leading-6 text-muted-foreground">
        所有结论都限于合成数据上的规则演示，不构成生产部署、现场诊断或自动控制承诺。
      </p>
    </SectionCard>
  )
}
