import type { AutoFailoverStatus, BackendStatus } from '../../../shared/backend'
import type { HealthTone } from './health-tone.ts'
import type { RouteRecovery } from './route-recovery.ts'

export interface SummaryLane {
  id: string
  name: string
  type: 'wifi' | 'ethernet'
  internet: HealthTone
  /** A fresh Portal check found a login page. */
  loginRequired: boolean
}

export interface ConnectionSummaryInput {
  recovery: RouteRecovery
  backendStatus: BackendStatus
  monitoring: boolean
  /** The interface Windows uses now, or null when it cannot be read. */
  winner: { id: string; name: string } | null
  /** Only the lanes on the home page, which may not include the winner. */
  lanes: readonly SummaryLane[]
}

export type SummaryAction = 'start' | 'restart' | 'routing' | 'diagnostics' | 'portal'

export interface ConnectionSummary {
  tone: 'success' | 'info' | 'warning'
  title: string
  action: SummaryAction | null
}

/** The first matching rule wins. The order is specified in the redesign plan, section 6.1. */
export function connectionSummary(input: ConnectionSummaryInput): ConnectionSummary {
  const { winner, lanes } = input
  if (input.recovery !== 'none')
    return { tone: 'warning', title: 'มีค่าเส้นทางเดิมที่ต้องตรวจสอบ', action: 'routing' }
  if (input.backendStatus === 'unavailable')
    return { tone: 'warning', title: 'ตัวตรวจเครือข่ายไม่พร้อม', action: 'restart' }
  if (input.backendStatus === 'starting')
    return { tone: 'info', title: 'กำลังเชื่อมต่อตัวตรวจเครือข่าย', action: null }
  if (!input.monitoring) return { tone: 'info', title: 'ยังไม่ได้เริ่มติดตาม', action: 'start' }
  if (!winner) return { tone: 'info', title: 'ยังไม่ทราบว่า Windows ใช้เส้นไหน', action: 'routing' }

  const lane = lanes.find((item) => item.id === winner.id)
  if (!lane)
    return {
      tone: 'info',
      title: `Windows ใช้ ${winner.name} ซึ่งอยู่นอกคู่ที่แสดง`,
      action: 'routing'
    }
  if (lane.type === 'wifi' && lane.loginRequired)
    return { tone: 'warning', title: 'Wi-Fi นี้ต้องล็อกอิน', action: 'portal' }
  if (lane.internet === 'ok')
    return { tone: 'success', title: `ตรวจ Internet ผ่าน ${lane.name} สำเร็จ`, action: null }
  if (lane.internet === 'problem') {
    const failed = `ตรวจ Internet ผ่าน ${lane.name} ไม่สำเร็จ`
    const working = lanes.find((item) => item.id !== lane.id && item.internet === 'ok')
    return working
      ? {
          tone: 'warning',
          title: `${failed} แต่ ${working.name} ยังตรวจผ่าน`,
          action: 'routing'
        }
      : { tone: 'warning', title: failed, action: 'diagnostics' }
  }
  // Windows normally picks another route within seconds; waiting for a check would mislead.
  if (lane.internet === 'offline')
    return { tone: 'warning', title: `${lane.name} ไม่ได้เชื่อมต่อ`, action: null }
  return { tone: 'info', title: `กำลังรอผลตรวจของ ${lane.name}`, action: null }
}

const AUTO_TEXT: Record<AutoFailoverStatus['phase'], string> = {
  off: 'สลับอัตโนมัติปิดอยู่',
  arming: 'สลับอัตโนมัติกำลังรอผลตรวจ',
  preferred: 'สลับอัตโนมัติเฝ้าเส้นหลักอยู่',
  backup: 'สลับอัตโนมัติใช้เส้นสำรองอยู่',
  switching: 'สลับอัตโนมัติกำลังสลับเส้น',
  paused: 'สลับอัตโนมัติพักอยู่',
  stopping: 'สลับอัตโนมัติกำลังคืนค่า',
  recovery: 'สลับอัตโนมัติต้องกู้ค่าเดิม'
}

/** Supporting facts under the title. They never repeat a health conclusion. */
export function summaryDetail(input: {
  winnerName: string | null
  autoPhase: AutoFailoverStatus['phase'] | null
  canRestoreManual: boolean
}): string {
  return [
    input.winnerName ? `Windows ใช้ ${input.winnerName} ตอนนี้` : 'ยังไม่ทราบเส้นที่ Windows ใช้',
    input.autoPhase ? AUTO_TEXT[input.autoPhase] : 'ยังไม่ทราบสถานะสลับอัตโนมัติ',
    ...(input.canRestoreManual ? ['คืนค่าเส้นทางเดิมได้ในหน้าสลับเส้นทาง'] : [])
  ].join(' · ')
}
