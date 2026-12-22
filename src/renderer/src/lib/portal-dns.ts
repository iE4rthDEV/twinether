import type { PortalDnsStatus } from '../../../shared/portal-dns'

/** The background task reports about once a minute; beyond this its rule may be left over. */
const STATUS_MAX_AGE_MS = 150_000
const CLOCK_TOLERANCE_MS = 2_000
const MAX_ACCESS_POINTS = 16

export const PORTAL_PHASE_TEXT: Record<string, string> = {
  off: 'ปิด',
  active: 'พบกฎ DNS ของ TwinEther',
  'network-not-eligible': 'พักกฎ DNS เพราะยืนยันเครือข่ายที่อนุญาตไม่ได้',
  conflict: 'พักกฎ DNS เพราะพบกฎอื่นชนกัน',
  'hostname-conflict': 'พักกฎ DNS เพราะ Wi-Fi หลายการ์ดใช้ชื่อ Portal เดียวกัน',
  'policy-unavailable': 'ตรวจนโยบาย DNS ไม่สำเร็จ',
  'recovery-conflict': 'กู้กฎ DNS ไม่ได้ เพราะยืนยันเจ้าของกฎไม่ได้',
  'recovery-required': 'กฎ DNS อาจค้าง ต้องตรวจการกู้คืน',
  error: 'ตัวจัดการ Portal DNS ทำงานไม่สำเร็จ'
}

const ACTION_TEXT: Record<string, string> = {
  OK: 'บันทึกแล้ว',
  PROTECTED_INSTALL_REQUIRED: 'ต้องเปิด TwinEther จากตัวติดตั้งใน Program Files',
  UAC_CANCELLED: 'ยกเลิกการขอสิทธิ์แล้ว',
  UAC_TIMEOUT: 'หมดเวลารอการขอสิทธิ์',
  PORTAL_BUSY: 'กำลังเปลี่ยนการตั้งค่า Portal DNS',
  PORTAL_CHANGE_FAILED: 'เปลี่ยนการตั้งค่า Portal DNS ไม่สำเร็จ ตรวจสถานะกฎ DNS ในหน้านี้'
}

export function portalActionText(code: string): string {
  return ACTION_TEXT[code] ?? 'เปลี่ยนการตั้งค่าไม่สำเร็จ'
}

const HOSTS_ACTION_TEXT: Record<string, string> = {
  UAC_CANCELLED: 'ยกเลิกการขอสิทธิ์แล้ว',
  UAC_TIMEOUT: 'หมดเวลารอ UAC ตรวจสถานะล่าสุดก่อนทำต่อ',
  PROTECTED_INSTALL_REQUIRED: 'ต้องเปิด TwinEther จากตัวติดตั้งใน Program Files',
  PORTAL_BUSY: 'กำลังเปลี่ยนการตั้งค่า Portal DNS รอให้เสร็จก่อน'
}

export function hostsActionText(code: string): string {
  if (code === 'OK') return ''
  return HOSTS_ACTION_TEXT[code] ?? 'ย้ายรายการไม่สำเร็จ ตรวจสถานะก่อนลองใหม่'
}

export function isPortalHostname(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 253 &&
    value.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  )
}

export function parseAccessPoints(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean)
}

export function areAccessPointsValid(points: readonly string[]): boolean {
  return (
    points.length > 0 &&
    points.length <= MAX_ACCESS_POINTS &&
    points.every((point) => /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(point)) &&
    new Set(points.map((point) => point.toLowerCase())).size === points.length
  )
}

/** A missing, future or old timestamp cannot prove that the DNS rule state is current. */
export function portalStatusIsStale(
  status: Pick<PortalDnsStatus, 'enabled' | 'checkedAt'> | undefined,
  now: number
): boolean {
  if (!status?.enabled) return false
  const { checkedAt } = status
  return (
    typeof checkedAt !== 'number' ||
    !Number.isFinite(checkedAt) ||
    checkedAt > now + CLOCK_TOLERANCE_MS ||
    now - checkedAt > STATUS_MAX_AGE_MS
  )
}
