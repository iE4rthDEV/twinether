import { AutoFailoverPolicy, type HealthVerdict } from './auto-failover.ts'
import { autoReasonText } from '../shared/auto-messages.ts'
import type { AutoHelperTransport } from './auto-helper'
import type { ProbeRecord } from './probe-scheduler'
import type { AutoFailoverStatus, NetworkInterface, RouteStatus } from '../shared/backend'

interface Options {
  helper: AutoHelperTransport
  verifyHelper: () => Promise<void>
  routeStatus: () => Promise<RouteStatus>
  interfaces: () => Promise<NetworkInterface[]>
  monitoring: () => { sessionId: string; interfaceIds: string[] } | null
  now?: () => number
}
function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
/** Owns the session in main; renderers can disappear without owning privileged work. */
export class AutoFailoverService {
  private policy = new AutoFailoverPolicy()
  private generation = 0
  private timer?: ReturnType<typeof setTimeout>
  private operation?: Promise<void>
  private stopOperation?: Promise<AutoFailoverStatus>
  private expected: RouteStatus | null = null
  private winnerId: string | null = null
  private sources = new Map<string, string>()
  private epoch = 0
  private linkSequence = 0
  private events: AutoFailoverStatus['events'] = []
  private monitoringSession: string | null = null
  private eventId = 0
  private opening = false
  onChanged: (status: AutoFailoverStatus) => void = () => {}
  private now: () => number
  private options: Options
  constructor(options: Options) {
    this.options = options
    this.now = options.now ?? (() => performance.now())
    options.helper.onLost = (reason) => {
      // start() owns startup rejection/cleanup. Invalidating its generation here would
      // skip that cleanup and strand a declined/timed-out UAC in Paused.
      if (this.opening) return
      if (!['off', 'stopping', 'recovery'].includes(this.policy.snapshot.phase)) {
        this.generation++
        this.policy.pause(reason)
        this.event('โปรแกรมช่วยขาดการเชื่อมต่อ ต้องตรวจการคืนค่า')
        this.emit()
      }
    }
  }
  get locked(): boolean {
    return this.policy.snapshot.phase !== 'off'
  }
  status(): AutoFailoverStatus {
    const { cooldownUntil, ...snapshot } = this.policy.snapshot
    return {
      ...snapshot,
      winnerId: this.winnerId,
      cooldownRemainingMs: Math.max(0, cooldownUntil - this.now()),
      events: [...this.events]
    }
  }
  private emit(): void {
    this.onChanged(this.status())
  }
  private event(message: string): void {
    this.events.push({ id: ++this.eventId, time: Date.now(), message })
    if (this.events.length > 100) this.events.shift()
  }
  async start(preferred: string, backup: string): Promise<AutoFailoverStatus> {
    if (this.locked || this.operation || this.stopOperation) throw Error('AUTO_SESSION_ACTIVE')
    const monitor = this.options.monitoring()
    if (!monitor || ![preferred, backup].every((id) => monitor.interfaceIds.includes(id)))
      throw Error('START_MONITORING_PAIR')
    this.policy.arm(preferred, backup, this.now())
    const generation = ++this.generation
    this.monitoringSession = monitor.sessionId
    this.sources.clear()
    this.epoch = 0
    this.event('กำลังเปิด Auto Failover และขอสิทธิ์ Administrator')
    this.emit()
    this.opening = true
    const operation = (async () => {
      await this.options.verifyHelper()
      const [status, adapters] = await Promise.all([
        this.options.routeStatus(),
        this.options.interfaces()
      ])
      if (!status.available || status.pending.present || status.autoPending?.present !== false)
        throw Error('PENDING_STATE')
      if (!status.winnerId || ![preferred, backup].includes(status.winnerId))
        throw Error('OTHER_INTERFACE_WINS')
      for (const id of [preferred, backup]) {
        const adapter = adapters.find((a) => a.id === id)
        if (
          !adapter?.isPhysical ||
          adapter.status !== 'connected' ||
          !adapter.ipv4 ||
          !status.interfaces.some((i) => i.id === id)
        )
          throw Error('NOT_ELIGIBLE')
      }
      if (generation !== this.generation) throw Error('CANCELLED')
      this.expected = status
      this.winnerId = status.winnerId
      await this.options.helper.start(preferred, backup)
      if (generation !== this.generation) throw Error('CANCELLED')
      this.policy.awaitingHealth(this.now())
      this.event('เปิดสิทธิ์แล้ว กำลังรอผลตรวจใหม่ของทั้งสองเส้น')
      this.emit()
    })()
    this.operation = operation
    try {
      await operation
    } catch (e) {
      if (generation === this.generation) {
        this.event(`เปิด Auto ไม่สำเร็จ: ${autoReasonText(reason(e))}`)
        this.options.helper.close()
        const status = await this.options.routeStatus()
        this.policy.stopped(status.available && status.autoPending?.present === false)
        this.emit()
      }
      throw e
    } finally {
      this.opening = false
      if (this.operation === operation) this.operation = undefined
    }
    this.schedule()
    return this.status()
  }
  observe(record: ProbeRecord): void {
    if (record.sessionId !== this.monitoringSession) return
    const sample = record.update?.samples.find((s) => s.interfaceId === record.interfaceId)
    const epoch = record.update?.routeEpoch ?? this.epoch
    if (epoch < this.epoch) return
    const source = sample?.sourceIp ?? this.sources.get(record.interfaceId)
    // Without a concrete source generation the result is display-only, never control evidence.
    if (!source) return
    if (epoch > this.epoch) this.routeChanged(epoch)
    this.sources.set(record.interfaceId, source)
    const verdict =
      record.kind === 'portal'
        ? sample?.status === 'login_required'
          ? 'login_required'
          : 'unknown'
        : sample && 'classification' in sample
          ? (sample.classification ?? 'unknown')
          : 'unknown'
    const permitted = new Set([
      'success',
      'network_failure',
      'local_error',
      'unknown',
      'unsupported',
      'login_required'
    ])
    this.policy.observe(
      {
        id: record.interfaceId,
        sequence: record.sequence,
        started: record.started,
        completed: record.completed,
        generation: `${epoch}:${source}`,
        signal: record.kind,
        verdict: permitted.has(verdict) ? (verdict as HealthVerdict | 'login_required') : 'unknown'
      },
      this.now()
    )
  }
  routeChanged(epoch: number): void {
    if (epoch <= this.epoch) return
    this.epoch = epoch
    this.sources.clear()
    this.policy.invalidate(this.now())
  }
  pause(reason: string): void {
    if (['off', 'recovery', 'stopping'].includes(this.policy.snapshot.phase)) return
    this.generation++
    this.policy.pause(reason)
    clearTimeout(this.timer)
    this.event(`พัก Auto: ${autoReasonText(reason)}`)
    this.emit()
  }
  private schedule(): void {
    clearTimeout(this.timer)
    if (!['arming', 'preferred', 'backup'].includes(this.policy.snapshot.phase)) return
    this.timer = setTimeout(() => {
      const operation = this.tick()
      this.operation = operation
      void operation
        .catch((e) => this.pause(reason(e)))
        .finally(() => {
          if (this.operation === operation) this.operation = undefined
          this.schedule()
        })
    }, 5000)
  }
  private async tick(): Promise<void> {
    const generation = this.generation
    const [route, adapters] = await Promise.all([
      this.options.routeStatus(),
      this.options.interfaces()
    ])
    if (generation !== this.generation) return
    if (!route.available) throw Error('ROUTE_STATUS_UNAVAILABLE')
    const ids = [this.policy.snapshot.preferredId!, this.policy.snapshot.backupId!]
    if (route.winnerId && !ids.includes(route.winnerId)) throw Error('OTHER_INTERFACE_WINS')
    for (const id of ids) {
      const actual = route.interfaces.find((i) => i.id === id)
      const expected = this.expected?.interfaces.find((i) => i.id === id)
      if (
        actual &&
        expected &&
        (actual.automatic !== expected.automatic ||
          (!expected.automatic && actual.metric !== expected.metric) ||
          actual.routeMetric !== expected.routeMetric)
      )
        throw Error('EXTERNAL_CHANGE')
      const adapter = adapters.find((a) => a.id === id)
      const source = adapter?.ipv4 ?? this.sources.get(id) ?? ''
      if (source && this.sources.has(id) && this.sources.get(id) !== source)
        this.policy.invalidate(this.now())
      const verdict =
        adapter?.status === 'disconnected' || adapter?.status === 'disabled'
          ? 'offline'
          : adapter?.status === 'connected'
            ? 'online'
            : 'unknown'
      const at = this.now()
      this.policy.observe(
        {
          id,
          sequence: ++this.linkSequence,
          started: at,
          completed: at,
          generation: `${this.epoch}:${source}`,
          signal: 'link',
          verdict
        },
        at
      )
    }
    if (this.winnerId !== route.winnerId && this.winnerId !== null)
      this.policy.externalTransition(this.now())
    this.winnerId = route.winnerId
    this.expected = route
    const target = this.policy.decide(this.now())
    this.emit()
    if (!target) return
    const role = target === ids[0] ? 'preferred' : 'backup'
    this.event(`กำลังสลับไปเส้น${role === 'preferred' ? 'หลัก' : 'สำรอง'}`)
    this.emit()
    let applied = false
    try {
      const result = await this.options.helper.request('activate', role)
      applied = true
      if (generation !== this.generation) return
      const status = await this.options.routeStatus()
      if (!status.available || status.winnerId !== target || result.winnerId !== target)
        throw Error('VERIFY_FAILED')
      this.expected = status
      this.winnerId = status.winnerId
      const since = this.now()
      this.policy.invalidate(since)
      // Heartbeat is independent of this wait. No old probe can confirm this transaction.
      while (this.now() - since < 45_000 && generation === this.generation) {
        if (this.policy.freshSuccess(target, since, this.now())) {
          const latest = await this.options.routeStatus()
          if (!latest.available || latest.winnerId !== target) throw Error('VERIFY_FAILED')
          await this.options.helper.request('confirm')
          if (generation !== this.generation) return
          this.policy.confirmed(target, this.now(), result.changed === true)
          this.event('ตรวจเส้นทางจริงและ Internet หลังสลับผ่านแล้ว')
          this.emit()
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
      if (generation !== this.generation) return
      throw Error('INTERNET_VERIFY_TIMEOUT')
    } catch (e) {
      if (applied && generation === this.generation) {
        try {
          await this.options.helper.request('rollback')
        } catch {
          this.event('คืนค่าก่อนสลับไม่ครบ ต้องตรวจ recovery')
        }
      }
      if (generation === this.generation) this.pause(reason(e))
    }
  }
  stop(): Promise<AutoFailoverStatus> {
    if (this.stopOperation) return this.stopOperation
    if (!this.locked) return Promise.resolve(this.status())
    this.generation++
    clearTimeout(this.timer)
    this.policy.stopping()
    this.emit()
    const previous = this.operation
    if (this.opening) this.options.helper.close()
    this.stopOperation = (async () => {
      await previous?.catch(() => {})
      try {
        await this.options.helper.request('stop-and-restore')
      } catch {
        /* authoritative read below */
      }
      this.options.helper.close()
      // Bridge shutdown may trigger watchdog cleanup; do not claim Off until state is gone.
      const status = await this.options.routeStatus()
      this.winnerId = status.winnerId
      this.policy.stopped(status.available && status.autoPending?.present === false)
      this.event(
        this.locked
          ? 'ต้องกู้ค่า Metric เดิมให้ครบก่อนเปิด Auto ใหม่'
          : 'หยุด Auto และคืนค่าเดิมแล้ว'
      )
      this.emit()
      return this.status()
    })().finally(() => {
      this.stopOperation = undefined
    })
    return this.stopOperation
  }
  recovered(status: RouteStatus | null): void {
    this.policy.stopped(!!status?.available && status.autoPending?.present === false)
    this.winnerId = status?.winnerId ?? null
    this.emit()
  }
}
