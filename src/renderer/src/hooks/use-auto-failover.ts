import { useEffect, useState } from 'react'
import type { AutoFailoverStatus, RouteStatus } from '../../../shared/backend'
const OFF: AutoFailoverStatus = {
  phase: 'off',
  reason: '',
  preferredId: null,
  backupId: null,
  targetId: null,
  winnerId: null,
  cooldownRemainingMs: 0,
  events: []
}
export function useAutoFailover(): {
  status: AutoFailoverStatus
  locked: boolean
  available: boolean
  busy: boolean
  error: string | null
  start: (preferredId: string, backupId: string) => Promise<void>
  stop: () => Promise<void>
  recover: () => Promise<void>
} {
  const [status, setStatus] = useState(OFF)
  const [busy, setBusy] = useState(false)
  const [available, setAvailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    // Older mock backends have no Auto API; the production preload always supplies it.
    if (!window.backend.getAutoFailoverStatus) return
    let active = true
    let revision = 0
    const refresh = (): void => {
      const requestedAt = revision
      void window.backend
        .getAutoFailoverStatus()
        .then((s) => {
          if (active && revision === requestedAt) {
            setStatus(s)
            setAvailable(true)
          }
        })
        .catch(() => {
          if (active && revision === requestedAt) setAvailable(false)
        })
    }
    const first = setTimeout(refresh, 0),
      timer = setInterval(refresh, 5000)
    const unsubscribe = window.backend.onAutoFailoverChanged((s) => {
      revision++
      if (active) {
        setStatus(s)
        setAvailable(true)
      }
    })
    return () => {
      active = false
      clearTimeout(first)
      clearInterval(timer)
      unsubscribe()
    }
  }, [])
  async function act(run: () => Promise<AutoFailoverStatus>): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      setStatus(await run())
      setAvailable(true)
    } catch (e) {
      const text = String(e)
      setError(
        text.includes('PROTECTED_INSTALL') || text.includes('USER_WRITABLE')
          ? 'ต้องติดตั้งรุ่นใหม่แบบระดับเครื่องใน Program Files ก่อนเปิด Auto Failover'
          : text.includes('1223') || text.includes('UAC_CANCELLED')
            ? 'ยกเลิกการขอสิทธิ์ Administrator แล้ว'
            : text.includes('UAC_TIMEOUT')
              ? 'หมดเวลารอสิทธิ์ Administrator ตรวจสถานะก่อนลองใหม่'
              : text.includes('START_MONITORING_PAIR')
                ? 'เริ่มติดตามการ์ดทั้งสองใบก่อนเปิด Auto'
                : text.includes('READBACK_FAILED')
                  ? 'ยังตรวจยืนยันการคืนค่าจาก Windows ไม่ได้ ตรวจสถานะก่อนลองอีกครั้ง'
                  : 'เปิดหรือหยุด Auto ไม่สำเร็จ ตรวจสถานะแล้วลองใหม่'
      )
    } finally {
      setBusy(false)
    }
  }
  return {
    status,
    locked: !available || status.phase !== 'off',
    available,
    busy,
    error,
    start: (preferredId, backupId) =>
      act(() => window.backend.startAutoFailover({ preferredId, backupId })),
    stop: () => act(() => window.backend.stopAutoFailover()),
    recover: () =>
      act(async () => {
        const result = await window.backend.recoverAutoFailover()
        if (!result.ok) throw Error(result.code)
        return window.backend.getAutoFailoverStatus()
      })
  }
}
export function autoRecovery(route: RouteStatus | null): boolean {
  return route?.autoPending?.present === true
}
