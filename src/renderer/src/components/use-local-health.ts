import { useEffect, useState } from 'react'
import type { GatewayHealth, DnsHealth, NetworkInterface } from '../../../shared/backend'

interface LocalHealth {
  gateway?: GatewayHealth
  dns?: DnsHealth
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

  useEffect(() => {
    const [runId, targets]: [
      string | null,
      Pick<NetworkInterface, 'id' | 'ipv4' | 'gateway' | 'status' | 'dns'>[]
    ] = JSON.parse(key)
    if (!runId) return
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
        setSnapshot((current) => {
          const values = current.key === key ? current.values : {}
          return {
            key,
            values: { ...values, [adapter.id]: { ...values[adapter.id], [kind]: health } }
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
