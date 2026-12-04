import type { TrafficSample, TrafficUpdate } from '../../../shared/backend'

export const WINDOW_MS = 5 * 60 * 1000
const CAPACITY = 300

export type TrafficPoint = TrafficSample & { elapsedMs: number }
export type TrafficHistory = Record<string, TrafficPoint[]>

class SampleRing {
  private points: TrafficPoint[] = []
  private next = 0

  push(point: TrafficPoint): void {
    this.points[this.next] = point
    this.next = (this.next + 1) % CAPACITY
  }

  snapshot(cutoff: number): TrafficPoint[] {
    return [...this.points.slice(this.next), ...this.points.slice(0, this.next)].filter(
      (point) => point.elapsedMs > cutoff
    )
  }
}

export class TrafficHistoryBuffer {
  private rings = new Map<string, SampleRing>()
  private elapsedMs = -1

  record(update: TrafficUpdate): TrafficHistory | undefined {
    if (update.elapsedMs <= this.elapsedMs) return
    this.elapsedMs = update.elapsedMs
    for (const sample of update.samples) {
      let ring = this.rings.get(sample.interfaceId)
      if (!ring) {
        ring = new SampleRing()
        this.rings.set(sample.interfaceId, ring)
      }
      ring.push({ ...sample, elapsedMs: update.elapsedMs })
    }
    return Object.fromEntries(
      [...this.rings].map(([id, ring]) => [id, ring.snapshot(update.elapsedMs - WINDOW_MS)])
    )
  }
}
