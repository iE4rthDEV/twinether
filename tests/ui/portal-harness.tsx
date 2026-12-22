/* eslint-disable react-refresh/only-export-components -- test entry, never hot reloaded */
import { useEffect, useState, type JSX } from 'react'
import { createRoot } from 'react-dom/client'
import { useBackend } from '../../src/renderer/src/hooks/use-backend'
import { usePortalDns, type PortalDnsState } from '../../src/renderer/src/hooks/use-portal-dns'
import {
  usePortalHosts,
  type PortalHostsState
} from '../../src/renderer/src/hooks/use-portal-hosts'

declare global {
  interface Window {
    /** The latest rendered state, so tests can call the hooks as a page would. */
    harness?: { portal: PortalDnsState; hosts: PortalHostsState; navigationLocked: boolean }
    setPageMounted: (mounted: boolean) => void
  }
}

function PortalPage({
  ready,
  navigationLocked,
  onLock
}: {
  ready: boolean
  navigationLocked: boolean
  onLock: (locked: boolean) => void
}): null {
  const portal = usePortalDns(ready)
  const hosts = usePortalHosts({
    status: portal.status,
    canStart: ready && portal.status?.enabled === true && !portal.stale,
    disabled: portal.busy || portal.checking,
    onBusyChange: onLock
  })
  useEffect(() => {
    window.harness = { portal, hosts, navigationLocked }
    return () => {
      window.harness = undefined
    }
  })
  return null
}

function Harness(): JSX.Element | null {
  const { status } = useBackend()
  const [mounted, setMounted] = useState(true)
  const [locked, setLocked] = useState(false)
  useEffect(() => {
    window.setPageMounted = setMounted
  }, [])
  return mounted ? (
    <PortalPage ready={status === 'ready'} navigationLocked={locked} onLock={setLocked} />
  ) : null
}

createRoot(document.getElementById('root')!).render(<Harness />)
