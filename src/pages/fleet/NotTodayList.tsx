import { EmptyState, SectionCard } from "@/components/common"
import type { OverviewNotTodayView } from "@/scenario/overview-view"

type NotTodayListProps = {
  list: OverviewNotTodayView
}

export function NotTodayList({ list }: NotTodayListProps) {
  return (
    <SectionCard
      title="今天不按设备故障处理"
      description="非故障不等于不处理；这些事件的下一步与故障工单不同。"
      className="min-w-0"
    >
      {list.items.length > 0 ? (
        <ul className="m-0 flex list-none flex-col p-0" data-testid="not-today-list">
          {list.items.map((item) => (
            <li key={item.eventId} className="border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0">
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
      ) : (
        <EmptyState compact title="当前没有分流条目" description={list.emptyMessage} />
      )}
    </SectionCard>
  )
}
