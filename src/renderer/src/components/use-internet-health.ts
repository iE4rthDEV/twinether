import { useEffect, useRef, useState } from 'react'
import type { InternetHealth } from '../../../shared/backend'
import { startInternetPolling } from '../lib/internet-polling'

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
    return startInternetPolling({
      sessionId: runId,
      interfaceIds: targets,
      read: (id) => window.backend.getInternetHealth(runId, id),
      currentEpoch: () => latestEpoch.current,
      publish: (health) =>
        setSnapshot((current) => ({
          key,
          values: { ...(current.key === key ? current.values : {}), [health.interfaceId]: health }
        }))
    })
  }, [key])

  return sessionId && snapshot.key === key ? snapshot.values : {}
}
