import { createBrowserRouter, Link, RouterProvider } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { PageHeader } from '@/components/layout/PageHeader'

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

async function loadDataModelCardPage() {
  const { DataModelCardPage } = await import('@/pages/model-card/DataModelCardPage')
  return { Component: DataModelCardPage }
}

async function loadScenarioLabPage() {
  const { ScenarioLabPage } = await import('@/pages/scenario-lab/ScenarioLabPage')
  return { Component: ScenarioLabPage }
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

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <AppShell />,
      children: [
        { index: true, lazy: loadFleetOverviewPage },
        { path: 'fleet', lazy: loadFleetOverviewPage },
        { path: 'diagnosis/:turbineId', lazy: loadTurbineDiagnosisPage },
        { path: 'work-order/:workOrderId', lazy: loadWorkOrderDraftPage },
        { path: 'data-model', lazy: loadDataModelCardPage },
        { path: 'scenario-lab', lazy: loadScenarioLabPage },
        { path: '*', lazy: async () => ({ Component: NotFoundPage }) },
      ],
    },
  ],
  { basename },
)

export function AppRouter() {
  return <RouterProvider router={router} />
}
