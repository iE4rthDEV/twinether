import { useEffect, useRef, type JSX } from 'react'
import { CircleHelp, LoaderCircle, Route, RotateCcw, ShieldAlert } from 'lucide-react'
import type { NetworkInterface } from '../../../shared/backend'
import { pendingNotice, UNAVAILABLE_TEXT } from '../lib/route-control'
import type { RouteControlState } from './use-route-control'
import { Button } from './ui/button'
import { Card } from './ui/card'

const PENDING_TEXT = {
  active:
    'มีการเปลี่ยนเส้นหลักค้างอยู่ (เช่น แอปปิดผิดปกติก่อนคืนค่า) ค่า Metric ของการ์ดอื่นยังถูกปรับอยู่ กดคืนค่าเดิมเพื่อกลับสู่ค่าที่เก็บไว้',
  stale:
    'พบไฟล์สถานะค้างจากการเปลี่ยนเส้นครั้งก่อน แต่ค่าตอนนี้ตรงกับค่าเดิมแล้ว กดคืนค่าเดิมเพื่อล้างสถานะ',
  invalid:
    'พบไฟล์สถานะที่อ่านไม่ได้หรือเสียหาย ระบบจะไม่เดาค่าให้ จึงเปลี่ยนเส้นหลักต่อไม่ได้จนกว่าจะแก้ไฟล์ (ProgramData\\TwinEther\\state.json) โดยผู้ดูแลเครื่อง'
} as const

function RouteFeedback({ route }: { route: RouteControlState }): JSX.Element | null {
  if (!route.message) return null
  return (
    <p
      className={route.message.tone === 'error' ? 'error-banner' : 'info-banner'}
      role={route.message.tone === 'error' ? 'alert' : 'status'}
    >
      {route.message.text}
      <button type="button" className="text-link route-dismiss" onClick={route.dismiss}>
        ปิด
      </button>
    </p>
  )
}

/** Notices, unfinished-change recovery and the confirmation step for switching the route. */
export function RoutePanel({
  route,
  adapters,
  confirmingId,
  onCancel
}: {
  route: RouteControlState
  adapters: NetworkInterface[]
  confirmingId: string | null
  onCancel: () => void
}): JSX.Element | null {
  const { status } = route
  const notice = pendingNotice(status)
  const confirming = adapters.find((adapter) => adapter.id === confirmingId)
  const current = adapters.find((adapter) => adapter.id === status?.winnerId)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (confirming) headingRef.current?.focus()
  }, [confirming])

  if (!status) return <RouteFeedback route={route} />
  return (
    <div className="route-panel">
      {!status.available && status.reason && (
        <p className="info-banner" role="status">
          <CircleHelp aria-hidden />
          {UNAVAILABLE_TEXT[status.reason]}
        </p>
      )}
      {notice !== 'none' && (
        <div className="route-pending" role="alert">
          <ShieldAlert aria-hidden />
          <p>{PENDING_TEXT[notice]}</p>
          {notice !== 'invalid' && (
            <Button
              variant="secondary"
              disabled={route.busy}
              onClick={() => void route.restore()}
              aria-label="คืนค่า Metric เดิม (ต้องใช้สิทธิ์ Administrator)"
            >
              {route.busy ? (
                <LoaderCircle className="spin" aria-hidden />
              ) : (
                <RotateCcw aria-hidden />
              )}
              คืนค่าเดิม
            </Button>
          )}
        </div>
      )}
      {confirming && (
        <Card className="route-confirm" role="alertdialog" aria-labelledby="route-confirm-title">
          <h3 id="route-confirm-title" ref={headingRef} tabIndex={-1}>
            <Route aria-hidden /> ตั้ง “{confirming.name}” เป็นเส้นหลัก?
          </h3>
          <ul>
            <li>เส้นหลักตอนนี้: {current?.name ?? 'ไม่ทราบ'}</li>
            <li>
              Metric ของการ์ดอื่นที่เชื่อมต่ออยู่จะถูกปรับขึ้นให้ห่างอย่างน้อย 50
              โดยไม่แตะการ์ดที่เลือก ค่าเดิมถูกเก็บไว้ให้คืนได้
            </li>
            <li>Windows จะขอสิทธิ์ Administrator (UAC) หนึ่งครั้ง</li>
            <li>
              Connection ที่เปิดอยู่แล้ว (ดาวน์โหลดยาว เกม) จะยังใช้เส้นเดิมจนปิด เฉพาะ Connection
              ใหม่เท่านั้นที่ใช้เส้นที่เลือก
            </li>
            <li>ถ้าตรวจแล้วผลไม่ตรง ระบบคืนค่าเดิมให้อัตโนมัติ</li>
          </ul>
          <div className="route-confirm-actions">
            <Button
              disabled={route.busy}
              onClick={() => {
                onCancel()
                void route.setPrimary(confirming.id)
              }}
            >
              {route.busy ? <LoaderCircle className="spin" aria-hidden /> : null}
              ยืนยันและขอสิทธิ์
            </Button>
            <Button variant="secondary" disabled={route.busy} onClick={onCancel}>
              ยกเลิก
            </Button>
          </div>
        </Card>
      )}
      <RouteFeedback route={route} />
    </div>
  )
}
