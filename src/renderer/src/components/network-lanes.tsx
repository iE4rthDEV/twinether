import { useId, type JSX } from 'react'
import { Cable, Wifi } from 'lucide-react'
import type { NetworkInterface } from '../../../shared/backend'
import { formatRate } from '../lib/format-rate'
import type { HealthResult } from '../lib/health-tone'
import type { TrafficPoint } from '../lib/traffic-history'
import { cn } from '../lib/utils'
import { HealthStatus } from './health-status'
import { TrafficChart } from './traffic-chart'
import { Button } from './ui/button'

const LINK_TEXT: Record<NetworkInterface['status'], string> = {
  connected: 'เชื่อมต่อแล้ว',
  disconnected: 'ไม่ได้เชื่อมต่อ',
  disabled: 'ปิดใช้งาน',
  unknown: 'ไม่ทราบสถานะ'
}

const LANES = {
  wifi: { title: 'Wi-Fi', Icon: Wifi, text: 'text-wifi', line: 'bg-wifi', color: 'var(--wifi)' },
  ethernet: {
    title: 'Ethernet',
    Icon: Cable,
    text: 'text-ethernet',
    line: 'bg-ethernet',
    color: 'var(--ethernet)'
  }
}

// Health and rates sit beside the chart when the panel is wide enough, otherwise above it.
const COLUMNS =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-3 @3xl:grid-cols-[20rem_9rem_minmax(0,1fr)]'

export interface LaneView {
  type: 'wifi' | 'ethernet'
  /** Undefined when the lane has no readable adapter; `unavailable` then says why. */
  adapterName?: string
  unavailable?: string
  /** The user can fix the missing adapter by choosing another one in settings. */
  canChoose: boolean
  linkStatus: NetworkInterface['status']
  /** Windows' current route: this lane, another one, or not readable. */
  usage: 'used' | 'other' | 'unknown'
  isBackup: boolean
  /** Points inside the shared chart window; empty when nothing current can be drawn. */
  points: TrafficPoint[]
  /** Why there is no chart. */
  chartNote: string
  gateway: HealthResult
  dns: HealthResult
  internet: HealthResult
  httpsLatency: string
  packetLoss: string
  /** A fresh Portal check found a login page. */
  loginRequired: boolean
}

function Rate({
  label,
  arrow,
  value
}: {
  label: string
  arrow: string
  value?: number | null
}): JSX.Element {
  return (
    <p className="flex items-baseline justify-end gap-1.5 whitespace-nowrap">
      <span aria-hidden className="text-ink-2">
        {arrow}
      </span>
      <span className="sr-only">{label}</span>
      <strong className="text-2xl font-semibold tabular-nums">{formatRate(value)}</strong>
      <span className="text-xs text-ink-2">Mbps</span>
    </p>
  )
}

