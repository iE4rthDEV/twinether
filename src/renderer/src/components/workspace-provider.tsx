import type { JSX, ReactNode } from 'react'
import { useNetworkWorkspace } from '../hooks/use-network-workspace'
import { WorkspaceContext } from '../hooks/workspace-context'

/** Keep this above navigation: unmounting it ends the monitoring session view and its events. */
export function WorkspaceProvider({
  backendReady,
  children
}: {
  backendReady: boolean
  children: ReactNode
}): JSX.Element {
  const workspace = useNetworkWorkspace(backendReady)
  return <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>
}
