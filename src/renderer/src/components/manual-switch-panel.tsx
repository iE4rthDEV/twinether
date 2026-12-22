import { useId, useRef, useState, type JSX } from 'react'
import { Cable, Wifi } from 'lucide-react'
import { useWorkspace } from '../hooks/workspace-context'
import { manualLockReason } from '../lib/routing-rules'
import { ConfirmDialog } from './confirm-dialog'
import { Button } from './ui/button'
import { Panel, PanelTitle } from './ui/panel'
import { RadioGroup, RadioGroupItem } from './ui/radio-group'

const LINK_TEXT = {
  connected: 'เชื่อมต่อแล้ว',
  disconnected: 'ไม่ได้เชื่อมต่อ',
  disabled: 'ปิดใช้งาน',
  unknown: 'ไม่ทราบสถานะ'
}

export function ManualSwitchPanel({ backendReady }: { backendReady: boolean }): JSX.Element {
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const reviewRef = useRef<HTMLButtonElement>(null)
  const { primaryAdapters, effectiveAdapters, route, auto, routeEligibility } = useWorkspace()
  const [choice, setChoice] = useState('')
  const [confirmingId, setConfirmingId] = useState('')
  // A confirmation must not come back by itself after the Agent returns.
  if (confirmingId && !backendReady) setConfirmingId('')

  const lockReason = manualLockReason(route.status, auto, backendReady)
  const adapters = [...primaryAdapters].sort((a, b) =>
    a.type === b.type ? 0 : a.type === 'wifi' ? -1 : 1
  )
  const canSwitch = (id: string): boolean =>
    !lockReason &&
    adapters.some((adapter) => adapter.id === id && routeEligibility(adapter).canSwitch)
  const name = (id: string | null | undefined): string =>
    adapters.find((adapter) => adapter.id === id)?.name ?? 'ยังไม่ทราบ'
  const winnerId = route.status?.available ? route.status.winnerId : null

  return (
    <Panel aria-labelledby={headingId}>
      <PanelTitle id={headingId} ref={headingRef}>
        สลับด้วยตัวเอง
      </PanelTitle>
      {lockReason && <p role="status">{lockReason}</p>}
      {adapters.length > 0 ? (
        <RadioGroup
          aria-label="เลือกเส้นที่ต้องการใช้"
          className="grid gap-2"
          value={canSwitch(choice) ? choice : ''}
          onValueChange={setChoice}
        >
          {adapters.map((adapter) => {
            const status = effectiveAdapters.find((item) => item.id === adapter.id)?.status
            const state = routeEligibility(adapter)
            const Icon = adapter.type === 'wifi' ? Wifi : Cable
            return (
              <label
                key={adapter.id}
                data-route-choice={adapter.id}
                className="flex items-center gap-3 rounded-control border border-line bg-surface-subtle p-3"
              >
                <RadioGroupItem
                  value={adapter.id}
                  disabled={!canSwitch(adapter.id)}
                  aria-label={`ใช้ ${adapter.name}`}
                />
                <Icon
                  aria-hidden
                  className={`size-5 shrink-0 ${adapter.type === 'wifi' ? 'text-wifi' : 'text-ethernet'}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{adapter.name}</span>
                  {!lockReason && state.hint && (
                    <span className="block text-xs text-ink-2">{state.hint}</span>
                  )}
                </span>
                <span className="text-right text-ink-2">
                  {adapter.id === winnerId && (
                    <span data-route-current className="font-semibold text-ink">
                      Windows ใช้อยู่ ·{' '}
                    </span>
                  )}
                  {LINK_TEXT[backendReady && status ? status : 'unknown']}
                </span>
              </label>
            )
          })}
        </RadioGroup>
      ) : (
        <p className="text-ink-2">
          {backendReady ? 'ยังไม่พบ Wi-Fi หรือ Ethernet' : 'ยังอ่านรายการการ์ดไม่ได้'}
        </p>
      )}
      <p className="text-ink-2">
        การสลับเส้นไม่ได้รวมความเร็วของสองเส้น และอาจกระทบการเชื่อมต่อที่ใช้อยู่
      </p>
      <Button
        ref={reviewRef}
        variant="primary"
        className="justify-self-start"
        disabled={!canSwitch(choice)}
        onClick={() => setConfirmingId(choice)}
      >
        ตรวจสอบก่อนสลับ
      </Button>
      {route.message && (
        <div
          role={route.message.tone === 'error' ? 'alert' : 'status'}
          className="flex flex-wrap items-center gap-3"
        >
          <p className={route.message.tone === 'error' ? 'text-danger' : undefined}>
            {route.message.text}
          </p>
          <Button onClick={route.dismiss}>ปิด</Button>
        </div>
      )}
      <ConfirmDialog
        open={confirmingId !== ''}
        title={`สลับไปใช้ ${name(confirmingId)}`}
        description={`เส้นที่ Windows ใช้ตอนนี้: ${name(winnerId)}`}
        effects={[
          'Metric ของการ์ดอื่นที่เชื่อมต่ออยู่จะถูกปรับขึ้นให้ห่างอย่างน้อย 50 โดยไม่แตะการ์ดที่เลือก ค่าเดิมถูกเก็บไว้ให้คืนได้',
          'Windows จะขอสิทธิ์ Administrator (UAC) หนึ่งครั้ง',
          'Connection ที่เปิดอยู่แล้ว เช่น ดาวน์โหลดหรือเกม จะใช้เส้นเดิมจนกว่าจะปิด เฉพาะ Connection ใหม่ที่ใช้เส้นที่เลือก',
          'ถ้าตรวจแล้วผลไม่ตรง ระบบคืนค่าเดิมให้อัตโนมัติ'
        ]}
        blocked={
          canSwitch(confirmingId)
            ? null
            : (lockReason ?? 'สถานะเปลี่ยนไปแล้ว จึงสลับไปเส้นนี้ไม่ได้')
        }
        confirmLabel="ยืนยันและขอสิทธิ์"
        onConfirm={() => {
          setChoice('')
          void route.setPrimary(confirmingId)
        }}
        onClose={() => setConfirmingId('')}
        openerRef={reviewRef}
        doneRef={headingRef}
      />
    </Panel>
  )
}
