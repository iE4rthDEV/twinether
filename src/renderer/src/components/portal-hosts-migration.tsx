import { Alert } from './ui/alert'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible'
import { useEffect, useRef, useState, type JSX } from 'react'
import type { PortalDnsStatus } from '../../../shared/portal-dns'
import { Button } from './ui/button'

export function PortalHostsMigration({
  status,
  disabled,
  canStart,
  onStatusChange,
  onBusyChange
}: {
  status?: PortalDnsStatus
  disabled: boolean
  canStart: boolean
  onStatusChange?: (info: { state: string; candidate?: string } | undefined) => void
  onBusyChange: (busy: boolean) => void
}): JSX.Element | null {
  const [info, setInfo] = useState<{ state: string; candidate?: string }>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirming, setConfirming] = useState(false)
  const revision = useRef(0)
  const changingStatus = useRef(false)

  useEffect(() => {
    if (info) onStatusChange?.(info)
  }, [info, onStatusChange])

  useEffect(() => {
    if (!window.backend.getPortalHostsStatus) return
    let mounted = true
    const read = (): void => {
      if (changingStatus.current) return
      const requestedAt = ++revision.current
      void window.backend
        .getPortalHostsStatus()
        .then((data) => {
          if (mounted && revision.current === requestedAt) setInfo(data)
        })
        .catch(() => {
          if (mounted && revision.current === requestedAt) setInfo({ state: 'unavailable' })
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
    if (changingStatus.current || disabled) return
    revision.current++
    changingStatus.current = true
    setBusy(true)
    onBusyChange(true)
    setMessage('')
    try {
      const result = await action()
      setInfo(await window.backend.getPortalHostsStatus())
      setConfirming(false)
      if (result !== 'OK') {
        setMessage(
          result === 'UAC_CANCELLED'
            ? 'ยกเลิกการขอสิทธิ์แล้ว'
            : result === 'UAC_TIMEOUT'
              ? 'หมดเวลารอ UAC ตรวจสถานะล่าสุดก่อนทำต่อ'
              : result === 'PROTECTED_INSTALL_REQUIRED'
                ? 'ต้องเปิด TwinEther จากตัวติดตั้งใน Program Files'
                : result === 'PORTAL_BUSY'
                  ? 'กำลังเปลี่ยนการตั้งค่า Portal DNS รอให้เสร็จก่อน'
                  : 'ย้ายรายการไม่สำเร็จ ตรวจสถานะก่อนลองใหม่'
        )
      }
    } catch {
      setInfo({ state: 'unavailable' })
      setConfirming(false)
      setMessage('อ่านผลการย้ายไม่ได้ กรุณาตรวจสถานะอีกครั้ง')
    } finally {
      // Discard polls started before or during the command; only a fresh read may update it.
      revision.current++
      changingStatus.current = false
      setBusy(false)
      onBusyChange(false)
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
          {!canStart ? (
            <p>ยังยืนยันสถานะเครือข่ายหรือกฎ Portal DNS ไม่ได้</p>
          ) : profile ? (
            confirming ? (
              <>
                <p>
                  จะตรวจ DNS แล้วถอดรายการทดลอง ให้ลองล็อกอิน Portal เองและยืนยันภายใน 15 นาที
                  ขั้นตอนนี้ขอสิทธิ์ Administrator ผ่าน UAC
                </p>
                <Collapsible>
                  <CollapsibleTrigger>รายละเอียดเทคนิค</CollapsibleTrigger>
                  <CollapsibleContent>
                    <p>
                      ระบบตรวจ profile และเจ้าของรายการ รวมทั้งตรวจ DNS ก่อนและหลังถอดรายการ
                      หากตรวจไม่ผ่านจะหยุดและพยายามคืนค่า
                    </p>
                  </CollapsibleContent>
                </Collapsible>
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
            ระบบจะพยายามคืนรายการเมื่อ Helper ทำงานครั้งถัดไป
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
      {info.state === 'preparing' && (
        <p>กำลังเตรียมรายการ หากขั้นตอนค้างสามารถขอคืนรายการเดิมได้</p>
      )}
      {info.state === 'unavailable' && (
        <p role="status">อ่านสถานะการย้ายไม่ได้ ตรวจสถานะอีกครั้งก่อนดำเนินการ</p>
      )}
      {info.state === 'conflict' && (
        <p>รายการทดลองซ้ำหรือรูปแบบเปลี่ยน จึงยืนยันรายการที่จะย้ายไม่ได้</p>
      )}
      {info.state === 'rollback-failed' && (
        <Alert>
          <p>คืนรายการไม่ได้ ตรวจไฟล์ hosts ก่อนใช้ Portal ต่อ</p>
          <p>ระบบจะไม่ทับการแก้ไขที่ตรวจสอบเจ้าของไม่ได้ ลองคืนรายการอีกครั้งหลังตรวจสอบ</p>
        </Alert>
      )}
      {info.state === 'rolled-back' && <p role="status">คืนรายการ hosts ทดลองแล้ว</p>}
      {info.state === 'completed' && <p role="status">ย้ายรายการ hosts และยืนยันการล็อกอินแล้ว</p>}
      {message && <p role="status">{message}</p>}
    </div>
  )
}
