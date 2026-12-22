import { useId, useRef, useState, type JSX } from 'react'
import type { PortalHostsState } from '../hooks/use-portal-hosts'
import { ConfirmDialog } from './confirm-dialog'
import { UacNote } from './uac-note'
import { Button } from './ui/button'
import { Panel, PanelTitle } from './ui/panel'

const STATE_TEXT: Record<string, string> = {
  preparing: 'กำลังเตรียมรายการ หากขั้นตอนค้างสามารถขอคืนรายการเดิมได้',
  'awaiting-login':
    'ถอดรายการทดลองแล้ว ลองล็อกอิน Portal เองและเลือกผลให้ตรงกับที่พบ ถ้าไม่ยืนยันใน 15 นาที ระบบจะพยายามคืนรายการเมื่อ Helper ทำงานครั้งถัดไป',
  'rolled-back': 'คืนรายการ hosts ทดลองแล้ว',
  completed: 'ย้ายรายการ hosts และยืนยันการล็อกอินแล้ว',
  conflict: 'รายการทดลองซ้ำหรือรูปแบบเปลี่ยน จึงยืนยันรายการที่จะย้ายไม่ได้',
  unavailable: 'อ่านสถานะการย้ายไม่ได้ ตรวจสถานะอีกครั้งก่อนดำเนินการ',
  'rollback-failed':
    'คืนรายการไม่ได้ ตรวจไฟล์ hosts ก่อนใช้ Portal ต่อ ระบบจะไม่ทับการแก้ไขที่ตรวจสอบเจ้าของไม่ได้'
}
const CAN_ROLL_BACK = ['preparing', 'awaiting-login', 'rollback-failed']

/** Appears only while there is a temporary hosts entry, or a result to report about one. */
export function PortalHostsPanel({
  hosts,
  canStart,
  disabled
}: {
  hosts: PortalHostsState
  canStart: boolean
  disabled: boolean
}): JSX.Element | null {
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const startRef = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const { info, profile, busy, message } = hosts
  if (!info || (info.state === 'missing' && !message && !busy)) return null

  const locked = busy || disabled
  const candidate =
    info.state === 'candidate' || info.state === 'rolled-back' ? info.candidate : undefined
  const startBlock = !canStart
    ? 'ยังยืนยันสถานะเครือข่ายหรือกฎ Portal DNS ไม่ได้'
    : !profile
      ? 'เปิด Portal DNS สำหรับชื่อนี้ให้กฎทำงานก่อน'
      : null
  const run = (command: () => Promise<void>): void => {
    // The buttons are disabled or replaced while the command runs.
    headingRef.current?.focus()
    void command()
  }

  return (
    <Panel
      aria-labelledby={headingId}
      className={info.state === 'rollback-failed' ? 'border-danger' : undefined}
    >
      <PanelTitle id={headingId} ref={headingRef}>
        ย้ายรายการ hosts ชั่วคราว
      </PanelTitle>
      {busy && <p role="status">กำลังทำคำสั่ง hosts รอให้เสร็จก่อนออกจากหน้านี้</p>}
      {STATE_TEXT[info.state] && (
        <p
          role={info.state === 'rollback-failed' ? 'alert' : 'status'}
          className={info.state === 'rollback-failed' ? 'text-danger' : undefined}
        >
          {STATE_TEXT[info.state]}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {candidate && (
        <>
          <p>
            พบรายการทดลองสำหรับ <strong className="[overflow-wrap:anywhere]">{candidate}</strong>
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              ref={startRef}
              disabled={locked || startBlock !== null}
              onClick={() => setConfirming(true)}
            >
              ย้ายรายการนี้
            </Button>
            {startBlock && <span className="text-ink-2">{startBlock}</span>}
          </div>
        </>
      )}
      {CAN_ROLL_BACK.includes(info.state) && (
        <div className="flex flex-wrap items-center gap-3">
          {info.state === 'awaiting-login' && (
            <Button variant="primary" disabled={locked} onClick={() => run(hosts.confirmLogin)}>
              ล็อกอินผ่านแล้ว ยืนยันการย้าย
            </Button>
          )}
          <Button disabled={locked} onClick={() => run(hosts.rollback)}>
            คืนรายการ hosts
          </Button>
          <UacNote />
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title="ย้ายรายการ hosts ชั่วคราว"
        description={`ใช้กฎ Portal DNS แทนรายการ hosts ของ ${candidate ?? 'ชื่อนี้'}`}
        effects={[
          'ระบบตรวจ profile, เจ้าของรายการ และ DNS ก่อนและหลังถอดรายการ ถ้าไม่ผ่านจะหยุดและพยายามคืนค่า',
          'หลังถอดแล้ว ให้ลองล็อกอิน Portal เองและยืนยันภายใน 15 นาที',
          'Windows จะขอสิทธิ์ Administrator (UAC) หนึ่งครั้ง',
          'ออกจากหน้านี้ไม่ได้จนกว่าคำสั่งจะเสร็จ'
        ]}
        blocked={
          !candidate
            ? 'สถานะเปลี่ยนไปแล้ว จึงย้ายรายการนี้ไม่ได้'
            : (startBlock ?? (disabled ? 'รอคำสั่งอื่นให้เสร็จก่อน' : null))
        }
        confirmLabel="ยืนยันและขอสิทธิ์"
        onConfirm={() => void hosts.start()}
        onClose={() => setConfirming(false)}
        openerRef={startRef}
        doneRef={headingRef}
      />
    </Panel>
  )
}
