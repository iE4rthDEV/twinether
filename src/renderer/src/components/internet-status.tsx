import type { JSX } from 'react'
import { Globe2 } from 'lucide-react'
import { HealthLabel } from './ui/tooltip'
import type { InternetHealth } from '../../../shared/backend'

const labels: Record<InternetHealth['status'], string> = {
  ok: 'Internet OK',
  not_checked: 'Not Checked',
  unknown: 'Unknown',
  timeout: 'Timeout',
  probe_failed: 'Probe Failed',
  disconnected: 'Adapter Offline',
  unsupported: 'IPv4 Only'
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
  not_default_route: 'ตรวจเฉพาะ Interface ที่ Windows ใช้เป็น Default Route ไปยัง Endpoint นี้',
  route_changed: 'Route หรือ Source IP เปลี่ยนระหว่าง Probe จึงไม่ใช้ผลเก่า',
  endpoint_dns_failed: 'Resolve Endpoint ไม่สำเร็จ ยังยืนยัน Internet Route ไม่ได้',
  https_failed:
    'HTTPS Probe ไม่สำเร็จ อาจเกิดจาก Endpoint, TLS หรือ Network; ยังสรุปไม่ได้ว่า Internet ทุกปลายทางเสีย',
  source_mismatch: 'Source IP ที่ Windows เลือกไม่ตรงกับ Interface Snapshot',
  request_failed: 'รับผล Internet Probe ไม่สำเร็จ',
  session_changed: 'Monitoring Session เปลี่ยน จึงไม่ใช้ผลเก่า'
}

export function InternetStatus({
  health,
  active,
  idleLabel = 'เริ่มติดตามเพื่อตรวจ'
}: {
  health?: InternetHealth
  active: boolean
  idleLabel?: string
}): JSX.Element {
  const current = active ? health : undefined
  const endpoint = current?.endpoint ?? 'https://api.ipify.org/'
  const hint =
    (reasons[current?.reason ?? ''] ?? 'ตรวจ Verified HTTPS เฉพาะ Default Route') +
    ' · Endpoint: ' +
    endpoint +
    ' · HTTPS Latency รวม TCP/TLS/HTTP ไม่ใช่ ICMP Ping'
  return (
    <div
      className={
        'gateway-health internet-health internet-' +
        (current?.status ?? (active ? 'checking' : 'idle'))
      }
    >
      <HealthLabel name="Internet" icon={<Globe2 aria-hidden />} content={hint} />
      <span className="gateway-target">
        {endpoint.replace(/^https:\/\//, '').replace(/\/$/, '')}{' '}
        <span className="internet-scope">· Default Route</span>
      </span>
      <span className="gateway-result">
        <span className="status-dot" />
        {current ? labels[current.status] : active ? 'Checking…' : idleLabel}
        {current?.status === 'ok' && current.httpsLatencyMs != null && (
          <strong>HTTPS {current.httpsLatencyMs} ms</strong>
        )}
      </span>
    </div>
  )
}
