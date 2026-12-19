import { useState, type JSX } from 'react'
import type { NetworkInterface, RouteStatus } from '../../../shared/backend'
import type { useAutoFailover } from './use-auto-failover'
import { autoRecovery } from './use-auto-failover'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { autoReasonText } from '../../../shared/auto-messages'

const PHASES = {
  off: 'ปิดอยู่',
  arming: 'รอสิทธิ์และผลตรวจทั้งสองเส้น',
  preferred: 'กำลังเฝ้าเส้นหลัก',
  backup: 'กำลังใช้เส้นสำรอง',
  switching: 'กำลังสลับและตรวจ Internet',
  paused: 'พักการสลับอัตโนมัติ',
  stopping: 'กำลังคืนค่าเดิม',
  recovery: 'ต้องกู้ค่าเดิม'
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
  if (!auto.available) {
    return (
      <Card className="auto-panel" aria-labelledby="auto-heading">
        <h3 id="auto-heading">Auto Failover · สลับเส้นอัตโนมัติ</h3>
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
    <Card className="auto-panel" aria-labelledby="auto-heading">
      <h3 id="auto-heading">Auto Failover · สลับเส้นอัตโนมัติ</h3>
      <p role="status">
        {PHASES[auto.status.phase]}
        {auto.status.reason
          ? ` · ${REASONS[auto.status.reason] ?? autoReasonText(auto.status.reason)}`
          : ''}
      </p>
      <p className="muted small">
        เส้นหลักตอนนี้: {name(route?.available ? route.winnerId : null)}
        {auto.status.preferredId ? ` · เส้นที่ต้องการ: ${name(auto.status.preferredId)}` : ''}
      </p>
      {auto.status.targetId && <p>เป้าหมายขณะนี้: {name(auto.status.targetId)}</p>}
      {auto.status.cooldownRemainingMs > 0 && (
        <p>รอก่อนสลับอีกครั้ง: {Math.ceil(auto.status.cooldownRemainingMs / 1000)} วินาที</p>
      )}
      {!auto.locked && !recovery && (
        <>
          <div className="auto-controls">
            <label>
              เส้นหลักที่ต้องการ
              <select
                value={preferred}
                onChange={(e) => {
                  setPreferred(e.target.value)
                  setConfirming(false)
                }}
                disabled={auto.busy}
              >
                <option value="">เลือกการ์ด</option>
                {candidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              เส้นสำรอง
              <select
                value={backup}
                onChange={(e) => {
                  setBackup(e.target.value)
                  setConfirming(false)
                }}
                disabled={auto.busy}
              >
                <option value="">เลือกการ์ด</option>
                {candidates.map((a) => (
                  <option key={a.id} value={a.id} disabled={a.id === preferred}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <Button disabled={!canStart || auto.busy} onClick={() => setConfirming(true)}>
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
        <div className="route-confirm" role="group" aria-label="ยืนยัน Auto Failover">
          <p>
            ใช้ {name(preferred)} เป็นหลัก และ {name(backup)} เป็นสำรอง?
          </p>
          <ul>
            <li>ขอ UAC ครั้งเดียว โปรแกรมช่วยถือสิทธิ์ Admin เฉพาะช่วงเปิดโหมด</li>
            <li>Connection เดิมไม่ย้ายเส้น ถ้าเส้นเดิมเสีย แอปนั้นต้องเชื่อมต่อใหม่</li>
            <li>ปิดโหมดหรือแอปขาดการเชื่อมต่อจะคืน Metric เดิม ซึ่งอาจกลับไปเส้นที่ยังเสีย</li>
          </ul>
          <div className="route-confirm-actions">
            <Button
              disabled={auto.busy || !canStart}
              onClick={() => {
                setConfirming(false)
                void auto.start(preferred, backup)
              }}
            >
              ยืนยันเปิด Auto และขอสิทธิ์
            </Button>
            <Button variant="secondary" disabled={auto.busy} onClick={() => setConfirming(false)}>
              ยกเลิก
            </Button>
          </div>
        </div>
      )}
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
        <div className="error-banner" role="alert">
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
        </div>
      )}
      {auto.error && (
        <p className="error-banner" role="alert">
          {auto.error}
        </p>
      )}
      {auto.status.events.length > 0 && (
        <details>
          <summary>ประวัติ Auto Failover ({auto.status.events.length})</summary>
          <ol className="auto-events">
            {[...auto.status.events].reverse().map((e) => (
              <li key={e.id}>
                <time>{new Date(e.time).toLocaleTimeString('th-TH')}</time> {e.message}
              </li>
            ))}
          </ol>
        </details>
      )}
    </Card>
  )
}
