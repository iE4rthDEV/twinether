const REASONS: Record<string, string> = {
  AWAITING_HEALTH: 'กำลังสะสมผลตรวจใหม่ของทั้งสองเส้น',
  VERIFYING_ROUTE: 'กำลังตรวจเส้นทางจริงและ Internet หลังสลับ',
  EXTERNAL_CHANGE:
    'Windows หรือผู้ใช้เปลี่ยน Metric/เส้นทางระหว่างทำงาน กรุณาหยุดแล้วเปิด Auto ใหม่',
  SWITCH_STORM: 'เส้นทางเปลี่ยนถี่เกินกำหนด กรุณาตรวจทั้งสองเส้นก่อนเปิดใหม่',
  ARMING_TIMEOUT: 'รอผลตรวจทั้งสองเส้นนานเกินกำหนด กรุณาตรวจ Internet ของทั้งสองการ์ด',
  SLEEP_RESUME_REQUIRES_RESTART: 'เครื่องพักการทำงานแล้ว กรุณาหยุดและเปิด Auto ใหม่',
  AGENT_UNAVAILABLE: 'ตัวตรวจเครือข่ายไม่พร้อม กรุณาหยุด Auto ก่อนเริ่ม Agent ใหม่',
  RECOVERY_REQUIRED: 'ยังคืนค่าไม่ครบ ตรวจการ์ดแล้วกดกู้ค่าเดิม',
  WATCHING: 'กำลังตรวจเครือข่ายต่อเนื่อง',
  HELPER_CLOSED: 'โปรแกรมช่วยหยุดทำงาน กรุณาตรวจการคืนค่าเดิม',
  HELPER_TIMEOUT: 'โปรแกรมช่วยไม่ตอบกลับ กรุณาตรวจการคืนค่าเดิม',
  UAC_CANCELLED: 'ยกเลิกการขอสิทธิ์ Administrator แล้ว',
  UAC_TIMEOUT: 'รอสิทธิ์ Administrator นานเกินกำหนด การอนุมัติภายหลังจะไม่เริ่ม session เดิม',
  INTERNET_VERIFY_TIMEOUT:
    'เส้นใหม่ตรวจ Internet ไม่ผ่านภายในเวลาที่กำหนด จึงพัก Auto และขอคืนค่าก่อนสลับ',
  VERIFY_FAILED: 'ตรวจแล้วเส้นทางจริงไม่ตรงกับที่เลือก จึงพัก Auto และขอคืนค่าก่อนสลับ',
  OTHER_INTERFACE_WINS: 'Windows เลือกการ์ดอื่นนอกคู่ที่กำหนด กรุณาตรวจ VPN หรือเส้นทางอื่น',
  ROUTE_STATUS_UNAVAILABLE: 'อ่านเส้นทางจริงจาก Windows ไม่สำเร็จ จึงพัก Auto',
  PENDING_STATE: 'ยังมีการเปลี่ยนเส้นค้างอยู่ กรุณากู้ค่าเดิมก่อน',
  NOT_ELIGIBLE: 'ต้องเลือกการ์ดจริงสองใบที่เชื่อมต่อและมีเส้นทาง IPv4 ออก Internet',
  CANCELLED: 'ยกเลิกการเปิด Auto แล้ว',
  PROTECTED_INSTALL_REQUIRED: 'ต้องติดตั้งแบบระดับเครื่องใน Program Files ก่อนเปิด Auto',
  USER_WRITABLE_HELPER:
    'ตำแหน่งโปรแกรมช่วยยังเขียนทับได้ด้วยสิทธิ์ผู้ใช้ กรุณาติดตั้งใหม่แบบระดับเครื่อง'
}
export function autoReasonText(reason: string): string {
  return (
    REASONS[reason.replace(/^Error: /, '')] ??
    'Auto หยุดทำงานต่อ กรุณาหยุดโหมด ตรวจการคืนค่า แล้วเปิดใหม่'
  )
}
