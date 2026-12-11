import { useEffect, useRef, useState } from 'react'
import { NetworkEventLog, type EventObservation, type NetworkEvent } from '../lib/network-events'

export function useNetworkEvents(
  sessionId: string | null,
  ids: readonly string[],
  observation: Omit<EventObservation, 'sessionId' | 'observedAt'>
): readonly NetworkEvent[] {
  const log = useRef(new NetworkEventLog())
  const [events, setEvents] = useState<readonly NetworkEvent[]>([])
  const idsKey = JSON.stringify(ids)

  useEffect(() => {
    if (sessionId) {
      log.current.start(sessionId, JSON.parse(idsKey), Date.now())
      setEvents(log.current.snapshot())
    } else {
      // Stop freezes the last session for inspection. A successful Start resets it.
      log.current.stop()
    }
  }, [sessionId, idsKey])

  useEffect(() => {
    if (sessionId && log.current.observe({ ...observation, sessionId, observedAt: Date.now() })) {
      setEvents(log.current.snapshot())
    }
  }, [sessionId, observation])

  return events
}
