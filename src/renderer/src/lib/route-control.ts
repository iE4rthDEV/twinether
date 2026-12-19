import type {
  NetworkInterface,
  RouteResult,
  RouteResultCode,
  RouteStatus
} from '../../../shared/backend'

export interface RouteMessage {
  tone: 'success' | 'info' | 'error'
  text: string
}

const MESSAGES: Record<RouteResultCode, RouteMessage> = {
  AUTO_SESSION_ACTIVE: {
    tone: 'info',
    text: 'Auto Failover กำลังควบคุมเส้นทางอยู่ หยุด Auto และคืนค่าเดิมก่อน'
  },
  SWITCHED: {
    tone: 'success',
    text: 'ตั้งเป็นเส้นหลักแล้ว Connection ใหม่จะใช้เส้นนี้ ส่วน Connection ที่เปิดอยู่ยังใช้เส้นเดิมจนกว่าจะปิด'
  },
  ALREADY_PRIMARY: { tone: 'info', text: 'การ์ดนี้เป็นเส้นหลักอยู่แล้ว ไม่ได้เปลี่ยนอะไร' },
  RESTORED: { tone: 'success', text: 'คืนค่า Metric เดิมแล้ว' },
  NOTHING_TO_RESTORE: { tone: 'info', text: 'ไม่มีการเปลี่ยนแปลงที่ต้องคืนค่า' },
  UAC_CANCELLED: {
    tone: 'info',
    text: 'ยกเลิกการขอสิทธิ์ Administrator แล้ว ไม่ได้เปลี่ยนอะไร'
  },
  UAC_TIMEOUT: {
    tone: 'error',
    text: 'ไม่ได้ตอบหน้าต่าง UAC ภายในเวลาที่กำหนด ถ้าเผลอกดอนุญาตทีหลังเส้นหลักอาจเปลี่ยนไปแล้ว ดูสถานะที่การ์ดและกดคืนค่าเดิมได้'
  },
  NOT_ELEVATED: { tone: 'error', text: 'ไม่ได้รับสิทธิ์ Administrator จึงไม่ได้เปลี่ยนอะไร' },
  UNTRUSTED_DIR: {
    tone: 'error',
    text: 'โฟลเดอร์เก็บสถานะ (ProgramData\\TwinEther) ไม่น่าเชื่อถือ จึงหยุดทำงานเพื่อความปลอดภัย ไม่ได้เปลี่ยนอะไร'
  },
  PENDING_STATE: {
    tone: 'error',
    text: 'ยังมีการเปลี่ยนเส้นที่ค้างอยู่ กดคืนค่าเดิมก่อนแล้วค่อยเปลี่ยนใหม่'
  },
  NOT_ELIGIBLE: {
    tone: 'error',
    text: 'การ์ดนี้ตั้งเป็นเส้นหลักไม่ได้ (ต้องเป็นการ์ดจริงที่เชื่อมต่ออยู่และมีเส้นทางออกอินเทอร์เน็ต)'
  },
  METRIC_TOO_LARGE: {
    tone: 'error',
    text: 'ค่า Metric ที่ต้องใช้สูงเกินกำหนด ไม่ได้เปลี่ยนอะไร'
  },
  APPLY_FAILED: { tone: 'error', text: 'ตั้งค่าไม่สำเร็จ ระบบคืนค่าเดิมให้แล้ว' },
  VERIFY_FAILED: {
    tone: 'error',
    text: 'ตรวจแล้วการ์ดที่เลือกไม่ได้เป็นเส้นหลักจริง ระบบคืนค่าเดิมให้แล้ว'
  },
  RESTORE_PARTIAL: {
    tone: 'error',
    text: 'คืนค่าไม่ครบทุกการ์ด ระบบเก็บสถานะไว้ ลองกดคืนค่าเดิมอีกครั้ง'
  },
  READBACK_FAILED: {
    tone: 'error',
    text: 'ยังตรวจยืนยันสถานะจาก Windows ไม่ได้หลังส่งคำสั่ง กรุณาตรวจเส้นทางและสถานะค้างก่อนทำต่อ'
  },
  OTHER_INTERFACE_WINS: {
    tone: 'error',
    text: 'Windows ยังเลือกการ์ดอื่น (เช่น VPN) เป็นเส้นหลักอยู่ ตรวจสอบเส้นทางของการ์ดนั้น'
  },
  STATE_INVALID: {
    tone: 'error',
    text: 'ไฟล์สถานะเสียหาย จึงไม่คืนค่าอัตโนมัติ (ไม่เดาค่า) ดูคำแนะนำในเอกสาร M8'
  },
  STATE_WRITE_FAILED: {
    tone: 'error',
    text: 'บันทึกค่าเดิมไม่สำเร็จ จึงไม่ได้เปลี่ยนอะไร'
  },
  HELPER_MISSING: { tone: 'error', text: 'ไม่พบโปรแกรมช่วยเปลี่ยนเส้น (metric-helper)' },
  HELPER_UNVERIFIED: {
    tone: 'error',
    text: 'โปรแกรมช่วยเปลี่ยนเส้นไม่ตรงกับตอน build จึงไม่เรียกใช้ ติดตั้งแอปใหม่อีกครั้ง'
  },
  FAILED: { tone: 'error', text: 'เปลี่ยนเส้นไม่สำเร็จ ลองอีกครั้ง' }
}

