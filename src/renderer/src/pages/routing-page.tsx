import type { JSX } from 'react'
import { AutoFailoverPanel } from '../components/auto-failover-panel'
import { ManualSwitchPanel } from '../components/manual-switch-panel'
import { RouteRestorePanel } from '../components/route-restore-panel'
import { RouteStatusPanel } from '../components/route-status-panel'

export function RoutingPage({ backendReady }: { backendReady: boolean }): JSX.Element {
  return (
    <>
      <RouteStatusPanel />
      <RouteRestorePanel />
      <ManualSwitchPanel backendReady={backendReady} />
      <AutoFailoverPanel backendReady={backendReady} />
    </>
  )
}
