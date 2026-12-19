import { useId, type JSX } from 'react'
import { Cable, Wifi } from 'lucide-react'
import { Line, LineChart, ResponsiveContainer, XAxis } from 'recharts'
import type {
  DnsHealth,
  GatewayHealth,
  InternetHealth,
  NetworkInterface
} from '../../../shared/backend'
import type { PacketLoss } from '../lib/packet-loss'
import type { TrafficPoint } from '../lib/traffic-history'
import { formatRate } from '../lib/format-rate'
import { Card } from './ui/card'
import {
  DNS_MAX_AGE_MS,
  GATEWAY_MAX_AGE_MS,
  INTERNET_MAX_AGE_MS,
  healthIsStale
} from '../lib/health-freshness'

const linkLabels: Record<NetworkInterface['status'], string> = {
  connected: 'เชื่อมต่อแล้ว',
  disconnected: 'ไม่ได้เชื่อมต่อ',
  disabled: 'ปิดใช้งาน',
  unknown: 'ไม่ทราบสถานะ'
}
const gatewayLabels: Record<GatewayHealth['status'], string> = {
  unknown: 'ยังไม่ทราบ',
  reachable: 'ตอบสนอง',
  no_reply: 'ไม่ตอบ ping',
  unreachable: 'เข้าถึงไม่ได้',
  disconnected: 'ออฟไลน์',
  no_ipv4: 'ไม่มี IPv4',
  no_gateway: 'ไม่มี Gateway',
  unsupported: 'ไม่รองรับ',
  error: 'ตรวจไม่ได้'
}
const dnsLabels: Record<DnsHealth['status'], string> = {
  unknown: 'ยังไม่ทราบ',
  reachable: 'DNS OK',
  no_reply: 'ไม่ตอบ DNS',
  resolution_failed: 'Resolve ไม่สำเร็จ',
  truncated: 'คำตอบถูกตัด',
  disconnected: 'ออฟไลน์',
  no_ipv4: 'ไม่มี IPv4',
  no_dns: 'ไม่มี DNS',
  unsupported: 'ไม่รองรับ',
  error: 'ตรวจไม่ได้'
}
const internetLabels: Record<InternetHealth['status'], string> = {
  ok: 'ตรวจผ่าน',
  unknown: 'ยังไม่ทราบ',
  timeout: 'หมดเวลา',
  probe_failed: 'ตรวจไม่สำเร็จ',
  disconnected: 'ออฟไลน์',
  unsupported: 'ไม่รองรับ'
}