export function routeMessage(result: Pick<RouteResult, 'code'>): RouteMessage {
  return MESSAGES[result.code] ?? MESSAGES.FAILED
}

export const UNAVAILABLE_TEXT: Record<NonNullable<RouteStatus['reason']>, string> = {
  HELPER_MISSING: 'ยังเปลี่ยนเส้นหลักไม่ได้ เพราะไม่พบโปรแกรมช่วย (metric-helper)',
  HELPER_UNVERIFIED: 'ยังเปลี่ยนเส้นหลักไม่ได้ เพราะโปรแกรมช่วยไม่ตรงกับตอน build',
  STATUS_FAILED: 'อ่านสถานะเส้นหลักจาก Windows ไม่สำเร็จ'
}

export type PendingNotice = 'none' | 'active' | 'stale' | 'invalid'

/** What the "unfinished change" banner should say, from the Helper's live comparison. */
export function pendingNotice(status: RouteStatus | null): PendingNotice {
  if (!status?.available || !status.pending.present) return 'none'
  if (!status.pending.valid) return 'invalid'
  return status.pending.differsFromCurrent ? 'active' : 'stale'
}

export interface AdapterRoute {
  isPrimary: boolean
  canSwitch: boolean
  /** Short Thai reason shown instead of the button when switching is not possible. */
  hint: string | null
}

export function adapterRoute(
  adapter: Pick<NetworkInterface, 'id' | 'status' | 'isPhysical'>,
  status: RouteStatus | null,
  busy: boolean
): AdapterRoute {
  if (!status?.available) return { isPrimary: false, canSwitch: false, hint: null }
  const known = status.interfaces.some((entry) => entry.id === adapter.id)
  if (status.winnerId === adapter.id) return { isPrimary: true, canSwitch: false, hint: null }
  if (!adapter.isPhysical || adapter.status !== 'connected' || !known)
    return {
      isPrimary: false,
      canSwitch: false,
      hint: 'ต้องเชื่อมต่ออยู่และมีเส้นทางออกอินเทอร์เน็ต'
    }
  if (status.pending.present)
    return { isPrimary: false, canSwitch: false, hint: 'คืนค่าเดิมก่อนจึงเปลี่ยนเส้นใหม่ได้' }
  if (!status.autoPending)
    return { isPrimary: false, canSwitch: false, hint: 'ยังตรวจสถานะ Auto recovery ไม่ได้' }
  if (status.autoPending.present)
    return { isPrimary: false, canSwitch: false, hint: 'หยุด Auto หรือกู้ค่า Auto เดิมก่อน' }
  return { isPrimary: false, canSwitch: !busy, hint: null }
}
