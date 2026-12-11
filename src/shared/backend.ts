export interface NetworkInterface {
  id: string
  name: string
  description: string
  type: 'wifi' | 'ethernet' | 'other'
  isPhysical: boolean
  status: 'connected' | 'disconnected' | 'disabled' | 'unknown'
  ipv4: string | null
  gateway: string | null
  dns: string[]
}

export interface TrafficSample {
  interfaceId: string
  downloadMbps: number | null
  uploadMbps: number | null
  state: 'sampling' | 'live' | 'offline' | 'unavailable'
}

export interface TrafficUpdate {
  sessionId: string
  elapsedMs: number
  samples: TrafficSample[]
}

export interface GatewayHealth {
  interfaceId: string
  sourceIp: string | null
  gateway: string | null
  status:
    | 'unknown'
    | 'reachable'
    | 'no_reply'
    | 'unreachable'
    | 'disconnected'
    | 'no_ipv4'
    | 'no_gateway'
    | 'unsupported'
    | 'error'
  latencyMs: number | null
  checkedAt: number
  errorCode: number | null
}

export interface DnsHealth {
  interfaceId: string
  sourceIp: string | null
  server: string | null
  probeName: string
  status:
    | 'unknown'
    | 'reachable'
    | 'no_reply'
    | 'resolution_failed'
    | 'truncated'
    | 'disconnected'
    | 'no_ipv4'
    | 'no_dns'
    | 'unsupported'
    | 'error'
  latencyMs: number | null
  checkedAt: number
  responseCode: number | null
}

export interface InternetSample {
  interfaceId: string
  status: 'ok' | 'unknown' | 'timeout' | 'probe_failed' | 'disconnected' | 'unsupported'
  reason: string
  httpsLatencyMs: number | null
  checkedAt: number
}
export interface InternetUpdate {
  sessionId: string
  endpoint: string
  scope: 'per_interface'
  routeEpoch: number
  samples: InternetSample[]
}
export interface InternetRouteChanged {
  sessionId: string
  routeEpoch: number
}
export type InternetHealth = InternetSample &
  Pick<InternetUpdate, 'endpoint' | 'scope' | 'routeEpoch'>

export interface CaptivePortalSample {
  interfaceId: string
  status: 'not_detected' | 'login_required' | 'unknown' | 'disconnected' | 'unsupported'
  reason: string
  httpStatus: number | null
  checkedAt: number
}
export interface CaptivePortalUpdate {
  sessionId: string
  endpoint: string
  scope: 'per_interface'
  routeEpoch: number
  samples: CaptivePortalSample[]
}
export type CaptivePortalHealth = CaptivePortalSample &
  Pick<CaptivePortalUpdate, 'endpoint' | 'scope' | 'routeEpoch'>

export type BackendStatus = 'starting' | 'ready' | 'unavailable'

export const backendChannels = {
  status: 'backend:status',
  changed: 'backend:changed',
  restart: 'backend:restart',
  interfaces: 'backend:interfaces',
  gatewayHealth: 'backend:gateway-health',
  dnsHealth: 'backend:dns-health',
  internetHealth: 'backend:internet-health',
  captivePortal: 'backend:captive-portal',
  internetRouteChanged: 'backend:internet-route-changed',
  interfaceDetails: 'backend:interface-details',
  savedSelection: 'backend:saved-selection',
  saveSelection: 'backend:save-selection',
  startMonitoring: 'backend:start-monitoring',
  stopMonitoring: 'backend:stop-monitoring',
  monitoringUpdate: 'backend:monitoring-update'
} as const

export interface BackendApi {
  getCaptivePortal(sessionId: string, interfaceId: string): Promise<CaptivePortalUpdate>
  getInternetHealth(sessionId: string, interfaceId: string): Promise<InternetUpdate>
  onInternetRouteChanged(listener: (update: InternetRouteChanged) => void): () => void
  getGatewayHealth(interfaceId: string): Promise<GatewayHealth>
  getDnsHealth(interfaceId: string): Promise<DnsHealth>
  startMonitoring(sessionId: string, interfaceIds: string[]): Promise<void>
  stopMonitoring(): Promise<void>
  onMonitoringUpdate(listener: (update: TrafficUpdate) => void): () => void
  getNetworkInterfaces(): Promise<NetworkInterface[]>
  getInterfaceDetails(interfaceId: string): Promise<NetworkInterface>
  getSavedSelection(): Promise<string[]>
  saveSelection(interfaceIds: string[]): Promise<void>
  getBackendStatus(): Promise<BackendStatus>
  restartBackend(): Promise<void>
  onBackendStatusChanged(listener: (status: BackendStatus) => void): () => void
}