function Lane({
  lane,
  endMs,
  maxMbps,
  detailed,
  onDetails,
  onChoose
}: {
  lane: LaneView
  endMs: number
  maxMbps: number
  detailed: boolean
  onDetails: () => void
  onChoose: () => void
}): JSX.Element {
  const headingId = useId()
  const { title, Icon, text, line, color } = LANES[lane.type]
  const latest = lane.points.at(-1)
  const facts = [
    lane.usage === 'used' && 'Windows ใช้อยู่',
    lane.usage === 'unknown' && 'ยังไม่ทราบเส้นที่ใช้',
    lane.isBackup && 'สำรอง',
    lane.unavailable ?? LINK_TEXT[lane.linkStatus]
  ].filter(Boolean)

  return (
    <section
      aria-labelledby={headingId}
      data-lane={lane.type}
      data-usage={lane.usage}
      className="grid gap-3 border-b border-line p-4"
    >
      <div className="flex items-center gap-3">
        <Icon aria-hidden className={cn('size-5 shrink-0', text)} />
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h2 id={headingId} className="text-base font-semibold">
            {title}
            {lane.adapterName && lane.adapterName !== title && (
              <span className="font-normal text-ink-2"> ({lane.adapterName})</span>
            )}
          </h2>
          <p className="text-ink-2">
            {facts.map((fact, index) => (
              <span key={fact as string}>
                {index > 0 && ' · '}
                <span className={fact === 'Windows ใช้อยู่' ? 'font-semibold text-ink' : undefined}>
                  {fact}
                </span>
              </span>
            ))}
          </p>
        </div>
        <span
          aria-hidden
          data-lane-line
          className={cn(
            'min-w-4 flex-1 rounded-full transition-[height] duration-200 forced-colors:bg-[CanvasText]',
            line,
            lane.usage === 'used' ? 'h-1.5' : 'h-px'
          )}
        />
        {lane.canChoose ? (
          <Button aria-label={`เลือกการ์ด ${title}`} onClick={onChoose}>
            เลือกการ์ด
          </Button>
        ) : (
          <Button aria-label={`ดูรายละเอียด ${title}`} onClick={onDetails}>
            ดูรายละเอียด
          </Button>
        )}
      </div>
      <div className={COLUMNS}>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3">
          <HealthStatus label="Gateway" result={lane.gateway} />
          <HealthStatus label="DNS" result={lane.dns} />
          <HealthStatus label="Internet" result={lane.internet} />
          {detailed && (
            <>
              <dt className="text-ink-2">เวลาตอบสนอง HTTPS</dt>
              <dd data-detail="latency">{lane.httpsLatency}</dd>
              <dt className="text-ink-2">Packet loss ถึง Gateway</dt>
              <dd data-detail="packet-loss">{lane.packetLoss}</dd>
            </>
          )}
        </dl>
        <div className="grid content-start gap-1">
          <Rate label="ดาวน์โหลด" arrow="↓" value={latest?.downloadMbps} />
          <Rate label="อัปโหลด" arrow="↑" value={latest?.uploadMbps} />
        </div>
        <div className="col-span-2 min-w-0 @3xl:col-span-1">
          {latest ? (
            <TrafficChart
              label={`กราฟปริมาณข้อมูล ${title} 60 วินาทีล่าสุด สเกลสูงสุด ${maxMbps} Mbps`}
              points={lane.points}
              endMs={endMs}
              maxMbps={maxMbps}
              color={color}
            />
          ) : (
            <p className="grid h-28 place-items-center border-y border-line text-center text-ink-2">
              {lane.chartNote}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

/** Wi-Fi is always first and Ethernet second, whichever one Windows uses. */
export function NetworkLanes({
  lanes,
  endMs,
  maxMbps,
  detailed,
  onDetails,
  onChoose
}: {
  lanes: readonly LaneView[]
  endMs: number
  maxMbps: number
  detailed: boolean
  onDetails: (type: LaneView['type']) => void
  onChoose: () => void
}): JSX.Element {
  return (
    <div className="@container rounded-panel border border-line bg-surface">
      {lanes.map((lane) => (
        <Lane
          key={lane.type}
          lane={lane}
          endMs={endMs}
          maxMbps={maxMbps}
          detailed={detailed}
          onDetails={() => onDetails(lane.type)}
          onChoose={onChoose}
        />
      ))}
      <div className={cn(COLUMNS, 'px-4 py-2 text-xs text-ink-2')}>
        <p className="col-span-2">เส้นทึบ ดาวน์โหลด · เส้นประ อัปโหลด</p>
        <p className="col-span-2 flex justify-between gap-3 @3xl:col-span-1">
          <span>60 วินาทีที่แล้ว</span>
          {lanes.some((lane) => lane.points.length > 0) && (
            <span>สเกลสูงสุด {maxMbps.toLocaleString('en-US')} Mbps ทั้งสองเส้น</span>
          )}
          <span>ตอนนี้</span>
        </p>
      </div>
    </div>
  )
}
