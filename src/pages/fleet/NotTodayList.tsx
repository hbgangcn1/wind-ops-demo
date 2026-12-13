import { SectionCard } from "@/components/common"

const explanations = [
  {
    turbineId: "WT-02",
    title: "风向标冻结，不是设备故障",
    reason: "风向读数冻结而机舱位置仍在变化，结论限定为传感器/数据质量问题。安排 P3 传感器检查，不计入 4 张确认异常工单。",
  },
  {
    turbineId: "WT-06",
    title: "通信中断，不做设备推断",
    reason: "合成数据中有 72 个无数据间隔。缺失本身不能证明设备异常，先恢复遥测，再重新评估。",
  },
  {
    turbineId: "WT-08",
    title: "电网限功率，不是功率曲线故障",
    reason: "限功率窗口具有明确的 60% 功率上限特征，属于外部电网约束；功率下降不能直接归因于机组。",
  },
  {
    turbineId: "WT-01",
    title: "计划维护，不是突发故障",
    reason: "状态迁移发生在已登记的 D20–D21 计划维护窗口内，按维护计划执行，不进入确认异常队列。",
  },
]

export function NotTodayList() {
  return (
    <SectionCard
      title="今天不按设备故障处理"
      description="非故障不等于不处理；这些事件的下一步与故障工单不同。"
      className="min-w-0"
    >
      <ul className="m-0 flex list-none flex-col p-0" data-testid="not-today-list">
        {explanations.map((item) => (
          <li key={item.turbineId} className="border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
            <h3 className="m-0 text-sm font-semibold">
              <span className="mr-2 text-info">{item.turbineId}</span>
              {item.title}
            </h3>
            <p className="mb-0 mt-2 max-w-[65ch] text-sm leading-6 text-muted-foreground">
              {item.reason}
            </p>
          </li>
        ))}
      </ul>
    </SectionCard>
  )
}
