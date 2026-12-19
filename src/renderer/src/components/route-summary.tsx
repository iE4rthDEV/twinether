import type { JSX } from 'react'
import type { AutoFailoverStatus, NetworkInterface, RouteStatus } from '../../../shared/backend'
import { autoReasonText } from '../../../shared/auto-messages'
import { Card } from './ui/card'

const phases: Record<AutoFailoverStatus['phase'], string> = {
  off: 'ปิดอยู่',
  arming: 'รอสิทธิ์และผลตรวจทั้งสองเส้น',
  preferred: 'กำลังเฝ้าเส้นหลัก',
  backup: 'กำลังใช้เส้นสำรอง',
  switching: 'กำลังสลับและตรวจ Internet',
  paused: 'พักการสลับอัตโนมัติ',
  stopping: 'กำลังคืนค่าเดิม',
  recovery: 'ต้องกู้ค่าเดิม'
}

export function RouteSummary({
  route,
  auto,
  autoAvailable,
  adapters,
  onDetails
}: {
  route: RouteStatus | null
  auto: AutoFailoverStatus
  autoAvailable: boolean
  adapters: NetworkInterface[]
  onDetails?: () => void
}): JSX.Element {
  const winner = route?.available ? route.winnerId : null
  const target = !autoAvailable
    ? null
    : auto.phase !== 'off'
      ? auto.targetId
      : route?.pending.present && route.pending.valid
        ? (route.pending.target ?? null)
        : null
  const name = (id: string | null): string =>
    id ? (adapters.find((item) => item.id === id)?.name ?? 'ไม่พบการ์ดที่ระบุ') : 'ยังไม่ทราบ'
  const comparison =
    winner && target
      ? winner === target
        ? 'ตรงกับเป้าหมาย'
        : 'ไม่ตรงกับเป้าหมาย'
      : 'ยังเปรียบเทียบไม่ได้'
  return (
    <section aria-labelledby="route-summary-heading" className="route-summary">
      <div className="section-heading">
        <h2 id="route-summary-heading">สถานะเส้นทาง</h2>
        {onDetails && (
          <button type="button" className="text-link" onClick={onDetails}>
            ดูหน้าเส้นทาง
          </button>
        )}
      </div>
      <Card className="route-summary-card">
        <p>Windows เลือก: {name(winner)}</p>
        <p>เป้าหมาย: {name(target)}</p>
        <p>
          <strong>{comparison}</strong>
        </p>
        <p>Auto Failover: {autoAvailable ? phases[auto.phase] : 'อ่านสถานะไม่ได้'}</p>
        {autoAvailable && auto.reason && <p>{autoReasonText(auto.reason)}</p>}
        {autoAvailable && auto.cooldownRemainingMs > 0 && (
          <p>รอก่อนสลับอีกครั้ง: {Math.ceil(auto.cooldownRemainingMs / 1000)} วินาที</p>
        )}
        {autoAvailable && auto.preferredId && <p>เส้นหลักที่ต้องการ: {name(auto.preferredId)}</p>}
        {autoAvailable && auto.backupId && <p>เส้นสำรอง: {name(auto.backupId)}</p>}
        <p className="muted small">
          เส้นทางที่แสดงเป็น default route ที่ Windows รายงาน
          ไม่รับประกันทุกปลายทางหรือการเชื่อมต่อเดิม
        </p>
      </Card>
    </section>
  )
}
