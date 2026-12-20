import type { JSX } from 'react'
import { Gauge, LogIn } from 'lucide-react'
import type { CaptivePortalHealth } from '../../../shared/backend'
import type { PacketLoss } from '../lib/packet-loss'
import { HealthLabel } from './health-label'

const portalLabels: Record<CaptivePortalHealth['status'], string> = {
  not_detected: 'ไม่พบ Portal',
  login_required: 'Login Required',
  unknown: 'Unknown',
  disconnected: 'Adapter Offline',
  unsupported: 'Unsupported'
}
const portalReasons: Record<string, string> = {
  expected_content: 'Endpoint ตอบข้อความที่คาดไว้ ไม่พบหลักฐานว่าต้อง Login ในรอบนี้',
  http_redirect: 'Endpoint ถูก Redirect อาจต้อง Login ผ่านเบราว์เซอร์ของน้อง',
  network_authentication_required: 'เครือข่ายตอบ HTTP 511 ต้องยืนยันตัวตนก่อนใช้งาน',
  unexpected_content: 'ข้อความไม่ตรงกับที่คาด ยังยืนยันไม่ได้ว่าเป็นหน้า Login',
  unexpected_http_status: 'Endpoint ตอบ HTTP ที่ไม่คาดไว้ ยังยืนยันไม่ได้ว่าเป็น Portal',
  request_timeout: 'HTTP หรือ DNS ไม่ตอบทันเวลา ไม่ใช้ Timeout ตัดสินว่าต้อง Login',
  endpoint_dns_failed: 'Resolve Endpoint ผ่าน DNS ของการ์ดนี้ไม่สำเร็จ',
  request_failed: 'รับผลตรวจไม่ได้ อาจเป็น Network/Endpoint หรือรูปแบบคำตอบไม่ถูกต้อง',
  route_changed: 'Route หรือ Source เปลี่ยนระหว่างตรวจ จึงไม่ใช้ผลเก่า',
  session_changed: 'Session เปลี่ยนระหว่างตรวจ จึงไม่ใช้ผลเก่า'
}

export function DiagnosticsStatus({
  active,
  packetLoss,
  captivePortal,
  idleLabel = 'เริ่มติดตามเพื่อตรวจ',
  packetLossStale = false,
  portalStale = false,
  showLoss = true,
  showPortal = true
}: {
  active: boolean
  packetLoss?: PacketLoss
  captivePortal?: CaptivePortalHealth
  idleLabel?: string
  packetLossStale?: boolean
  portalStale?: boolean
  showLoss?: boolean
  showPortal?: boolean
}): JSX.Element {
  const loss = active && !packetLossStale ? packetLoss : undefined
  const portal = active && !portalStale ? captivePortal : undefined
  const lossLabel = !active
    ? idleLabel
    : packetLossStale
      ? 'ข้อมูลเก่า'
      : loss?.percent == null
        ? 'Unknown'
        : `${loss.percent.toLocaleString('th-TH', { maximumFractionDigits: 1 })}%`
  return (
    <div
      className="diagnostics-grid !m-0 !block"
      role="group"
      aria-label="ข้อมูลวิเคราะห์เครือข่าย"
    >
      {showLoss && (
        <div className="gateway-health packet-loss-health !m-0 !grid !grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] max-[850px]:!grid-cols-[minmax(0,1fr)_auto] !items-center !gap-3 !rounded-none !border-0 !border-t !border-[var(--line)] !bg-transparent !px-0 !py-4">
          <HealthLabel
            name="Packet Loss"
            icon={<Gauge aria-hidden />}
            content="ICMP ไป Gateway เท่านั้น ไม่ใช่ Packet Loss ของ Internet ใช้ผลสูงสุด 24 probe ใน 120 วินาที ต้องมีอย่างน้อย 10 probe; Timeout 750 ms ต่อครั้ง ข้อมูลไม่พอ/เก่า/ตรวจไม่ได้เป็น Unknown และ Gateway อาจปิดการตอบ ping"
          />
          <span className="gateway-target max-[850px]:col-span-2 max-[850px]:row-start-2">
            ตรวจ gateway ไม่ใช่อินเทอร์เน็ตทั้งหมด
          </span>
          <span className="gateway-result max-[850px]:col-start-2 max-[850px]:row-start-1">
            <strong>{lossLabel}</strong>
            {active && (
              <span>
                {loss
                  ? `${loss.failed}/${loss.sent} ไม่ตอบ · ขั้นต่ำ ${loss.minimum} probe`
                  : 'รอผล Gateway Probe'}
              </span>
            )}
          </span>
        </div>
      )}
      {showPortal && (
        <div
          className={
            'gateway-health captive-portal-health !m-0 !grid !grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] max-[850px]:!grid-cols-[minmax(0,1fr)_auto] !items-center !gap-3 !rounded-none !border-0 !border-t !border-[var(--line)] !bg-transparent !px-0 !py-4 portal-' +
            (portal?.status ?? 'checking')
          }
        >
          <HealthLabel
            name="Captive Portal"
            icon={<LogIn aria-hidden />}
            content={
              (portalReasons[portal?.reason ?? ''] ??
                'ตรวจหน้า Login ของเครือข่ายผ่าน HTTP ที่ผูกกับการ์ดนี้ ไม่ตาม Redirect และไม่ Login แทนผู้ใช้') +
              ' · Endpoint: http://www.msftconnecttest.com/connecttest.txt · ตรวจทุก 30 วินาทีหลังคำขอก่อนจบ แยกจาก HTTPS Internet Health'
            }
          />
          <span className="gateway-target max-[850px]:col-span-2 max-[850px]:row-start-2">
            หน้า Login ของเครือข่าย
            {portal?.httpStatus != null ? ` · HTTP ${portal.httpStatus}` : ''}
          </span>
          <span className="gateway-result max-[850px]:col-start-2 max-[850px]:row-start-1">
            <span className="status-dot" />
            {!active
              ? idleLabel
              : portalStale
                ? 'ข้อมูลเก่า'
                : portal
                  ? portalLabels[portal.status]
                  : 'Checking…'}
          </span>
        </div>
      )}
    </div>
  )
}
