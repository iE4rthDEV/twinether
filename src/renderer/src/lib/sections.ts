export const SECTIONS = [
  { id: 'home', title: 'หน้าหลัก' },
  { id: 'routing', title: 'สลับเส้นทาง' },
  { id: 'diagnostics', title: 'ตรวจปัญหา' },
  { id: 'portal', title: 'Wi-Fi ที่ต้องล็อกอิน' },
  { id: 'history', title: 'ประวัติ' },
  { id: 'settings', title: 'ตั้งค่า' }
] as const

export type Section = (typeof SECTIONS)[number]['id']
