import { useEffect, useState } from 'react'
import type { BackendStatus, NetworkInterface } from '../../../shared/backend'
import { startInterfaceDiscovery } from '../lib/interface-discovery'

export function usePreferenceAdapters(status: BackendStatus): {
  adapters: NetworkInterface[]
  failed: boolean
} {
  const [adapters, setAdapters] = useState<NetworkInterface[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (status !== 'ready') return
    return startInterfaceDiscovery(
      () => window.backend.getNetworkInterfaces(),
      (items) => {
        if (items) setAdapters(items)
        setFailed(items === null)
      }
    )
  }, [status])
  return { adapters, failed }
}
