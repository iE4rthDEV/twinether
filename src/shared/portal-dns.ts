export interface PortalDnsProfile {
  interfaceId: string
  ssid: string
  accessPoints: string[]
  dnsServer: string
  hostname: string
}

export interface PortalDnsObservation {
  ssid: string
  accessPoint: string
  dhcpDnsServers: string[] | null
  dnsRouteVerified?: boolean
}

export interface PortalDnsEvidence {
  ssid: string
  accessPoint: string
  suggestedHostname: string | null
  portal: 'login_required' | 'not_detected' | 'unknown'
  dns: 'resolved' | 'no_ipv4_answer' | 'unknown'
  checkedHostname: string | null
  checkedAt: number
}

export interface PortalDnsStatus {
  phase: string
  enabled: boolean
  profiles: (PortalDnsProfile & { phase: string })[]
  checkedAt?: number
  problems?: (PortalDnsEvent & { interfaceId?: string | null })[]
  history?: PortalDnsEvent[]
}

export interface PortalDnsEvent {
  code: string
  ssid: string | null
  at: number
}

export const portalProblemText: Record<string, string> = {
  'ap-not-approved': 'จุดกระจายสัญญาณนี้ยังไม่ได้อนุญาต',
  'dns-not-offered': 'Wi-Fi ไม่ได้แจก DNS ที่เลือกแล้ว',
  'route-unverified': 'ยืนยันเส้นทางไป DNS ไม่ได้',
  'hostname-conflict': 'Wi-Fi หลายการ์ดใช้ชื่อ Portal เดียวกัน',
  conflict: 'พบกฎ DNS อื่นชนกับกฎของ Portal',
  'policy-unavailable': 'ตรวจนโยบาย DNS ไม่สำเร็จ',
  'recovery-required': 'กฎ DNS อาจค้าง ต้องตรวจการกู้คืน',
  'recovery-conflict': 'กู้กฎ DNS ไม่ได้ เพราะยืนยันเจ้าของกฎไม่ได้',
  'watch-gap': 'ตัวจัดการหยุดส่งสถานะไปช่วงหนึ่ง',
  stale: 'ตัวจัดการไม่ส่งสถานะล่าสุด กฎ DNS อาจค้าง',
  unavailable: 'อ่านสถานะ Portal DNS ไม่ได้',
  error: 'ตัวจัดการ Portal DNS ทำงานไม่สำเร็จ'
}

export const portalDnsChannels = {
  hostsStatus: 'portal-dns:hosts-status',
  hostsStart: 'portal-dns:hosts-start',
  hostsConfirm: 'portal-dns:hosts-confirm',
  hostsRollback: 'portal-dns:hosts-rollback',
  status: 'portal-dns:status',
  observe: 'portal-dns:observe',
  inspect: 'portal-dns:inspect',
  configure: 'portal-dns:configure',
  delete: 'portal-dns:delete',
  enable: 'portal-dns:enable',
  disable: 'portal-dns:disable',
  recover: 'portal-dns:recover',
  focus: 'portal-dns:focus'
} as const

export interface PortalDnsApi {
  getPortalHostsStatus(): Promise<{ state: string; candidate?: string }>
  startPortalHostsMigration(
    profile: Pick<PortalDnsProfile, 'interfaceId' | 'ssid'>
  ): Promise<string>
  confirmPortalHostsMigration(): Promise<string>
  rollbackPortalHostsMigration(): Promise<string>
  getPortalDnsStatus(): Promise<PortalDnsStatus>
  observePortalDns(interfaceId: string): Promise<PortalDnsObservation>
  inspectPortalDns(interfaceId: string): Promise<PortalDnsEvidence>
  configurePortalDns(profile: PortalDnsProfile): Promise<string>
  deletePortalDns(profile: Pick<PortalDnsProfile, 'interfaceId' | 'ssid'>): Promise<string>
  enablePortalDns(): Promise<string>
  disablePortalDns(): Promise<string>
  recoverPortalDns(): Promise<string>
  onPortalDnsFocus(listener: () => void): () => void
}
