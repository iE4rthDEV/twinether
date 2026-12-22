import { useEffect, useState } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import { startInterfaceDiscovery } from '../lib/interface-discovery'
import { adapterRoute } from '../lib/route-control'
import { useAutoFailover } from './use-auto-failover'
import { useCaptivePortal } from './use-captive-portal'
import { useInternetHealth } from './use-internet-health'
import { useLocalHealth } from './use-local-health'
import { useNetworkEvents } from './use-network-events'
import { useRouteControl } from './use-route-control'
import { useTrafficMonitor } from './use-traffic-monitor'

/**
 * Owns discovery, adapter selection, monitoring, health, events and route state.
 *
 * Mount it once, above navigation and theme: unmounting drops the monitoring session
 * and its event log. After restarting the Agent, remount it (for example with a new
 * React key), because the old session no longer exists.
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- callers use the inferred shape
export function useNetworkWorkspace(backendReady: boolean) {
  const monitor = useTrafficMonitor()
  const internetHealth = useInternetHealth(
    backendReady ? monitor.monitoredIds : [],
    backendReady ? monitor.sessionId : null
  )
  const captivePortal = useCaptivePortal(
    backendReady ? monitor.monitoredIds : [],
    backendReady ? monitor.sessionId : null
  )
  const auto = useAutoFailover()
  const routeState = useRouteControl()
  const route = {
    ...routeState,
    // An unread Auto recovery state also blocks manual switching, so only an
    // explicit `false` counts as "nothing pending".
    busy:
      routeState.busy ||
      auto.locked ||
      auto.busy ||
      routeState.status?.autoPending?.present !== false
  }
  const monitoring = monitor.monitoredIds.length > 0
  const [result, setResult] = useState<{ round: number; adapters: NetworkInterface[] | null }>()
  const [selection, setSelection] = useState<string[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [saving, setSaving] = useState(false)
  const [selectionError, setSelectionError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void window.backend
      .getSavedSelection()
      .then((ids) => {
        if (active) setSelection(ids)
      })
      .catch(() => {
        if (active) setSelectionError('โหลดรายการที่เลือกไว้ไม่สำเร็จ ลองเริ่ม Agent ใหม่')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!backendReady) return
    return startInterfaceDiscovery(
      () => window.backend.getNetworkInterfaces(),
      (adapters) => setResult({ round: refresh, adapters })
    )
  }, [refresh, backendReady])

  const loading = result?.round !== refresh
  const loadError = !loading && result?.adapters === null
  const adapters = result?.adapters ?? []
  const primaryAdapters = adapters.filter(
    (adapter) => adapter.isPhysical && adapter.type !== 'other'
  )
  const systemAdapters = adapters.filter(
    (adapter) => !adapter.isPhysical || adapter.type === 'other'
  )
  const healthTargets =
    !backendReady || !monitoring || loadError || loading
      ? []
      : adapters
          .filter((adapter) => monitor.monitoredIds.includes(adapter.id))
          .map((adapter) => {
            // The 1s traffic observation sees short unplug/replug cycles before
            // the 15s discovery refresh. Local diagnostic windows must reset too.
            const state = monitor.staleIds.includes(adapter.id)
              ? undefined
              : monitor.history[adapter.id]?.at(-1)?.state
            return state === 'offline'
              ? { ...adapter, status: 'disconnected' as const }
              : state === 'live'
                ? { ...adapter, status: 'connected' as const }
                : adapter
          })
  const effectiveAdapters = adapters.map(
    (adapter) => healthTargets.find((item) => item.id === adapter.id) ?? adapter
  )
  const routeEligibility = (adapter: NetworkInterface): ReturnType<typeof adapterRoute> =>
    adapterRoute(
      effectiveAdapters.find((item) => item.id === adapter.id) ?? adapter,
      route.status,
      route.busy || !backendReady
    )
  const localHealth = useLocalHealth(
    healthTargets,
    refresh,
    backendReady && monitoring ? monitor.sessionId : null
  )
  const gateways = Object.fromEntries(
    Object.entries(localHealth).map(([id, value]) => [id, value.gateway])
  )
  const packetLoss = Object.fromEntries(
    Object.entries(localHealth).map(([id, value]) => [id, value.packetLoss])
  )
  const events = useNetworkEvents(
    monitor.sessionId,
    monitor.monitoredIds,
    {
      adapters,
      samples: monitor.monitoredIds.flatMap((id) => monitor.history[id]?.at(-1) ?? []),
      gateways,
      internet: internetHealth
    },
    monitor.sessionStartedAt
  )
  const selectionLocked = selection === null || saving || monitor.busy || monitoring || auto.locked
  const monitoringCandidates = [...primaryAdapters, ...systemAdapters]
    .filter((adapter) => selection?.includes(adapter.id))
    .map((adapter) => adapter.id)

  async function select(id: string, checked: boolean): Promise<void> {
    if (!selection || selectionLocked) return
    const next = checked ? [...selection, id] : selection.filter((item) => item !== id)
    setSaving(true)
    setSelectionError(null)
    try {
      await window.backend.saveSelection(next)
      setSelection(next)
    } catch {
      setSelectionError('บันทึกรายการไม่สำเร็จ ลองเลือกอีกครั้ง')
    } finally {
      setSaving(false)
    }
  }

  return {
    monitor,
    monitoring,
    monitoringCandidates,
    adapters,
    primaryAdapters,
    systemAdapters,
    effectiveAdapters,
    loading,
    loadError,
    refreshAdapters: () => setRefresh((value) => value + 1),
    selection,
    selectionLocked,
    selectionError,
    saving,
    select,
    localHealth,
    packetLoss,
    internetHealth,
    captivePortal,
    events,
    auto,
    route,
    routeEligibility
  }
}
