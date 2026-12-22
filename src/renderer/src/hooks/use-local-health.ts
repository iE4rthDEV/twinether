import { useEffect, useRef, useState } from 'react'
import type { GatewayHealth, DnsHealth, NetworkInterface } from '../../../shared/backend'
import { PacketLossWindow, type PacketLoss } from '../lib/packet-loss'

interface LocalHealth {
  gateway?: GatewayHealth
  dns?: DnsHealth
  packetLoss?: PacketLoss
}
interface Snapshot {
  key: string
  values: Record<string, LocalHealth>
}

// Workspace-level subscriptions survive section changes. Each metric has its
// own cadence, and a slow request never overlaps the next round of that metric.
export function useLocalHealth(
  adapters: NetworkInterface[],
  refresh: number,
  sessionId: string | null
): Record<string, LocalHealth> {
  const key = JSON.stringify([
    sessionId,
    adapters.map(({ id, ipv4, gateway, status, dns }) => ({ id, ipv4, gateway, status, dns }))
  ])
  const [snapshot, setSnapshot] = useState<Snapshot>({ key: '', values: {} })
  const lossWindows = useRef<{ sessionId: string | null; windows: Map<string, PacketLossWindow> }>({
    sessionId: null,
    windows: new Map()
  })

  useEffect(() => {
    const [runId, targets]: [
      string | null,
      Pick<NetworkInterface, 'id' | 'ipv4' | 'gateway' | 'status' | 'dns'>[]
    ] = JSON.parse(key)
    if (!runId) return
    if (lossWindows.current.sessionId !== runId)
      lossWindows.current = { sessionId: runId, windows: new Map() }
    for (const adapter of targets) {
      if (adapter.status !== 'connected') lossWindows.current.windows.delete(adapter.id)
    }
    let active = true
    const timers: Partial<Record<keyof LocalHealth, ReturnType<typeof setTimeout>>> = {}

    async function poll(kind: keyof LocalHealth, interval: number): Promise<void> {
      // Walk adapters sequentially to keep the bounded Rust worker queue small.
      for (const adapter of targets) {
        if (!active) return
        let health: GatewayHealth | DnsHealth
        try {
          health =
            kind === 'gateway'
              ? await window.backend.getGatewayHealth(adapter.id)
              : await window.backend.getDnsHealth(adapter.id)
        } catch {
          const base = {
            interfaceId: adapter.id,
            sourceIp: adapter.ipv4,
            status: 'error' as const,
            latencyMs: null,
            checkedAt: Date.now()
          }
          health =
            kind === 'gateway'
              ? { ...base, gateway: adapter.gateway, errorCode: null }
              : {
                  ...base,
                  server: adapter.dns.find((ip) => !ip.includes(':')) ?? null,
                  probeName: 'example.com',
                  responseCode: null
                }
        }
        if (!active) return
        let packetLoss: PacketLoss | undefined
        if (kind === 'gateway') {
          let window = lossWindows.current.windows.get(adapter.id)
          if (!window) {
            window = new PacketLossWindow()
            lossWindows.current.windows.set(adapter.id, window)
          }
          const gateway = health as GatewayHealth
          packetLoss = window.record(
            adapter.status === 'connected' ? gateway : { ...gateway, status: 'disconnected' },
            Date.now()
          )
        }
        setSnapshot((current) => {
          const values = current.key === key ? current.values : {}
          return {
            key,
            values: {
              ...values,
              [adapter.id]: {
                ...values[adapter.id],
                [kind]: health,
                ...(packetLoss ? { packetLoss } : {})
              }
            }
          }
        })
      }
      if (active && targets.length)
        timers[kind] = setTimeout(() => void poll(kind, interval), interval)
    }
    void poll('gateway', 5000)
    void poll('dns', 10000)
    return () => {
      active = false
      Object.values(timers).forEach(clearTimeout)
    }
  }, [key, refresh])

  return sessionId && snapshot.key === key ? snapshot.values : {}
}
