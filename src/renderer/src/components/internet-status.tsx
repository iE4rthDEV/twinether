import type { JSX } from 'react'
import { Globe2 } from 'lucide-react'
import { HealthLabel } from './health-label'
import type { InternetHealth } from '../../../shared/backend'

const labels: Record<InternetHealth['status'], string> = {
  ok: 'Internet OK',
  unknown: 'Unknown',
  timeout: 'Timeout',
  probe_failed: 'Probe Failed',
  disconnected: 'Adapter Offline',
  unsupported: 'Unsupported'
}
const reasons: Record<string, string> = {
  no_route: 'Windows ไม่มี IPv4 Route ไปยัง Endpoint นี้',
  route_watch_unavailable: 'รับ Route Change Notification ไม่สำเร็จ จึงยังยืนยันผลไม่ได้',
  tls_unavailable: 'เริ่ม TLS Client ไม่สำเร็จ',
  discovery_failed: 'อ่าน Interface Snapshot ไม่สำเร็จ',
  interface_missing: 'ไม่พบ Interface ที่เลือกใน Windows',
  index_unavailable: 'อ่าน Interface Index ไม่สำเร็จ',
  ambiguous_interface: 'ระบุ Interface เจ้าของ Route ไม่ได้แน่ชัด',
  ipv4_required: 'Internet Probe รอบนี้รองรับ IPv4',
  adapter_offline: 'Interface ไม่ได้อยู่ในสถานะ Connected',
  adapter_unknown: 'Windows ยังไม่ยืนยันสถานะ Interface',
  local_interface:
    'Interface นี้มีเฉพาะ IPv4 ภายในเครื่องหรือ Link-local จึงยังตรวจ Internet ไม่ได้',
  no_ipv4_dns: 'Interface นี้ยังไม่มี DNS Server แบบ IPv4 สำหรับ Resolve Endpoint',
  route_changed: 'Route หรือ Source IP เปลี่ยนระหว่าง Probe จึงไม่ใช้ผลเก่า',
  endpoint_dns_failed: 'Resolve Endpoint ผ่าน DNS ของ Interface นี้ไม่สำเร็จ',
  https_failed:
    'HTTPS Probe ไม่สำเร็จ อาจเกิดจาก Endpoint, TLS หรือ Network; ยังสรุปไม่ได้ว่า Internet ทุกปลายทางเสีย',
  source_mismatch: 'Source IP ที่ Windows เลือกไม่ตรงกับ Interface Snapshot',
  request_failed: 'รับผล Internet Probe ไม่สำเร็จ',
  session_changed: 'Monitoring Session เปลี่ยน จึงไม่ใช้ผลเก่า'
}

export function InternetStatus({
  health,
  active,
  idleLabel = 'เริ่มติดตามเพื่อตรวจ',
  showLatency = true,
  stale = false
}: {
  health?: InternetHealth
  active: boolean
  idleLabel?: string
  showLatency?: boolean
  stale?: boolean
}): JSX.Element {
  const current = active && !stale ? health : undefined
  const endpoint = current?.endpoint ?? 'https://api.ipify.org/'
  const hint =
    (reasons[current?.reason ?? ''] ?? 'ตรวจ DNS และ Verified HTTPS ผ่าน Interface นี้โดยตรง') +
    ' · Endpoint: ' +
    endpoint +
    ' · HTTPS Latency รวม TCP/TLS/HTTP ไม่ใช่ ICMP Ping'
  return (
    <div
      className={
        'gateway-health internet-health !m-0 !grid !grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] max-[850px]:!grid-cols-[minmax(0,1fr)_auto] !gap-3 !rounded-none !border-0 !border-t !border-[var(--line)] !bg-transparent !px-0 !py-4 internet-' +
        (current?.status ?? (active ? 'checking' : 'idle'))
      }
    >
      <HealthLabel name="Internet" icon={<Globe2 aria-hidden />} content={hint} />
      <span className="gateway-target max-[850px]:col-span-2 max-[850px]:row-start-2">
        ตรวจปลายทาง HTTPS ที่กำหนด
      </span>
      <span className="gateway-result max-[850px]:col-start-2 max-[850px]:row-start-1">
        <span className="status-dot" />
        {current
          ? labels[current.status]
          : active
            ? stale
              ? 'ข้อมูลเก่า'
              : 'Checking…'
            : idleLabel}
        {showLatency && current?.status === 'ok' && current.httpsLatencyMs != null && (
          <strong>HTTPS {current.httpsLatencyMs} ms</strong>
        )}
      </span>
    </div>
  )
}
