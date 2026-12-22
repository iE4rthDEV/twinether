import { useId, type JSX, type ReactNode } from 'react'
import { useWorkspace } from '../hooks/workspace-context'
import { pendingNotice } from '../lib/route-control'
import { routeRecovery } from '../lib/route-recovery'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { Panel, PanelTitle } from './ui/panel'

const MANUAL_TEXT = {
  active:
    'TwinEther ปรับ Metric ของการ์ดอื่นไว้ตอนสลับเส้น กดคืนค่าเดิมเพื่อกลับไปใช้ค่าที่เก็บไว้',
  stale: 'พบข้อมูลจากการสลับครั้งก่อน แต่ค่าตอนนี้ตรงกับค่าเดิมแล้ว กดคืนค่าเดิมเพื่อล้างข้อมูลนี้',
  invalid:
    'ข้อมูลค่าเดิมอ่านไม่ได้หรือเสียหาย ระบบจะไม่เดาค่าให้ จึงสลับเส้นต่อไม่ได้จนกว่าผู้ดูแลเครื่องจะแก้ไฟล์ ProgramData\\TwinEther\\state.json'
}

/** The only place that can restore saved route values. It works without the Agent. */
export function RouteRestorePanel(): JSX.Element | null {
  const headingId = useId()
  const { route, auto } = useWorkspace()
  const manual = pendingNotice(route.status)
  const recovery = routeRecovery(route.status, auto)
  if (manual === 'none' && recovery === 'none') return null

  const autoPending = route.status?.available ? route.status.autoPending : undefined
  const needsAutoRecovery =
    (auto.available && auto.status.phase === 'recovery') ||
    (autoPending?.present === true && recovery !== 'none')
  const urgent = manual === 'invalid' || needsAutoRecovery

  let autoContent: ReactNode = null
  if (needsAutoRecovery)
    autoContent = (
      <>
        <p>พบค่าเดิมค้างจากสลับอัตโนมัติ ต้องกู้ก่อนเริ่มใหม่ ระบบจะไม่ทับค่าที่ผู้ใช้เปลี่ยนเอง</p>
        {!auto.available ? (
          <p>ยังอ่านสถานะสลับอัตโนมัติไม่ได้ รอตรวจอีกครั้งก่อนกู้ค่า</p>
        ) : !autoPending ? (
          <p>ยังตรวจข้อมูลค่าเดิมไม่ได้ รอตรวจอีกครั้งก่อนกู้ค่า</p>
        ) : autoPending.present && autoPending.valid !== true ? (
          <p>ข้อมูลค่าเดิมไม่สมบูรณ์ ระบบจะไม่เดาค่าที่ต้องคืน</p>
        ) : (
          <RestoreAction
            label="กู้ค่าเดิมของสลับอัตโนมัติ"
            busy={auto.busy}
            disabled={auto.busy}
            onClick={() => void auto.recover()}
          />
        )}
      </>
    )

  return (
    <Panel
      aria-labelledby={headingId}
      role={urgent ? 'alert' : undefined}
      className={cn(urgent && 'border-danger')}
    >
      <PanelTitle id={headingId}>{urgent ? 'ต้องกู้ค่าเดิม' : 'คืนค่าเดิมได้'}</PanelTitle>
      {manual !== 'none' && <p>{MANUAL_TEXT[manual]}</p>}
      {(manual === 'active' || manual === 'stale') && (
        <RestoreAction
          label="คืนค่าเดิม"
          busy={route.busy && !auto.busy && !auto.locked}
          disabled={route.busy}
          onClick={() => void route.restore()}
        />
      )}
      {autoContent}
    </Panel>
  )
}

function RestoreAction({
  label,
  busy,
  disabled,
  onClick
}: {
  label: string
  busy: boolean
  disabled: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button disabled={disabled} onClick={onClick}>
        {busy ? 'กำลังคืนค่า…' : label}
      </Button>
      <span className="text-ink-2">Windows จะขอสิทธิ์ Administrator (UAC) หนึ่งครั้ง</span>
    </div>
  )
}
