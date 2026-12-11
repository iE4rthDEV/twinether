import { useEffect, useRef, useState } from 'react'
import type {
  PollingOptions,
  ProbeSample,
  ProbeUpdate,
  ProbeHealth
} from '../lib/interface-polling'

export function useProbeHealth<T extends ProbeSample>(
  ids: string[],
  sessionId: string | null,
  start: (options: PollingOptions<T>) => () => void,
  read: (session: string, id: string) => Promise<ProbeUpdate<T>>
): Record<string, ProbeHealth<T>> {
  const [routeRevision, setRouteRevision] = useState(0)
  const latestEpoch = useRef(0)
  const key = JSON.stringify([sessionId, ids, routeRevision])
  const [snapshot, setSnapshot] = useState<{ key: string; values: Record<string, ProbeHealth<T>> }>(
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
    return start({
      sessionId: runId,
      interfaceIds: targets,
      read: (id) => read(runId, id),
      currentEpoch: () => latestEpoch.current,
      publish: (health) =>
        setSnapshot((current) => ({
          key,
          values: { ...(current.key === key ? current.values : {}), [health.interfaceId]: health }
        }))
    })
  }, [key, start, read])
  return sessionId && snapshot.key === key ? snapshot.values : {}
}
