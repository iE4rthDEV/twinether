import { useEffect, useRef, useState } from 'react'
import { NetworkEventLog, type EventObservation, type NetworkEvent } from '../lib/network-events'

export function useNetworkEvents(
  sessionId: string | null,
  ids: readonly string[],
  observation: Omit<EventObservation, 'sessionId' | 'observedAt'>,
  sessionStartedAt: number | null
): readonly NetworkEvent[] {
  const log = useRef(new NetworkEventLog())
  const [events, setEvents] = useState<readonly NetworkEvent[]>([])
  const idsKey = JSON.stringify(ids)

  useEffect(() => {
    if (sessionId && sessionStartedAt !== null) {
      log.current.start(sessionId, JSON.parse(idsKey), sessionStartedAt)
      setEvents(log.current.snapshot())
    } else {
      // Stop freezes the last session for inspection. A successful Start resets it.
      log.current.stop()
    }
  }, [sessionId, sessionStartedAt, idsKey])

  useEffect(() => {
    if (sessionId && log.current.observe({ ...observation, sessionId, observedAt: Date.now() })) {
      setEvents(log.current.snapshot())
    }
  }, [sessionId, observation])

  return events
}
