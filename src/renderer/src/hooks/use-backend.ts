import { useEffect, useState } from 'react'
import type { BackendStatus } from '../../../shared/backend'

export interface BackendState {
  status: BackendStatus
  restarting: boolean
  restartFailed: boolean
  /** Increases after each successful restart. Use it as the workspace provider's key. */
  workspaceVersion: number
  /** Resolves to true only when the Agent restarted. */
  restart: () => Promise<boolean>
}

export function useBackend(): BackendState {
  const [status, setStatus] = useState<BackendStatus>('starting')
  const [restarting, setRestarting] = useState(false)
  const [restartFailed, setRestartFailed] = useState(false)
  const [workspaceVersion, setWorkspaceVersion] = useState(0)

  useEffect(() => {
    let active = true
    // A pushed status is newer than the initial read, whichever arrives first.
    let receivedUpdate = false
    const unsubscribe = window.backend.onBackendStatusChanged((next) => {
      receivedUpdate = true
      setStatus(next)
    })
    void window.backend
      .getBackendStatus()
      .then((current) => {
        if (active && !receivedUpdate) setStatus(current)
      })
      .catch(() => {
        if (active && !receivedUpdate) setStatus('unavailable')
      })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  async function restart(): Promise<boolean> {
    if (restarting) return false
    setRestarting(true)
    setRestartFailed(false)
    try {
      await window.backend.restartBackend()
      // Restarting the Agent ends its old monitoring session and event history.
      setWorkspaceVersion((value) => value + 1)
      return true
    } catch {
      setRestartFailed(true)
      return false
    } finally {
      setRestarting(false)
    }
  }

  return { status, restarting, restartFailed, workspaceVersion, restart }
}
