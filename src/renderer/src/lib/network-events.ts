import type {
  GatewayHealth,
  InternetHealth,
  NetworkInterface,
  TrafficSample
} from '../../../shared/backend'

export const EVENT_LOG_LIMIT = 500
export type NetworkEventType =
  | 'connected'
  | 'disconnected'
  | 'gateway_lost'
  | 'gateway_restored'
  | 'internet_lost'
  | 'internet_restored'

export interface NetworkEvent {
  id: string
  interfaceId: string
  interfaceName: string
  type: NetworkEventType
  message: string
  /** The checked endpoint, kept apart so the message stays short. */
  detail?: string
  timestamp: string
}

interface HealthState {
  available?: boolean
  checkedAt: number
}
interface InterfaceState {
  connected?: boolean
  source?: string
  healthSince: number
  gateway: HealthState
  internet: HealthState
}
export interface EventObservation {
  sessionId: string
  adapters: readonly NetworkInterface[]
  samples: readonly TrafficSample[]
  gateways: Record<string, GatewayHealth | undefined>
  internet: Record<string, InternetHealth | undefined>
  observedAt: number
}

// Session-local state machine: first observations establish a baseline, only
// definitive changes create events. Missing/unknown data is never an outage.
export class NetworkEventLog {
  private sessionId: string | null = null
  private states = new Map<string, InterfaceState>()
  private events: NetworkEvent[] = []
  private sequence = 0

  start(sessionId: string, ids: readonly string[], now: number): void {
    this.sessionId = sessionId
    this.events = []
    this.sequence = 0
    this.states = new Map(
      ids.map((id) => [
        id,
        {
          healthSince: now,
          gateway: { checkedAt: 0 },
          internet: { checkedAt: 0 }
        }
      ])
    )
  }

  stop(): void {
    this.sessionId = null
    this.states.clear()
  }

  snapshot(): readonly NetworkEvent[] {
    return this.events
  }

  observe(observation: EventObservation): boolean {
    if (!this.sessionId || observation.sessionId !== this.sessionId) return false
    const { adapters, samples, gateways, internet, observedAt } = observation
    const before = this.sequence
    for (const [id, state] of this.states) {
      const adapter = adapters.find((item) => item.id === id)
      const sample = samples.find((item) => item.interfaceId === id)
      const name = adapter?.name ?? id
      // Traffic is refreshed every second; discovery can be 15 seconds old.
      const connected = sample
        ? sample.state === 'offline'
          ? false
          : sample.state === 'live'
            ? true
            : undefined
        : adapter?.status === 'connected'
          ? true
          : adapter?.status === 'disconnected' || adapter?.status === 'disabled'
            ? false
            : undefined
      const source = adapter ? JSON.stringify([adapter.ipv4, adapter.gateway]) : undefined
      const changedLink =
        connected !== undefined && state.connected !== undefined && connected !== state.connected
      const changedSource =
        source !== undefined && state.source !== undefined && source !== state.source
      if (changedLink) {
        this.append(
          id,
          name,
          connected ? 'connected' : 'disconnected',
          connected ? 'การ์ดกลับมาเชื่อมต่อ' : 'การ์ดขาดการเชื่อมต่อ',
          observedAt
        )
      }
      if (changedLink || changedSource || connected === false) {
        state.gateway = { checkedAt: 0 }
        state.internet = { checkedAt: 0 }
        state.healthSince = observedAt
      }
      if (source !== undefined) state.source = source
      if (connected !== undefined) state.connected = connected
      if (state.connected !== true) continue

      const gateway = gateways[id]
      if (
        gateway &&
        gateway.interfaceId === id &&
        gateway.sourceIp === adapter?.ipv4 &&
        gateway.gateway === adapter?.gateway
      ) {
        const available =
          gateway.status === 'reachable'
            ? true
            : gateway.status === 'no_reply' || gateway.status === 'unreachable'
              ? false
              : undefined
        this.health(
          id,
          name,
          state,
          'gateway',
          available,
          gateway.checkedAt,
          'Gateway ไม่ตอบ ping หรือเข้าถึงไม่ได้',
          'Gateway กลับมาตอบ ping'
        )
      }
      const probe = internet[id]
      if (probe && probe.interfaceId === id) {
        const available =
          probe.status === 'ok'
            ? true
            : // A local error or an unclassified failure does not prove the network failed.
              (probe.status === 'timeout' || probe.status === 'probe_failed') &&
                probe.classification === 'network_failure'
              ? false
              : undefined
        this.health(
          id,
          name,
          state,
          'internet',
          available,
          probe.checkedAt,
          probe.status === 'timeout'
            ? 'ตรวจ Internet ไม่ผ่าน เพราะหมดเวลา'
            : 'ตรวจ Internet ไม่ผ่าน',
          'กลับมาตรวจ Internet ผ่าน',
          probe.endpoint
        )
      }
    }
    return this.sequence !== before
  }

  private health(
    id: string,
    name: string,
    state: InterfaceState,
    kind: 'gateway' | 'internet',
    available: boolean | undefined,
    checkedAt: number,
    lost: string,
    restored: string,
    detail?: string
  ): void {
    const previous = state[kind]
    if (
      !Number.isFinite(checkedAt) ||
      checkedAt < state.healthSince ||
      checkedAt <= previous.checkedAt
    )
      return
    previous.checkedAt = checkedAt
    if (available === undefined) return
    if (previous.available !== undefined && available !== previous.available) {
      this.append(
        id,
        name,
        available ? `${kind}_restored` : `${kind}_lost`,
        available ? restored : lost,
        checkedAt,
        detail
      )
    }
    previous.available = available
  }

  private append(
    id: string,
    name: string,
    type: NetworkEventType,
    message: string,
    now: number,
    detail?: string
  ): void {
    this.events = [
      ...this.events,
      {
        id: `${this.sessionId}:${++this.sequence}`,
        interfaceId: id,
        interfaceName: name,
        type,
        message,
        ...(detail ? { detail } : {}),
        timestamp: new Date(now).toISOString()
      }
    ].slice(-EVENT_LOG_LIMIT)
  }
}
