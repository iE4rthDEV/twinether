import { useEffect, useState, type JSX } from 'react'
import type { PortalDnsStatus } from '../../../shared/portal-dns'
import { Button } from './ui/button'

export function PortalHostsMigration({
  status,
  disabled
}: {
  status?: PortalDnsStatus
  disabled: boolean
}): JSX.Element | null {
  const [info, setInfo] = useState<{ state: string; candidate?: string }>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (!window.backend.getPortalHostsStatus) return
    let mounted = true
    const read = (): void => {
      void window.backend
        .getPortalHostsStatus()
        .then((data) => {
          if (mounted) setInfo(data)
        })
        .catch(() => {
          if (mounted) setInfo({ state: 'unavailable' })
        })
    }
    read()
    const timer = setInterval(read, 15000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  async function run(action: () => Promise<string>): Promise<void> {
    setBusy(true)
    setMessage('')
    try {
      const result = await action()
      setInfo(await window.backend.getPortalHostsStatus())
      setConfirming(false)
      if (result !== 'OK') {
        setMessage(
          result === 'UAC_CANCELLED'
            ? 'ยกเลิกการขอสิทธิ์แล้ว'
            : 'ย้ายรายการไม่สำเร็จ ตรวจสถานะก่อนลองใหม่'
        )
      }
    } catch {
      setMessage('อ่านผลการย้ายไม่ได้ กรุณาตรวจสถานะอีกครั้ง')
    } finally {
      setBusy(false)
    }
  }

  if (!info || (info.state === 'missing' && !message)) return null
  const active =
    status?.profiles?.filter(
      (profile) => profile.hostname === info.candidate && profile.phase === 'active'
    ) ?? []
  const profile = active.length === 1 ? active[0] : undefined
  const locked = busy || disabled
  return (
    <div className="grid gap-2" aria-label="ย้ายรายการ hosts">
      <h4>ย้ายรายการ hosts ชั่วคราว</h4>
      {(info.state === 'candidate' || (info.state === 'rolled-back' && info.candidate)) && (
        <>
          <p>พบรายการทดลองสำหรับ {info.candidate}</p>
          {profile ? (
            confirming ? (
              <>
                <p>
                  จะตรวจ DNS แล้วถอดรายการทดลอง ให้น้องลองล็อกอิน Portal เองและยืนยันภายใน 15 นาที
                </p>
                <Button
                  type="button"
                  disabled={locked}
                  onClick={() => void run(() => window.backend.startPortalHostsMigration(profile))}
                >
                  ยืนยันย้ายรายการ (UAC)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={locked}
                  onClick={() => setConfirming(false)}
                >
                  ยกเลิก
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                disabled={locked}
                onClick={() => setConfirming(true)}
              >
                เตรียมย้ายรายการ
              </Button>
            )
          ) : (
            <p>เปิด Portal DNS สำหรับชื่อนี้ให้กฎทำงานก่อน</p>
          )}
        </>
      )}
      {info.state === 'awaiting-login' && (
        <>
          <p>
            ถอดรายการทดลองแล้ว ลองล็อกอิน Portal เองและเลือกผลให้ตรงกับที่พบ ถ้าไม่ยืนยันใน 15 นาที
            ระบบจะพยายามคืนค่า
          </p>
          <Button
            type="button"
            disabled={locked}
            onClick={() => void run(() => window.backend.confirmPortalHostsMigration())}
          >
            ล็อกอินผ่านและยืนยัน (UAC)
          </Button>
        </>
      )}
      {(info.state === 'awaiting-login' ||
        info.state === 'preparing' ||
        info.state === 'rollback-failed') && (
        <Button
          type="button"
          variant="secondary"
          disabled={locked}
          onClick={() => void run(() => window.backend.rollbackPortalHostsMigration())}
        >
          คืนรายการ hosts (UAC)
        </Button>
      )}
      {info.state === 'conflict' && (
        <p>รายการทดลองซ้ำหรือรูปแบบเปลี่ยน จึงยืนยันรายการที่จะย้ายไม่ได้</p>
      )}
      {info.state === 'rollback-failed' && (
        <p role="alert">คืนรายการไม่ได้ ตรวจไฟล์ hosts ก่อนใช้ Portal ต่อ</p>
      )}
      {info.state === 'rolled-back' && <p role="status">คืนรายการ hosts ทดลองแล้ว</p>}
      {info.state === 'completed' && <p role="status">ย้ายรายการ hosts และยืนยันการล็อกอินแล้ว</p>}
      {message && <p role="status">{message}</p>}
    </div>
  )
}
