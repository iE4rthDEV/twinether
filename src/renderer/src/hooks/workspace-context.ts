import { createContext, useContext } from 'react'
import type { useNetworkWorkspace } from './use-network-workspace'

export type NetworkWorkspace = ReturnType<typeof useNetworkWorkspace>

export const WorkspaceContext = createContext<NetworkWorkspace | null>(null)

/** Reads the shared workspace. Pages must use this instead of calling useNetworkWorkspace again. */
export function useWorkspace(): NetworkWorkspace {
  const workspace = useContext(WorkspaceContext)
  if (!workspace) throw Error('useWorkspace must be used inside WorkspaceProvider')
  return workspace
}
