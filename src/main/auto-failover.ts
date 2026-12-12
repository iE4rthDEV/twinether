/** Pure policy. All times are monotonic milliseconds supplied by the caller. No Electron/OS IO. */
export type HealthVerdict =
  'success' | 'network_failure' | 'unknown' | 'local_error' | 'unsupported'
export type AutoPhase =
  'off' | 'arming' | 'preferred' | 'backup' | 'switching' | 'paused' | 'stopping' | 'recovery'
export interface Observation {
  id: string
  sequence: number
  started: number
  completed: number
  generation: string
  signal: 'internet' | 'portal' | 'link'
  verdict: HealthVerdict | 'login_required' | 'online' | 'offline'
}
interface Streak {
  count: number
  first: number
  last: number
}
interface LinkHealth {
  generation: string
  generationStarted: number
  sequences: Partial<Record<Observation['signal'], number>>
  good?: Streak
  bad?: Streak
  portal?: Streak
  offline?: Streak
  portalAt?: number
}
export interface AutoPolicySnapshot {
  phase: AutoPhase
  reason: string
  preferredId: string | null
  backupId: string | null
  targetId: string | null
  cooldownUntil: number
}
const TTL = 45_000
function step(previous: Streak | undefined, at: number): Streak {
  return previous && at - previous.last <= TTL
    ? { count: previous.count + 1, first: previous.first, last: at }
    : { count: 1, first: at, last: at }
}
function sustained(s: Streak | undefined, now: number, count: number, duration: number): boolean {
  return !!s && now - s.last <= TTL && s.count >= count && s.last - s.first >= duration
}
export class AutoFailoverPolicy {
  snapshot: AutoPolicySnapshot = {
    phase: 'off',
    reason: '',
    preferredId: null,
    backupId: null,
    targetId: null,
    cooldownUntil: 0
  }
  private health = new Map<string, LinkHealth>()
  private boundary = 0
  private armedAt = 0
  private transitions: number[] = []

  arm(preferredId: string, backupId: string, now: number): void {
    if (!['off', 'paused'].includes(this.snapshot.phase)) throw Error('AUTO_SESSION_ACTIVE')
    if (preferredId === backupId) throw Error('SELECT_TWO_INTERFACES')
    this.health.clear()
    this.transitions = []
    this.boundary = this.armedAt = now
    this.snapshot = {
      phase: 'arming',
      reason: 'AWAITING_HEALTH',
      preferredId,
      backupId,
      targetId: null,
      cooldownUntil: 0
    }
  }
  invalidate(now: number): void {
    this.health.clear()
    this.boundary = now
  }
  awaitingHealth(now: number): void {
    this.armedAt = now
    this.invalidate(now)
  }
  observe(o: Observation, now: number): void {
    if (!['arming', 'preferred', 'backup', 'switching'].includes(this.snapshot.phase)) return
    if (![this.snapshot.preferredId, this.snapshot.backupId].includes(o.id)) return
    if (
      o.started < this.boundary ||
      o.completed < o.started ||
      o.completed > now ||
      now - o.started > TTL
    )
      return
    let h = this.health.get(o.id)
    if (!h || h.generation !== o.generation) {
      if (h && o.started < h.generationStarted) return
      h = { generation: o.generation, generationStarted: o.started, sequences: {} }
      this.health.set(o.id, h)
    }
    if (o.sequence <= (h.sequences[o.signal] ?? -1)) return
    h.sequences[o.signal] = o.sequence
    if (o.signal === 'internet') {
      if (o.verdict === 'success') {
        h.good = step(h.good, o.completed)
        h.bad = undefined
        h.offline = undefined
      } else {
        h.good = undefined
        h.bad = o.verdict === 'network_failure' ? step(h.bad, o.completed) : undefined
      }
    } else if (o.signal === 'portal') {
      if (o.verdict === 'login_required') {
        h.portal = step(h.portal, o.completed)
        h.portalAt = o.completed
      } else {
        h.portal = undefined
        h.portalAt = undefined
      }
    } else {
      h.offline = o.verdict === 'offline' ? step(h.offline, o.completed) : undefined
      if (o.verdict !== 'online') h.good = undefined
    }
  }
  healthy(id: string, now: number, recovered = false): boolean {
    const h = this.health.get(id)
    return (
      !!h &&
      !(h.portalAt !== undefined && now - h.portalAt <= TTL) &&
      !sustained(h.offline, now, 1, 0) &&
      sustained(h.good, now, recovered ? 5 : 2, recovered ? 120_000 : 10_000)
    )
  }
  freshSuccess(id: string, since: number, now: number): boolean {
    const h = this.health.get(id)
    return (
      !!h?.good &&
      h.good.last >= since &&
      now - h.good.last <= TTL &&
      !(h.portalAt !== undefined && now - h.portalAt <= TTL)
    )
  }
  private failed(id: string, now: number): boolean {
    const h = this.health.get(id)
    return (
      !!h &&
      (sustained(h.bad, now, 3, 30_000) ||
        sustained(h.portal, now, 3, 30_000) ||
        sustained(h.offline, now, 2, 5_000))
    )
  }
  /** Returns an intention once. Caller must verify actual Windows state before completing it. */
  decide(now: number): string | null {
    const s = this.snapshot
    if (!s.preferredId || !s.backupId) return null
    let target: string | null = null
    if (s.phase === 'arming') {
      if (now - this.armedAt >= 120_000) {
        this.pause('ARMING_TIMEOUT')
        return null
      }
      if (this.healthy(s.preferredId, now) && this.healthy(s.backupId, now)) target = s.preferredId
    } else if (
      s.phase === 'preferred' &&
      this.failed(s.preferredId, now) &&
      this.healthy(s.backupId, now)
    )
      target = s.backupId
    else if (
      s.phase === 'backup' &&
      this.healthy(s.preferredId, now) &&
      (this.failed(s.backupId, now) ||
        (now >= s.cooldownUntil && this.healthy(s.preferredId, now, true)))
    )
      target = s.preferredId
    if (!target) return null
    this.transitions = this.transitions.filter((t) => now - t < 600_000)
    if (this.transitions.length >= 3) {
      this.pause('SWITCH_STORM')
      return null
    }
    this.snapshot = { ...s, phase: 'switching', targetId: target, reason: 'VERIFYING_ROUTE' }
    return target
  }
  confirmed(target: string, now: number, changed: boolean): void {
    if (this.snapshot.phase !== 'switching' || this.snapshot.targetId !== target)
      throw Error('STALE_OPERATION')
    if (changed) this.transitions.push(now)
    this.snapshot = {
      ...this.snapshot,
      phase: target === this.snapshot.preferredId ? 'preferred' : 'backup',
      targetId: null,
      cooldownUntil: now + 60_000,
      reason: 'WATCHING'
    }
  }
  /** Count unexpected Windows transitions too; never issue an extra mutation in response. */
  externalTransition(now: number): void {
    this.transitions = this.transitions.filter((t) => now - t < 600_000)
    this.transitions.push(now)
    if (this.transitions.length > 3) this.pause('SWITCH_STORM')
  }
  pause(reason: string): void {
    this.snapshot = { ...this.snapshot, phase: 'paused', reason, targetId: null }
  }
  stopping(): void {
    this.snapshot = { ...this.snapshot, phase: 'stopping', reason: 'RESTORING', targetId: null }
  }
  stopped(ok: boolean): void {
    this.health.clear()
    this.snapshot = {
      ...this.snapshot,
      phase: ok ? 'off' : 'recovery',
      reason: ok ? '' : 'RECOVERY_REQUIRED',
      targetId: null
    }
  }
}
