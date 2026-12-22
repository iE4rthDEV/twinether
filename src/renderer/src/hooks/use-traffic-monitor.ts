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
  staleIds: string[]
  now: number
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
  const [receivedAt, setReceivedAt] = useState<Record<string, number>>({})
  const [clock, setClock] = useState(0)
  const [monotonicNow, setMonotonicNow] = useState(0)
  const [monotonicStart, setMonotonicStart] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      window.backend.onMonitoringUpdate((update) => {
        const current = session.current
        if (current?.id !== update.sessionId) return
        const next = current.buffer.record(update)
        if (next) {
          const now = Date.now()
          const elapsed = performance.now()
          setHistory(next)
          setReceivedAt((previous) => {
            const updated = { ...previous }
            for (const sample of update.samples) {
              if (current.interfaceIds.includes(sample.interfaceId))
                updated[sample.interfaceId] = elapsed
            }
            return updated
          })
          setClock(now)
          setMonotonicNow(elapsed)
        }
      }),
    []
  )

  useEffect(() => {
    if (!sessionId) return
    const timer = setInterval(() => {
      setClock(Date.now())
      setMonotonicNow(performance.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [sessionId])

  const staleIds = monitoredIds.filter(
    (id) => monotonicNow - (receivedAt[id] ?? monotonicStart) > 5000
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
    setReceivedAt({})
    const startedMonotonic = performance.now()
    setMonotonicStart(startedMonotonic)
    setMonotonicNow(startedMonotonic)
    try {
      await window.backend.startMonitoring(next.id, next.interfaceIds)
      const started = Date.now()
      setClock(started)
      setSessionStartedAt(started)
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
    } catch (error) {
      setError(
        String(error).includes('RECOVERY_REQUIRED')
          ? 'ยังหยุดติดตามไม่ได้ เพราะ Auto คืนค่าไม่ครบ กรุณาไปกู้ค่าเดิมในหน้าสลับเส้นทาง'
          : 'หยุดติดตามไม่สำเร็จ ลองอีกครั้ง'
      )
    } finally {
      setBusy(false)
    }
  }

  return {
    sessionId,
    sessionStartedAt,
    monitoredIds,
    history,
    staleIds,
    now: clock,
    busy,
    error,
    start,
    stop
  }
}
