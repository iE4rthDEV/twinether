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
}

export interface PortalDnsStatus {
  phase: string
  enabled: boolean
  profiles: (PortalDnsProfile & { phase: string })[]
  checkedAt?: number
}

export const portalDnsChannels = {
  status: 'portal-dns:status',
  observe: 'portal-dns:observe',
  configure: 'portal-dns:configure',
  delete: 'portal-dns:delete',
  enable: 'portal-dns:enable',
  disable: 'portal-dns:disable'
} as const

export interface PortalDnsApi {
  getPortalDnsStatus(): Promise<PortalDnsStatus>
  observePortalDns(interfaceId: string): Promise<PortalDnsObservation>
  configurePortalDns(profile: PortalDnsProfile): Promise<string>
  deletePortalDns(profile: Pick<PortalDnsProfile, 'interfaceId' | 'ssid'>): Promise<string>
  enablePortalDns(): Promise<string>
  disablePortalDns(): Promise<string>
}
