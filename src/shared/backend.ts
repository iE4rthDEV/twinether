import type { PortalDnsApi } from './portal-dns'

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
  classification?: 'success' | 'network_failure' | 'local_error' | 'unknown' | 'unsupported'
  sourceIp?: string | null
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
  sourceIp?: string | null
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

export interface RouteInterface {
  id: string
  index: number
  metric: number
  automatic: boolean
  routeMetric: number
  effective: number
}
export interface RoutePending {
  present: boolean
  valid?: boolean
  differsFromCurrent?: boolean
  target?: string
}
export interface RouteStatus {
  autoPending?: { present: boolean; valid?: boolean }
  available: boolean
  reason?: 'HELPER_MISSING' | 'HELPER_UNVERIFIED' | 'STATUS_FAILED'
  /** Interface Windows currently picks for new connections, from the live routing table. */
  winnerId: string | null
  interfaces: RouteInterface[]
  pending: RoutePending
  lastResult: { command: string; code: string; ok: boolean; time: number } | null
}
export type RouteResultCode =
  | 'AUTO_SESSION_ACTIVE'
  | 'SWITCHED'
  | 'ALREADY_PRIMARY'
  | 'RESTORED'
  | 'NOTHING_TO_RESTORE'
  | 'UAC_CANCELLED'
  | 'UAC_TIMEOUT'
  | 'NOT_ELEVATED'
  | 'UNTRUSTED_DIR'
  | 'PENDING_STATE'
  | 'NOT_ELIGIBLE'
  | 'METRIC_TOO_LARGE'
  | 'APPLY_FAILED'
  | 'VERIFY_FAILED'
  | 'RESTORE_PARTIAL'
  | 'READBACK_FAILED'
  | 'OTHER_INTERFACE_WINS'
  | 'STATE_INVALID'
  | 'STATE_WRITE_FAILED'
  | 'HELPER_MISSING'
  | 'HELPER_UNVERIFIED'
  | 'FAILED'
export interface RouteResult {
  ok: boolean
  code: RouteResultCode
  /** Fresh authoritative status read after the attempt (null if it could not be read). */
  status: RouteStatus | null
}

export type BackendStatus = 'starting' | 'ready' | 'unavailable'

export interface AutoFailoverStatus {
  phase:
    'off' | 'arming' | 'preferred' | 'backup' | 'switching' | 'paused' | 'stopping' | 'recovery'
  reason: string
  preferredId: string | null
  backupId: string | null
  targetId: string | null
  winnerId: string | null
  cooldownRemainingMs: number
  events: { id: number; time: number; message: string }[]
}

export const backendChannels = {
  autoStart: 'backend:auto-start',
  autoStop: 'backend:auto-stop',
  autoStatus: 'backend:auto-status',
  autoChanged: 'backend:auto-changed',
  autoRecover: 'backend:auto-recover',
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
  monitoringUpdate: 'backend:monitoring-update',
  routeStatus: 'backend:route-status',
  routeSetPrimary: 'backend:route-set-primary',
  routeRestore: 'backend:route-restore'
} as const

export interface BackendApi extends PortalDnsApi {
  startAutoFailover(pair: { preferredId: string; backupId: string }): Promise<AutoFailoverStatus>
  stopAutoFailover(): Promise<AutoFailoverStatus>
  getAutoFailoverStatus(): Promise<AutoFailoverStatus>
  recoverAutoFailover(): Promise<RouteResult>
  onAutoFailoverChanged(listener: (status: AutoFailoverStatus) => void): () => void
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
  getRouteStatus(): Promise<RouteStatus>
  setPrimaryRoute(interfaceId: string): Promise<RouteResult>
  restoreRoute(): Promise<RouteResult>
  getBackendStatus(): Promise<BackendStatus>
  restartBackend(): Promise<void>
  onBackendStatusChanged(listener: (status: BackendStatus) => void): () => void
}
