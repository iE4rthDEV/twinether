import { Alert } from './ui/alert'
import { Badge } from './ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible'
import { Label } from './ui/label'
import { Select, SelectOption } from './ui/select'
import { useState, type JSX } from 'react'
import type { NetworkInterface, RouteStatus } from '../../../shared/backend'
import type { useAutoFailover } from './use-auto-failover'
import { autoRecovery } from './use-auto-failover'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { autoReasonText } from '../../../shared/auto-messages'

const PHASES = {
  off: 'ปิดอยู่',
  arming: 'รอสิทธิ์และผลตรวจทั้งสองเส้น',
  preferred: 'กำลังเฝ้าเส้นหลัก',
  backup: 'กำลังใช้เส้นสำรอง',
  switching: 'กำลังสลับและตรวจ Internet',
  paused: 'พักการสลับอัตโนมัติ',
  stopping: 'กำลังคืนค่าเดิม',
  recovery: 'ต้องตรวจสอบ'
}
const REASONS: Record<string, string> = {
  AWAITING_HEALTH: 'กำลังสะสมผลตรวจใหม่',
  VERIFYING_ROUTE: 'กำลังตรวจเส้นทางจริง',
  EXTERNAL_CHANGE: 'Windows หรือผู้ใช้เปลี่ยน Metric/เส้นทางระหว่างทำงาน',
  SWITCH_STORM: 'เส้นทางเปลี่ยนถี่เกินกำหนด',
  ARMING_TIMEOUT: 'รอผลตรวจทั้งสองเส้นนานเกินกำหนด',
  SLEEP_RESUME_REQUIRES_RESTART: 'เครื่องพักการทำงานแล้ว กรุณาหยุดและเปิด Auto ใหม่',
  AGENT_UNAVAILABLE: 'ตัวตรวจเครือข่ายไม่พร้อม',
  RECOVERY_REQUIRED: 'ยังคืนค่าไม่ครบ ตรวจการ์ดแล้วกดกู้ค่าเดิม',
  WATCHING: 'ตรวจเครือข่ายต่อเนื่องอยู่'
}
export function AutoFailoverPanel({
  auto,
  adapters,
  route,
  monitoredIds
}: {
  auto: ReturnType<typeof useAutoFailover>
  adapters: NetworkInterface[]
  route: RouteStatus | null
  monitoredIds: string[]
}): JSX.Element {
  const [preferred, setPreferred] = useState(''),
    [backup, setBackup] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [configuring, setConfiguring] = useState(false)
  if (!auto.available) {
    return (
      <Card className="prototype-card px-[22px] py-[21px]" aria-labelledby="auto-heading">
        <h2 id="auto-heading" className="text-base font-bold">
          Auto failover
        </h2>
        <p role="status">อ่านสถานะ Auto Failover ไม่ได้</p>
        <p className="muted small">รอระบบตรวจอีกครั้งก่อนเปลี่ยนเส้นทาง</p>
      </Card>
    )
  }
  const candidates = adapters.filter(
    (a) =>
      a.isPhysical &&
      a.status === 'connected' &&
      a.ipv4 &&
      route?.interfaces.some((r) => r.id === a.id)
  )
  const recovery = (autoRecovery(route) && !auto.locked) || auto.status.phase === 'recovery'
  const name = (id: string | null): string =>
    adapters.find((a) => a.id === id)?.name ?? 'ยังไม่ทราบ'
  const pair = [preferred, backup]
  const startBlock = !route?.available
    ? 'ยังอ่านสถานะเส้นทางไม่ได้'
    : !route.autoPending
      ? 'ยังตรวจสถานะ Auto recovery ไม่ได้'
      : route.pending.present || route.autoPending.present || recovery
        ? 'มีสถานะเปลี่ยนเส้นทางค้างอยู่ ต้องคืนค่าก่อน'
        : !preferred || !backup || preferred === backup
          ? 'เลือกเส้นหลักและเส้นสำรองที่ต่างกัน'
          : !pair.every((id) => candidates.some((item) => item.id === id))
            ? 'การ์ดในคู่ต้องเชื่อมต่อ มี IPv4 และมีเส้นทางที่ตรวจได้'
            : !pair.every((id) => monitoredIds.includes(id))
              ? 'เริ่มติดตามการ์ดทั้งสองใบก่อนเปิด Auto'
              : !route.winnerId
                ? 'ยังอ่านเส้นทางที่ Windows เลือกไม่ได้'
                : !pair.includes(route.winnerId)
                  ? 'Windows เลือกเส้นทางที่อยู่นอกคู่ที่เลือก'
                  : null
  const canStart = startBlock === null
  return (
    <Card className="prototype-card px-[22px] py-[21px]" aria-labelledby="auto-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="auto-heading" className="text-base font-bold">
            Auto failover
          </h2>
          <p className="mt-[5px] text-xs leading-[normal] text-[var(--ink-3)]">
            สลับไปเส้นสำรองเมื่อเงื่อนไขที่ตั้งไว้เกิดขึ้น
          </p>
        </div>
        <Badge className="prototype-badge">{PHASES[auto.status.phase]}</Badge>
      </div>
      <div className="prototype-line mt-4">
        <span>เส้นหลัก / เส้นสำรอง</span>
        <strong>
          {auto.status.preferredId && auto.status.backupId
            ? `${name(auto.status.preferredId)} → ${name(auto.status.backupId)}`
            : 'ยังไม่ได้ตั้งค่า'}
        </strong>
      </div>
      <div className="prototype-line">
        <span>เมื่อเส้นหลักกลับมาปกติ</span>
        <strong>กลับตามเงื่อนไขที่กำหนด</strong>
      </div>
      {(auto.status.phase !== 'off' || auto.status.reason) && (
        <p role="status" className="mt-3 text-sm">
          {PHASES[auto.status.phase]}
          {auto.status.reason
            ? ` · ${REASONS[auto.status.reason] ?? autoReasonText(auto.status.reason)}`
            : ''}
        </p>
      )}
      {auto.status.phase !== 'off' && (
        <p className="muted small">
          เส้นหลักตอนนี้: {name(route?.available ? route.winnerId : null)}
          {auto.status.preferredId ? ` · เส้นที่ต้องการ: ${name(auto.status.preferredId)}` : ''}
        </p>
      )}
      {auto.status.targetId && <p>เป้าหมายขณะนี้: {name(auto.status.targetId)}</p>}
      {auto.status.cooldownRemainingMs > 0 && (
        <p>รอก่อนสลับอีกครั้ง: {Math.ceil(auto.status.cooldownRemainingMs / 1000)} วินาที</p>
      )}
      {auto.status.phase === 'off' && !recovery && (
        <p className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--raised)] px-[14px] py-3 text-xs leading-[1.7] text-[var(--ink-3)]">
          ตรวจเงื่อนไขและขอสิทธิ์ก่อนเริ่ม
        </p>
      )}
      <Button
        variant="secondary"
        id="auto-preview"
        className="mt-4"
        onClick={() => setConfiguring((value) => !value)}
        aria-expanded={configuring}
      >
        {configuring ? 'ปิดการตั้งค่า' : 'ดูขั้นตอนตั้งค่าและ recovery'}
      </Button>
      <Dialog
        open={configuring}
        onOpenChange={(open) => {
          if (!open) setConfiguring(false)
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            document.getElementById('auto-preview')?.focus()
          }}
        >
          <DialogTitle className="pr-10 text-xl font-bold">Auto failover และ recovery</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-[var(--ink-3)]">
            เลือกเส้นหลักและเส้นสำรอง ตรวจเงื่อนไขก่อนเปิดใช้งาน
          </DialogDescription>
          <p role="status" className="mt-4 rounded-lg bg-[var(--raised)] p-3 text-sm">
            {PHASES[auto.status.phase]}
            {auto.status.reason
              ? ` · ${REASONS[auto.status.reason] ?? autoReasonText(auto.status.reason)}`
              : ''}
          </p>
          {auto.status.phase !== 'off' && (
            <p className="mt-3 text-sm text-[var(--ink-3)]">
              เส้นหลักที่ต้องการ: {name(auto.status.preferredId)} · เส้นสำรอง:{' '}
              {name(auto.status.backupId)} · เป้าหมาย: {name(auto.status.targetId)} · Windows เลือก:{' '}
              {name(route?.available ? route.winnerId : null)}
            </p>
          )}
          {!auto.locked && !recovery && (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <Label className="grid gap-1.5 text-xs text-[var(--ink-3)]">
                  เส้นหลักที่ต้องการ
                  <Select
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)]"
                    value={preferred}
                    onValueChange={(next) => {
                      setPreferred(next)
                      setConfirming(false)
                    }}
                    disabled={auto.busy}
                  >
                    <SelectOption value="">เลือกการ์ด</SelectOption>
                    {candidates.map((a) => (
                      <SelectOption key={a.id} value={a.id}>
                        {a.name}
                      </SelectOption>
                    ))}
                  </Select>
                </Label>
                <Label className="grid gap-1.5 text-xs text-[var(--ink-3)]">
                  เส้นสำรอง
                  <Select
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)]"
                    value={backup}
                    onValueChange={(next) => {
                      setBackup(next)
                      setConfirming(false)
                    }}
                    disabled={auto.busy}
                  >
                    <SelectOption value="">เลือกการ์ด</SelectOption>
                    {candidates.map((a) => (
                      <SelectOption key={a.id} value={a.id} disabled={a.id === preferred}>
                        {a.name}
                      </SelectOption>
                    ))}
                  </Select>
                </Label>
                <Button
                  className="sm:col-span-2 sm:justify-self-start"
                  disabled={!canStart || auto.busy}
                  onClick={() => setConfirming(true)}
                >
                  เปิด Auto Failover
                </Button>
              </div>
              {startBlock && (
                <p className="muted small" role="status">
                  {startBlock}
                </p>
              )}
            </>
          )}
          {confirming && !auto.locked && (
            <div
              className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-4"
              role="group"
              aria-label="ยืนยัน Auto Failover"
            >
              <p>
                ใช้ {name(preferred)} เป็นหลัก และ {name(backup)} เป็นสำรอง?
              </p>
              <ul className="my-3 list-disc space-y-1 pl-5 text-sm text-[var(--ink-2)]">
                <li>ขอ UAC ครั้งเดียว โปรแกรมช่วยถือสิทธิ์ Admin เฉพาะช่วงเปิดโหมด</li>
                <li>Connection เดิมไม่ย้ายเส้น ถ้าเส้นเดิมเสีย แอปนั้นต้องเชื่อมต่อใหม่</li>
                <li>ปิดโหมดหรือแอปขาดการเชื่อมต่อจะคืน Metric เดิม ซึ่งอาจกลับไปเส้นที่ยังเสีย</li>
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={auto.busy || !canStart}
                  onClick={() => {
                    setConfirming(false)
                    void auto.start(preferred, backup)
                  }}
                >
                  ยืนยันเปิด Auto และขอสิทธิ์
                </Button>
                <Button
                  variant="secondary"
                  disabled={auto.busy}
                  onClick={() => setConfirming(false)}
                >
                  ยกเลิก
                </Button>
              </div>
            </div>
          )}
          {auto.locked && !recovery && (
            <Button
              variant="secondary"
              className="mt-4"
              disabled={auto.busy || auto.status.phase === 'stopping'}
              onClick={() => void auto.stop()}
            >
              หยุด Auto และคืนค่าเดิม
            </Button>
          )}
          {recovery && (
            <Alert className="error-banner mt-4">
              <p>
                พบสถานะ Auto ค้าง ต้องคืนค่าเดิมก่อนเริ่มใหม่ ระบบจะไม่ทับค่าที่ผู้ใช้เปลี่ยนเอง
              </p>
              {!route?.available || !route.autoPending ? (
                <p>ยังตรวจสถานะ Auto recovery ไม่ได้ รอตรวจสถานะอีกครั้ง</p>
              ) : route.autoPending.present && route.autoPending.valid !== true ? (
                <p>ข้อมูล recovery ไม่สมบูรณ์ ระบบจะไม่เดาค่าที่ต้องคืน</p>
              ) : (
                <Button disabled={auto.busy} onClick={() => void auto.recover()}>
                  กู้ค่าเดิมของ Auto (UAC)
                </Button>
              )}
            </Alert>
          )}
          {auto.error && <Alert className="error-banner mt-4">{auto.error}</Alert>}
        </DialogContent>
      </Dialog>
      {auto.locked && !recovery && (
        <Button
          variant="secondary"
          disabled={auto.busy || auto.status.phase === 'stopping'}
          onClick={() => void auto.stop()}
        >
          หยุด Auto และคืนค่าเดิม
        </Button>
      )}
      {recovery && (
        <Alert className="error-banner">
          <p>พบสถานะ Auto ค้าง ต้องคืนค่าเดิมก่อนเริ่มใหม่ ระบบจะไม่ทับค่าที่ผู้ใช้เปลี่ยนเอง</p>
          {!route?.available || !route.autoPending ? (
            <p>ยังตรวจสถานะ Auto recovery ไม่ได้ รอตรวจสถานะอีกครั้ง</p>
          ) : route.autoPending.present && route.autoPending.valid !== true ? (
            <p>ข้อมูล recovery ไม่สมบูรณ์ ระบบจะไม่เดาค่าที่ต้องคืน</p>
          ) : (
            <Button disabled={auto.busy} onClick={() => void auto.recover()}>
              กู้ค่าเดิมของ Auto (UAC)
            </Button>
          )}
        </Alert>
      )}
      {auto.error && <Alert className="error-banner">{auto.error}</Alert>}
      {auto.status.events.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger>
            ประวัติ Auto Failover ({auto.status.events.length})
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ol className="auto-events">
              {[...auto.status.events].reverse().map((e) => (
                <li key={e.id}>
                  <time>{new Date(e.time).toLocaleTimeString('th-TH')}</time> {e.message}
                </li>
              ))}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      )}
    </Card>
  )
}
