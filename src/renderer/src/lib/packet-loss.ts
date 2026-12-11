import type { GatewayHealth } from '../../../shared/backend'

const WINDOW_MS = 120_000
const MINIMUM = 10
const CAPACITY = 24
const STALE_MS = 15_000

export interface PacketLoss {
  percent: number | null
  sent: number
  failed: number
  minimum: number
  windowMs: number
  target: string | null
}

// A window belongs to one session/interface/source/gateway. Only actual ICMP
// outcomes count. IPC failures and unsupported configurations are not lost packets.
export class PacketLossWindow {
  private key = ''
  private latest = 0
  private status = 'unknown'
  private points: { at: number; failed: boolean }[] = []

  record(health: GatewayHealth, now: number): PacketLoss {
    const key = JSON.stringify([health.interfaceId, health.sourceIp, health.gateway])
    if (key !== this.key) {
      this.key = key
      this.latest = 0
      this.points = []
    }
    if (
      Number.isFinite(health.checkedAt) &&
      health.checkedAt > this.latest &&
      health.checkedAt <= now
    ) {
      this.latest = health.checkedAt
      this.status = health.status
      if (health.status === 'disconnected') this.points = []
      else if (['reachable', 'no_reply', 'unreachable'].includes(health.status)) {
        this.points = [
          ...this.points,
          { at: health.checkedAt, failed: health.status !== 'reachable' }
        ].slice(-CAPACITY)
      }
    }
    this.points = this.points.filter((point) => point.at > now - WINDOW_MS)
    const sent = this.points.length
    const failed = this.points.filter((point) => point.failed).length
    const valid =
      ['reachable', 'no_reply', 'unreachable'].includes(this.status) &&
      now - this.latest <= STALE_MS
    return {
      percent: valid && sent >= MINIMUM ? (failed / sent) * 100 : null,
      sent,
      failed,
      minimum: MINIMUM,
      windowMs: WINDOW_MS,
      target: health.gateway
    }
  }
}
