import type { ReactNode } from 'react'
import { createBrowserRouter, Link, RouterProvider } from 'react-router-dom'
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

async function loadWorkOrderDraftPage() {
  const { WorkOrderDraftPage } = await import('@/pages/work-order/WorkOrderDraftPage')
  return { Component: WorkOrderDraftPage }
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
      { path: 'work-order/:workOrderId', lazy: loadWorkOrderDraftPage },
      { path: 'data-model', lazy: async () => ({ Component: DataModelPage }) },
      { path: '*', lazy: async () => ({ Component: NotFoundPage }) },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
