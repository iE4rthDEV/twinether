export interface PortalDnsProfile {
  enabled: boolean
  interfaceId: string
  ssid: string
  accessPoint: string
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
  profile: PortalDnsProfile | null
  checkedAt?: number
}

export const portalDnsChannels = {
  status: 'portal-dns:status',
  observe: 'portal-dns:observe',
  configure: 'portal-dns:configure',
  disable: 'portal-dns:disable'
} as const

export interface PortalDnsApi {
  getPortalDnsStatus(): Promise<PortalDnsStatus>
  observePortalDns(interfaceId: string): Promise<PortalDnsObservation>
  configurePortalDns(profile: Omit<PortalDnsProfile, 'enabled'>): Promise<string>
  disablePortalDns(): Promise<string>
}
