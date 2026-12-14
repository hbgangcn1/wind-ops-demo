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

async function loadFleetOverviewPage() {
  const { FleetOverviewPage } = await import('@/pages/fleet/FleetOverviewPage')
  return { Component: FleetOverviewPage }
}

async function loadTurbineDiagnosisPage() {
  const { TurbineDiagnosisPage } = await import('@/pages/diagnosis/TurbineDiagnosisPage')
  return { Component: TurbineDiagnosisPage }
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
      { index: true, lazy: loadFleetOverviewPage },
      { path: 'fleet', lazy: loadFleetOverviewPage },
      { path: 'diagnosis/:turbineId', lazy: loadTurbineDiagnosisPage },
      { path: 'work-order/:workOrderId', lazy: async () => ({ Component: WorkOrderPage }) },
      { path: 'data-model', lazy: async () => ({ Component: DataModelPage }) },
      { path: '*', lazy: async () => ({ Component: NotFoundPage }) },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
