import { useEffect, useRef, useState } from 'react'
import type { InternetHealth } from '../../../shared/backend'

export function useInternetHealth(
  ids: string[],
  sessionId: string | null
): Record<string, InternetHealth> {
  const [routeRevision, setRouteRevision] = useState(0)
  const latestEpoch = useRef(0)
  const key = JSON.stringify([sessionId, ids, routeRevision])
  const [snapshot, setSnapshot] = useState<{ key: string; values: Record<string, InternetHealth> }>(
    { key: '', values: {} }
  )

  useEffect(() => {
    latestEpoch.current = 0
    if (!sessionId) return
    return window.backend.onInternetRouteChanged((update) => {
      if (update.sessionId !== sessionId) return
      latestEpoch.current = Math.max(latestEpoch.current, update.routeEpoch)
      setRouteRevision((revision) => revision + 1)
    })
  }, [sessionId])

  useEffect(() => {
    const [runId, targets]: [string | null, string[]] = JSON.parse(key)
    if (!runId || !targets.length) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    async function poll(): Promise<void> {
      let values: Record<string, InternetHealth> = {}
      try {
        const update = await window.backend.getInternetHealth(runId!, targets)
        if (!active || update.sessionId !== runId || update.routeEpoch < latestEpoch.current) return
        for (const sample of update.samples) {
          if (targets.includes(sample.interfaceId))
            values[sample.interfaceId] = {
              ...sample,
              endpoint: update.endpoint,
              scope: update.scope,
              routeEpoch: update.routeEpoch
            }
        }
      } catch {
        values = Object.fromEntries(
          targets.map((interfaceId) => [
            interfaceId,
            {
              interfaceId,
              status: 'unknown',
              reason: 'request_failed',
              httpsLatencyMs: null,
              checkedAt: Date.now(),
              endpoint: 'https://api.ipify.org/',
              scope: 'default_route',
              routeEpoch: latestEpoch.current
            }
          ])
        )
      }
      if (!active) return
      setSnapshot({ key, values })
      timer = setTimeout(() => void poll(), 10000)
    }
    void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [key])

  return sessionId && snapshot.key === key ? snapshot.values : {}
}
