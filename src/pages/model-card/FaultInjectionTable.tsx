import { SectionCard, StatusBadge } from "@/components/common"
import type { OperationalStatus } from "@/components/common"
import type { DataCardData } from "@/data/repository"

const dispositions: Record<string, { status: OperationalStatus; label: string }> = {
  "WT-03": { status: "confirmed_anomaly", label: "合成故障注入" },
  "WT-07": { status: "confirmed_anomaly", label: "合成故障注入" },
  "WT-09": { status: "confirmed_anomaly", label: "合成故障注入" },
  "WT-05": { status: "confirmed_anomaly", label: "合成故障注入" },
  "WT-02": { status: "data_quality", label: "非故障 · 数据质量" },
  "WT-06": { status: "data_quality", label: "非故障 · 通信中断" },
  "WT-08": { status: "external_constraint", label: "非故障 · 电网限功率" },
  "WT-01": { status: "maintenance", label: "非故障 · 计划维护" },
}

function formatTimestamp(value: string) {
  return `${value.slice(0, 10)} ${value.slice(11, 16)} UTC`
}

type FaultInjectionTableProps = {
  injections: DataCardData["injections"]
}

export function FaultInjectionTable({ injections }: FaultInjectionTableProps) {
  return (
    <SectionCard
      id="injections"
      title="故障注入与非故障场景"
      description="每个合成场景都公开；传感器、通信、限功率和计划维护不被当作设备故障。"
      className="scroll-mt-20"
      tabIndex={-1}
    >
      {injections.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground" role="status">没有注入或非故障场景条目。</p>
      ) : (
        <div
          className="max-w-full overflow-x-auto"
          role="region"
          aria-label="合成故障注入与非故障场景表，可横向滚动"
          tabIndex={0}
        >
          <table className="w-full min-w-max border-collapse text-left text-sm">
            <caption className="sr-only">WT-03、WT-07、WT-09、WT-05 的故障注入，以及 WT-02、WT-06、WT-08、WT-01 的非故障场景</caption>
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium" scope="col">机组</th>
                <th className="px-3 py-2 font-medium" scope="col">注入 / 场景</th>
                <th className="px-3 py-2 font-medium" scope="col">时间窗口</th>
                <th className="px-3 py-2 font-medium" scope="col">合成设定</th>
                <th className="px-3 py-2 font-medium" scope="col">处置分类</th>
              </tr>
            </thead>
            <tbody>
              {injections.map((injection) => {
                const disposition = dispositions[injection.turbineId] ?? { status: "unknown" as const, label: "未分类场景" }
                return (
                  <tr key={injection.turbineId} className="border-b border-border last:border-0">
                    <th className="whitespace-nowrap px-3 py-3 font-semibold text-primary" scope="row">{injection.turbineId}</th>
                    <td className="whitespace-nowrap px-3 py-3">{injection.faultType}</td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      <time className="block whitespace-nowrap" dateTime={injection.startTime}>{formatTimestamp(injection.startTime)}</time>
                      <span className="my-1 block">至</span>
                      <time className="block whitespace-nowrap" dateTime={injection.endTime}>{formatTimestamp(injection.endTime)}</time>
                    </td>
                    <td className="px-3 py-3 leading-6">{injection.description}</td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <StatusBadge status={disposition.status} label={disposition.label} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  )
}
