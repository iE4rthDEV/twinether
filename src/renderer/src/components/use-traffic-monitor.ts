import { useEffect, useRef, useState } from 'react'
import { TrafficHistoryBuffer, type TrafficHistory } from '../lib/traffic-history'

interface Session {
  id: string
  interfaceIds: string[]
  buffer: TrafficHistoryBuffer
}

interface MonitorState {
  sessionId: string | null
  sessionStartedAt: number | null
  monitoredIds: string[]
  history: TrafficHistory
  busy: boolean
  error: string | null
  start(ids: string[]): Promise<void>
  stop(): Promise<void>
}

export function useTrafficMonitor(): MonitorState {
  const session = useRef<Session | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null)
  const [monitoredIds, setMonitoredIds] = useState<string[]>([])
  const [history, setHistory] = useState<TrafficHistory>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      window.backend.onMonitoringUpdate((update) => {
        const current = session.current
        if (current?.id !== update.sessionId) return
        const next = current.buffer.record(update)
        if (next) setHistory(next)
      }),
    []
  )

  async function start(ids: string[]): Promise<void> {
    if (!ids.length || session.current) return
    const next: Session = {
      id: crypto.randomUUID(),
      interfaceIds: ids,
      buffer: new TrafficHistoryBuffer()
    }
    session.current = next
    setBusy(true)
    setError(null)
    setHistory({})
    try {
      await window.backend.startMonitoring(next.id, next.interfaceIds)
      setSessionStartedAt(Date.now())
      setSessionId(next.id)
      setMonitoredIds(next.interfaceIds)
    } catch {
      session.current = null
      setError('เริ่มติดตามไม่สำเร็จ ลองอีกครั้ง')
    } finally {
      setBusy(false)
    }
  }

  async function stop(): Promise<void> {
    if (!session.current || busy) return
    setBusy(true)
    setError(null)
    try {
      await window.backend.stopMonitoring()
      session.current = null
      setSessionId(null)
      setSessionStartedAt(null)
      setMonitoredIds([])
    } catch {
      setError('หยุดติดตามไม่สำเร็จ ลองอีกครั้ง')
    } finally {
      setBusy(false)
    }
  }

  return { sessionId, sessionStartedAt, monitoredIds, history, busy, error, start, stop }
}
