import { useId } from "react"
import { Database } from "lucide-react"
import { DataQualityBadge } from "@/components/common"
import type { OverviewDataQualityView } from "@/scenario/overview-view"

type DataQualityBannerProps = {
  banner: OverviewDataQualityView
}

export function DataQualityBanner({ banner }: DataQualityBannerProps) {
  const titleId = useId()

  return (
    <section
      className="rounded-lg border border-info/40 bg-info/5 p-4"
      aria-labelledby={titleId}
      data-testid="data-quality-banner"
    >
      <div className="flex items-start gap-3">
        <Database className="mt-0.5 size-5 shrink-0 text-info" aria-hidden="true" />
        <div>
          <h2 id={titleId} className="m-0 text-base font-semibold">数据质量与运行约束</h2>
          <p className="mb-0 mt-1 text-sm text-muted-foreground">
            {banner.intro}
          </p>
        </div>
      </div>
      {banner.items.length > 0 ? (
        <ul className="m-0 mt-4 grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-4">
          {banner.items.map((item) => (
            <li key={item.eventId} className="min-w-0 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm font-semibold">{item.turbineId}</strong>
                <DataQualityBadge status={item.status} label={item.label} />
              </div>
              <p className="mb-0 mt-2 text-xs text-muted-foreground">{item.action}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
