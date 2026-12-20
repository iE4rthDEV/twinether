import type { JSX } from 'react'
import { Router, Globe } from 'lucide-react'
import { HealthLabel } from './health-label'
import type { GatewayHealth, DnsHealth } from '../../../shared/backend'

const labels: Record<GatewayHealth['status'], string> = {
  unknown: 'ยังไม่ทราบสถานะการ์ด',
  reachable: 'ตอบสนอง',
  no_reply: 'ไม่ตอบ ping',
  unreachable: 'เข้าถึงไม่ได้',
  disconnected: 'การ์ดออฟไลน์',
  no_ipv4: 'ยังไม่มี IPv4',
  no_gateway: 'ไม่มี Gateway',
  unsupported: 'ยังไม่รองรับ Gateway IPv6',
  error: 'ตรวจไม่ได้'
}

const dnsLabels: Record<DnsHealth['status'], string> = {
  unknown: 'ยังไม่ทราบสถานะการ์ด',
  reachable: 'DNS OK',
  no_reply: 'ไม่ตอบ DNS',
  resolution_failed: 'DNS Lookup Failed',
  truncated: 'คำตอบ DNS ถูกตัด',
  disconnected: 'การ์ดออฟไลน์',
  no_ipv4: 'ยังไม่มี IPv4',
  no_dns: 'ไม่มี DNS',
  unsupported: 'ยังไม่รองรับ DNS IPv6',
  error: 'ตรวจไม่ได้'
}

export function GatewayStatus({
  health,
  dnsHealth,
  active,
  idleLabel = 'เริ่มติดตามเพื่อตรวจ',
  showLatency = true,
  gatewayStale = false,
  dnsStale = false
}: {
  active: boolean
  idleLabel?: string
  showLatency?: boolean
  gatewayStale?: boolean
  dnsStale?: boolean
  health?: GatewayHealth
  dnsHealth?: DnsHealth
}): JSX.Element {
  // Never present a previous monitoring session's result as a current check.
  if (!active || gatewayStale) health = undefined
  if (!active || dnsStale) dnsHealth = undefined
  const status = health?.status
  const gatewayPending = active ? (gatewayStale ? 'ข้อมูลเก่า' : 'กำลังตรวจ…') : idleLabel
  const dnsPending = active ? (dnsStale ? 'ข้อมูลเก่า' : 'กำลังตรวจ…') : idleLabel
  const hint =
    status === 'no_reply'
      ? 'Gateway ไม่ตอบ ICMP ภายใน 750 ms อาจปิดการตอบ ping; ยังสรุปไม่ได้ว่าเน็ตเสีย'
      : status === 'reachable'
        ? 'ค่า ping ไป Gateway ภายในเครือข่าย ไม่ใช่ค่า ping อินเทอร์เน็ต'
        : 'ตรวจ Gateway IPv4 ทุกประมาณ 5 วินาที แยกจากสถานะการเชื่อมต่อของการ์ด'
  return (
    <>
      <div
        className={
          'gateway-health !m-0 !grid !grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] max-[850px]:!grid-cols-[minmax(0,1fr)_auto] !gap-3 !rounded-none !border-0 !border-t !border-[var(--line)] !bg-transparent !px-0 !py-4 gateway-' +
          (status ?? (active ? 'checking' : 'idle'))
        }
      >
        <HealthLabel name="Gateway" icon={<Router aria-hidden />} content={hint} />
        <span className="gateway-target max-[850px]:col-span-2 max-[850px]:row-start-2">
          ตรวจการตอบสนองของ gateway
        </span>
        <span className="gateway-result max-[850px]:col-start-2 max-[850px]:row-start-1">
          <span className="status-dot" />
          {status ? labels[status] : gatewayPending}
          {showLatency && status === 'reachable' && health?.latencyMs != null && (
            <strong>{health.latencyMs === 0 ? '< 1' : health.latencyMs} ms</strong>
          )}
        </span>
      </div>
      <div
        className={
          'gateway-health dns-health !m-0 !grid !grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] max-[850px]:!grid-cols-[minmax(0,1fr)_auto] !gap-3 !rounded-none !border-0 !border-t !border-[var(--line)] !bg-transparent !px-0 !py-4 gateway-' +
          (dnsHealth?.status ?? (active ? 'checking' : 'idle'))
        }
      >
        <HealthLabel
          name="DNS"
          icon={<Globe aria-hidden />}
          content={
            'ถาม A record ของ ' +
            (dnsHealth?.probeName ?? 'example.com') +
            ' จาก DNS IPv4 ตัวแรกของการ์ด โดยใช้ IP ต้นทางของการ์ด; ยังไม่ใช่ผลตรวจอินเทอร์เน็ต' +
            (dnsHealth?.responseCode != null ? ' · RCODE ' + dnsHealth.responseCode : '')
          }
        />
        <span className="gateway-target max-[850px]:col-span-2 max-[850px]:row-start-2">
          ตรวจการ resolve ผ่าน interface นี้
        </span>
        <span className="gateway-result max-[850px]:col-start-2 max-[850px]:row-start-1">
          <span className="status-dot" />
          {dnsHealth ? dnsLabels[dnsHealth.status] : dnsPending}
          {showLatency && dnsHealth?.status === 'reachable' && dnsHealth.latencyMs != null && (
            <strong>{dnsHealth.latencyMs === 0 ? '< 1' : dnsHealth.latencyMs} ms</strong>
          )}
        </span>
      </div>
    </>
  )
}
