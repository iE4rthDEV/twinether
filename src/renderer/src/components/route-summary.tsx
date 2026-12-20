import { Button } from './ui/button'
import { Badge } from './ui/badge'
import type { JSX } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import type { AutoFailoverStatus, NetworkInterface, RouteStatus } from '../../../shared/backend'
import { autoReasonText } from '../../../shared/auto-messages'
import { Card } from './ui/card'

const phases: Record<AutoFailoverStatus['phase'], string> = {
  off: 'ปิดอยู่',
  arming: 'รอผลตรวจ',
  preferred: 'เฝ้าเส้นหลัก',
  backup: 'ใช้เส้นสำรอง',
  switching: 'กำลังสลับ',
  paused: 'พักอัตโนมัติ',
  stopping: 'กำลังคืนค่า',
  recovery: 'ต้องตรวจสอบ'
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
    winner && target ? (winner === target ? 'ตรงกัน' : 'ไม่ตรงกัน') : 'ยังเปรียบเทียบไม่ได้'
  const targetName =
    target === null &&
    autoAvailable &&
    auto.phase === 'off' &&
    route?.available &&
    !route.pending.present &&
    route.autoPending?.present === false
      ? 'ยังไม่มีเป้าหมาย'
      : name(target)
  const currentRoute = (
    <Card className="prototype-card prototype-summary-card !shadow-none">
      <div className="prototype-card-title">
        <h3>
          {onDetails ? (
            <>
              <ArrowLeftRight aria-hidden="true" /> เส้นทางปัจจุบัน
            </>
          ) : (
            'สถานะเส้นทาง'
          )}
        </h3>
        {onDetails && <Badge className="prototype-badge">{comparison}</Badge>}
      </div>
      {!onDetails && (
        <p className="mb-3 text-xs text-[var(--ink-3)]">แยกผลที่รายงานกับเป้าหมายที่ตั้งไว้</p>
      )}
      <div className="prototype-line">
        <span>Default route ของ Windows</span>
        <strong>{name(winner)}</strong>
      </div>
      <div className="prototype-line">
        <span>เป้าหมาย TwinEther</span>
        <strong>{targetName}</strong>
      </div>
      {!onDetails && (
        <div className="prototype-line">
          <span>ผลเปรียบเทียบ</span>
          <strong>{comparison}</strong>
        </div>
      )}
      <div className="prototype-summary-foot">
        <span>ปลายทางอื่นอาจใช้ route ต่างกัน</span>
        {onDetails && (
          <Button variant="plain" type="button" className="text-link" onClick={onDetails}>
            ดูเส้นทาง →
          </Button>
        )}
      </div>
    </Card>
  )
  return (
    <section
      aria-labelledby="route-summary-heading"
      className={onDetails ? 'route-summary' : undefined}
    >
      {onDetails ? (
        <>
          <div className="section-heading">
            <h2 id="route-summary-heading">เส้นทางและการสลับ</h2>
          </div>
          <div className="prototype-summary">
            {currentRoute}
            <Card className="prototype-card prototype-summary-card !shadow-none">
              <div className="prototype-card-title">
                <h3>
                  <ArrowLeftRight aria-hidden="true" /> Auto failover
                </h3>
                <Badge className="prototype-badge">
                  {autoAvailable ? phases[auto.phase] : 'อ่านสถานะไม่ได้'}
                </Badge>
              </div>
              <div className="prototype-line">
                <span>เส้นสำรอง</span>
                <strong>{autoAvailable ? name(auto.backupId) : 'ยังไม่ทราบ'}</strong>
              </div>
              <div className="prototype-line">
                <span>การควบคุม</span>
                <strong>
                  {autoAvailable && auto.reason
                    ? autoReasonText(auto.reason)
                    : autoAvailable
                      ? phases[auto.phase]
                      : 'ยังไม่ทราบ'}
                </strong>
              </div>
              <div className="prototype-summary-foot">
                <span>ตั้งค่าและประวัติการสลับ</span>
                <Button variant="plain" type="button" className="text-link" onClick={onDetails}>
                  ดูรายละเอียด →
                </Button>
              </div>
            </Card>
          </div>
        </>
      ) : (
        <>
          <h2 id="route-summary-heading" className="sr-only">
            สถานะเส้นทาง
          </h2>
          {currentRoute}
        </>
      )}
    </section>
  )
}
