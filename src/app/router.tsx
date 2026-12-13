import type { ReactNode } from 'react'
import { createBrowserRouter, Link, RouterProvider, useParams } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { PageHeader } from '@/components/layout/PageHeader'

function PlaceholderPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="placeholder-panel">
      <h2>{title}</h2>
      <p>{children}</p>
    </section>
  )
}

function FleetOverviewPage() {
  return (
    <>
      <PageHeader
        title="全场总览"
        description="从告警收敛到处置，先看清今天需要关注的机组。"
      />
      <PlaceholderPanel title="总览工作区已就绪">
        后续任务将在此接入优先级队列、收敛漏斗与机组状态，让夜班值班员先处理最重要的异常。
      </PlaceholderPanel>
    </>
  )
}

function DiagnosisPage() {
  const { turbineId } = useParams()
  const turbine = turbineId?.toUpperCase() ?? '机组'

  return (
    <>
      <PageHeader
        title={`${turbine} 单机诊断`}
        description="沿证据链检查信号、基线、替代解释与改判条件。"
      />
      <PlaceholderPanel title="诊断工作区已就绪">
        后续任务将在此接入可检查的证据链。规则与证据形成故障假设，生成文字只负责解释与起草。
      </PlaceholderPanel>
    </>
  )
}

function WorkOrderPage() {
  const { workOrderId } = useParams()
  const workOrder = workOrderId?.toUpperCase() ?? '工单'

  return (
    <>
      <PageHeader
        title={`${workOrder} 工单建议`}
        description="把诊断证据转化为可检查、可编辑、可由人决定的行动清单。"
      />
      <PlaceholderPanel title="工单工作区已就绪">
        后续任务将在此接入检查步骤、工具备件与安全注意。所有修改仅保留在本地演示会话中。
      </PlaceholderPanel>
    </>
  )
}

function DataModelPage() {
  return (
    <>
      <PageHeader
        title="数据与模型"
        description="查看合成数据来源、确定性规则、适用边界与真实试点条件。"
      />
      <PlaceholderPanel title="数据说明工作区已就绪">
        后续任务将在此接入数据卡、规则清单与局限说明。合成数据会始终明确标注，不作准确率承诺。
      </PlaceholderPanel>
    </>
  )
}

function NotFoundPage() {
  return (
    <>
      <PageHeader
        title="页面未找到"
        description="当前地址没有对应的运维页面，请返回全场总览继续。"
      />
      <section className="placeholder-panel">
        <h2>无法打开此地址</h2>
        <p>检查链接是否完整，或从主导航选择一个可用页面。</p>
        <Link className="text-link" to="/fleet">返回全场总览</Link>
      </section>
    </>
  )
}

const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, lazy: async () => ({ Component: FleetOverviewPage }) },
      { path: 'fleet', lazy: async () => ({ Component: FleetOverviewPage }) },
      { path: 'diagnosis/:turbineId', lazy: async () => ({ Component: DiagnosisPage }) },
      { path: 'work-order/:workOrderId', lazy: async () => ({ Component: WorkOrderPage }) },
      { path: 'data-model', lazy: async () => ({ Component: DataModelPage }) },
      { path: '*', lazy: async () => ({ Component: NotFoundPage }) },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
