import type { AutoFailoverStatus, NetworkInterface, RouteStatus } from '../../../shared/backend'
import { UNAVAILABLE_TEXT } from './route-control.ts'
import { routeRecovery } from './route-recovery.ts'

interface AutoState {
  available: boolean
  status: Pick<AutoFailoverStatus, 'phase' | 'targetId' | 'preferredId' | 'backupId'>
}

export const AUTO_PHASE_TEXT: Record<AutoFailoverStatus['phase'], string> = {
  off: 'ปิดอยู่',
  arming: 'รอสิทธิ์และผลตรวจทั้งสองเส้น',
  preferred: 'กำลังเฝ้าเส้นหลัก',
  backup: 'กำลังใช้เส้นสำรอง',
  switching: 'กำลังสลับและตรวจ Internet',
  paused: 'พักการสลับอัตโนมัติ',
  stopping: 'กำลังคืนค่าเดิม',
  recovery: 'ต้องกู้ค่าเดิม'
}

export type RouteTarget = { state: 'set'; id: string } | { state: 'none' } | { state: 'unknown' }

/** What TwinEther asked for. It is never derived from the route Windows uses. */
export function routeTarget(route: RouteStatus | null, auto: AutoState): RouteTarget {
  if (!auto.available) return { state: 'unknown' }
  if (auto.status.phase !== 'off') {
    const { phase, targetId, preferredId, backupId } = auto.status
    // Auto clears targetId once a switch is verified; from then on the phase names the target.
    const id =
      targetId ?? (phase === 'preferred' ? preferredId : phase === 'backup' ? backupId : null)
    return id ? { state: 'set', id } : { state: 'unknown' }
  }
  if (!route?.available) return { state: 'unknown' }
  if (route.pending.present)
    return route.pending.valid === true && route.pending.target
      ? { state: 'set', id: route.pending.target }
      : { state: 'unknown' }
  return route.autoPending?.present === false ? { state: 'none' } : { state: 'unknown' }
}

/** Why manual switching is locked for every adapter, or null when it is not. */
export function manualLockReason(
  route: RouteStatus | null,
  auto: AutoState,
  backendReady: boolean
): string | null {
  if (!auto.available) return 'ยังอ่านสถานะสลับอัตโนมัติไม่ได้ จึงยังสลับเองไม่ได้'
  if (auto.status.phase === 'recovery') return 'กู้ค่าเดิมของสลับอัตโนมัติก่อน จึงสลับเองได้'
  if (auto.status.phase !== 'off') return 'สลับอัตโนมัติควบคุมเส้นทางอยู่ หยุดก่อนจึงสลับเองได้'
  if (!backendReady) return 'ตัวตรวจเครือข่ายไม่พร้อม จึงยังสลับเองไม่ได้'
  if (!route) return 'ยังอ่านสถานะเส้นทางไม่ได้'
  if (!route.available) return UNAVAILABLE_TEXT[route.reason ?? 'STATUS_FAILED']
  // Missing recovery data must never be read as "nothing to recover".
  if (!route.autoPending) return 'ยังตรวจสถานะการกู้ค่าของสลับอัตโนมัติไม่ได้'
  if (route.pending.present || route.autoPending.present) return 'คืนค่าเดิมก่อน จึงสลับเส้นใหม่ได้'
  return null
}

export function autoCandidates(
  adapters: readonly NetworkInterface[],
  route: RouteStatus | null
): NetworkInterface[] {
  return adapters.filter(
    (adapter) =>
      adapter.isPhysical &&
      adapter.status === 'connected' &&
      adapter.ipv4 !== null &&
      route?.interfaces.some((entry) => entry.id === adapter.id)
  )
}

/** Why Auto Failover cannot be opened with this pair, or null when it can. */
export function autoStartBlock(input: {
  route: RouteStatus | null
  auto: AutoState
  preferredId: string
  backupId: string
  candidateIds: readonly string[]
  monitoredIds: readonly string[]
}): string | null {
  const { route, auto, preferredId, backupId } = input
  const pair = [preferredId, backupId]
  if (!auto.available) return 'ยังอ่านสถานะสลับอัตโนมัติไม่ได้'
  if (!route?.available) return 'ยังอ่านสถานะเส้นทางไม่ได้'
  if (!route.autoPending) return 'ยังตรวจสถานะการกู้ค่าของสลับอัตโนมัติไม่ได้'
  if (route.pending.present || route.autoPending.present || routeRecovery(route, auto) !== 'none')
    return 'มีค่าเส้นทางเดิมค้างอยู่ ต้องคืนค่าก่อน'
  if (!preferredId || !backupId || preferredId === backupId)
    return 'เลือกเส้นหลักและเส้นสำรองที่ต่างกัน'
  if (!pair.every((id) => input.candidateIds.includes(id)))
    return 'การ์ดในคู่ต้องเชื่อมต่อ มี IPv4 และมีเส้นทางที่ตรวจได้'
  if (!pair.every((id) => input.monitoredIds.includes(id)))
    return 'เริ่มติดตามการ์ดทั้งสองใบในหน้าหลักก่อน'
  if (!route.winnerId) return 'ยังอ่านเส้นทางที่ Windows เลือกไม่ได้'
  if (!pair.includes(route.winnerId)) return 'Windows เลือกเส้นทางที่อยู่นอกคู่ที่เลือก'
  return null
}
