import { useCallback, useEffect, useRef, useState } from 'react'
import type { RouteResult, RouteStatus } from '../../../shared/backend'
import { routeMessage, type RouteMessage } from '../lib/route-control'

const REFRESH_MS = 15_000

export interface RouteControlState {
  status: RouteStatus | null
  busy: boolean
  message: RouteMessage | null
  setPrimary: (id: string) => Promise<void>
  restore: () => Promise<void>
  dismiss: () => void
}

/** Reads the live route state on mount and every 15s; actions always re-read it afterwards. */
export function useRouteControl(): RouteControlState {
  const [status, setStatus] = useState<RouteStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<RouteMessage | null>(null)
  const busyRef = useRef(false)
  const revision = useRef(0)

  const refresh = useCallback(async () => {
    if (busyRef.current) return
    const requestedAt = ++revision.current
    try {
      const next = await window.backend.getRouteStatus()
      if (!busyRef.current && revision.current === requestedAt) setStatus(next)
    } catch {
      if (!busyRef.current && revision.current === requestedAt) setStatus(null)
    }
  }, [])

  useEffect(() => {
    // Deferred so the first read is a callback, not a synchronous setState inside the effect.
    const first = setTimeout(() => void refresh(), 0)
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    const unsubscribe = window.backend.onAutoFailoverChanged?.(() => void refresh())
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      unsubscribe?.()
    }
  }, [refresh])

  const act = useCallback(async (run: () => Promise<RouteResult>) => {
    if (busyRef.current) return
    busyRef.current = true
    revision.current++
    setBusy(true)
    setMessage(null)
    try {
      const result = await run()
      setStatus(result.status)
      setMessage(routeMessage(result))
    } catch {
      setStatus(null)
      setMessage(routeMessage({ code: 'READBACK_FAILED' }))
    } finally {
      // Ignore any poll started before or during this privileged operation.
      revision.current++
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  return {
    status,
    busy,
    message,
    setPrimary: (id) => act(() => window.backend.setPrimaryRoute(id)),
    restore: () => act(() => window.backend.restoreRoute()),
    dismiss: () => setMessage(null)
  }
}