export function TrafficCard({
  type,
  name,
  unavailableLabel,
  linkStatus,
  points,
  active,
  monitoring,
  stale,
  now,
  gatewayHealth,
  dnsHealth,
  internetHealth,
  packetLoss,
  detailed,
  onDetails
}: {
  type: 'wifi' | 'ethernet'
  name: string
  unavailableLabel?: string
  linkStatus: NetworkInterface['status']
  points: TrafficPoint[]
  active: boolean
  monitoring: boolean
  stale: boolean
  now: number
  gatewayHealth?: GatewayHealth
  dnsHealth?: DnsHealth
  internetHealth?: InternetHealth
  packetLoss?: PacketLoss
  detailed: boolean
  onDetails: () => void
}): JSX.Element {
  const labelId = useId()
  const latest = active && !stale ? points.at(-1) : undefined
  const recent = latest
    ? points.filter((point) => point.elapsedMs >= latest.elapsedMs - 60_000)
    : []
  const gatewayOld = active && healthIsStale(gatewayHealth, now, GATEWAY_MAX_AGE_MS)
  const dnsOld = active && healthIsStale(dnsHealth, now, DNS_MAX_AGE_MS)
  const internetOld = active && healthIsStale(internetHealth, now, INTERNET_MAX_AGE_MS)
  const gateway = !active
    ? 'ยังไม่ทราบ'
    : gatewayOld
      ? 'ข้อมูลเก่า'
      : gatewayHealth
        ? gatewayLabels[gatewayHealth.status]
        : 'ยังไม่ทราบ'
  const dns = !active
    ? 'ยังไม่ทราบ'
    : dnsOld
      ? 'ข้อมูลเก่า'
      : dnsHealth
        ? dnsLabels[dnsHealth.status]
        : 'ยังไม่ทราบ'
  const internet = !active
    ? 'ยังไม่ทราบ'
    : internetOld
      ? 'ข้อมูลเก่า'
      : internetHealth
        ? internetLabels[internetHealth.status]
        : 'ยังไม่ทราบ'
  const Icon = type === 'wifi' ? Wifi : Cable
  return (
    <Card
      className="prototype-card prototype-network traffic-card !shadow-none"
      aria-labelledby={labelId}
    >
      <div className="prototype-network-head">
        <div className="prototype-network-identity">
          <span className="prototype-network-icon">
            <Icon aria-hidden="true" />
          </span>
          <div>
            <h2 id={labelId}>{type === 'wifi' ? 'Wi-Fi' : 'Ethernet'}</h2>
            <small>{unavailableLabel ?? `${name} · คู่หลัก`}</small>
          </div>
        </div>
        <span className={'prototype-badge ' + (linkStatus === 'connected' ? 'good' : 'muted')}>
          <span className="status-dot" />
          {unavailableLabel ? 'ยังตรวจไม่ได้' : linkLabels[linkStatus]}
        </span>
      </div>
      <div className="prototype-throughput">
        <div>
          <div className="prototype-metric-name">↓ ดาวน์โหลด</div>
          <div className="prototype-metric-number" data-rate="download">
            {formatRate(latest?.downloadMbps)}
            <span>Mbps</span>
          </div>
        </div>
        <div>
          <div className="prototype-metric-name">↑ อัปโหลด</div>
          <div className="prototype-metric-number" data-rate="upload">
            {formatRate(latest?.uploadMbps)}
            <span>Mbps</span>
          </div>
        </div>
      </div>
      <div
        className="prototype-chart"
        role="img"
        aria-label={latest ? 'ประวัติ traffic 60 วินาทีของ ' + name : 'ไม่มีข้อมูล traffic'}
      >
        {latest && (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart data={recent}>
              <XAxis
                dataKey="elapsedMs"
                type="number"
                domain={[latest.elapsedMs - 60_000, latest.elapsedMs]}
                allowDataOverflow
                hide
              />
              <Line
                dataKey="downloadMbps"
                stroke="var(--action)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
                connectNulls={false}
              />
              <Line
                dataKey="uploadMbps"
                stroke="var(--ink-2)"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
                connectNulls={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="prototype-chart-labels">
        <span>60 วินาทีที่แล้ว</span>
        <span>ตอนนี้</span>
      </div>
      <div className="prototype-chart-labels">
        <span>━ ดาวน์โหลด &nbsp; ┄ อัปโหลด</span>
        <button
          type="button"
          className="text-link !p-0 !text-xs"
          aria-label={unavailableLabel ? `ไปตั้งค่า ${name}` : 'ดูรายละเอียด ' + name}
          onClick={onDetails}
        >
          {unavailableLabel ? 'ไปตั้งค่า →' : 'ดูรายละเอียด →'}
        </button>
      </div>
      {stale && (
        <p role="status" className="prototype-data-note">
          ข้อมูล traffic เก่า
        </p>
      )}
      {!active && monitoring && <p className="prototype-data-note">ไม่ได้ติดตามการ์ดนี้</p>}
      <div className="prototype-health" role="group" aria-label={'Network Health ของ ' + name}>
        <span data-health="gateway">
          Gateway <strong>{gateway}</strong>
        </span>
        <span data-health="dns">
          DNS <strong>{dns}</strong>
        </span>
        <span data-health="internet">
          Internet <strong>{internet}</strong>
        </span>
      </div>
      {detailed && (
        <div className="prototype-details">
          <div>
            HTTPS latency
            <strong>
              {active &&
              !internetOld &&
              internetHealth?.status === 'ok' &&
              internetHealth.httpsLatencyMs != null
                ? `${internetHealth.httpsLatencyMs} ms`
                : '—'}
            </strong>
          </div>
          <div className="packet-loss-health">
            Gateway packet loss
            <strong>
              {gatewayOld
                ? 'ข้อมูลเก่า'
                : active && packetLoss?.percent != null
                  ? `${packetLoss.percent.toLocaleString('th-TH', { maximumFractionDigits: 1 })}%`
                  : 'Unknown'}
            </strong>
          </div>
        </div>
      )}
    </Card>
  )
}
