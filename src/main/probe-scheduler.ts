import type { CaptivePortalUpdate, InternetUpdate } from '../shared/backend'

export type ProbeKind = 'internet' | 'portal'
export interface ProbeRecord {
  kind: ProbeKind
  interfaceId: string
  sessionId: string
  started: number
  completed: number
  sequence: number
  update: InternetUpdate | CaptivePortalUpdate | null
}
interface Job {
  kind: ProbeKind
  id: string
  generation: number
}
/** Main-owned, completion-based polling. Renderer reads the same cache; it never adds IO. */
export class ProbeScheduler {
  private generation = 0
  private sessionId: string | null = null
  private ids: string[] = []
  private sequence = 0
  private epoch = 0
  private active = { internet: 0, portal: 0 }
  private queue: Job[] = []
  private cache = new Map<string, ProbeRecord>()
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private waiters = new Map<
    string,
    { resolve: (r: ProbeRecord) => void; reject: (e: Error) => void }[]
  >()
  onRecord: (record: ProbeRecord) => void = () => {}
  private read: (kind: ProbeKind, session: string, id: string) => Promise<unknown>
  private now: () => number
  constructor(
    read: (kind: ProbeKind, session: string, id: string) => Promise<unknown>,
    now = () => performance.now()
  ) {
    this.read = read
    this.now = now
  }
  start(session: string, ids: string[]): void {
    this.stop()
    this.sessionId = session
    this.ids = [...new Set(ids)]
    this.epoch = 0
    this.enqueueAll()
  }
  stop(): void {
    this.generation++
    this.sessionId = null
    this.ids = []
    this.queue = []
    for (const t of this.timers) clearTimeout(t)
    this.timers.clear()
    this.cache.clear()
    for (const list of this.waiters.values())
      for (const w of list) w.reject(Error('Monitoring stopped'))
    this.waiters.clear()
  }
  routeChanged(session: string, epoch: number): void {
    if (session !== this.sessionId || epoch <= this.epoch) return
    this.epoch = epoch
    this.generation++
    this.queue = []
    for (const t of this.timers) clearTimeout(t)
    this.timers.clear()
    this.cache.clear()
    this.enqueueAll()
  }
  private enqueueAll(): void {
    for (const id of this.ids)
      for (const kind of ['internet', 'portal'] as const)
        this.queue.push({ kind, id, generation: this.generation })
    this.drain()
  }
  async get(
    kind: ProbeKind,
    session: string,
    id: string
  ): Promise<InternetUpdate | CaptivePortalUpdate> {
    if (session !== this.sessionId || !this.ids.includes(id))
      throw Error('Monitoring session mismatch')
    const key = `${kind}:${id}`
    const cached = this.cache.get(key)
    const record =
      cached ??
      (await new Promise<ProbeRecord>((resolve, reject) => {
        const list = this.waiters.get(key) ?? []
        if (list.length >= 8) {
          reject(Error('Probe wait queue full'))
          return
        }
        list.push({ resolve, reject })
        this.waiters.set(key, list)
      }))
    if (!record.update || this.now() - record.completed > 45_000) throw Error('Probe unavailable')
    return record.update
  }
  private drain(): void {
    for (const kind of ['internet', 'portal'] as const) {
      while (this.active[kind] < 2) {
        const index = this.queue.findIndex((j) => j.kind === kind)
        if (index < 0 || !this.sessionId) break
        const [job] = this.queue.splice(index, 1)
        this.active[kind]++
        void this.run(job, this.sessionId).finally(() => {
          this.active[kind]--
          this.drain()
        })
      }
    }
  }
  private async run(job: Job, session: string): Promise<void> {
    const started = this.now(),
      sequence = ++this.sequence
    let update: ProbeRecord['update'] = null
    try {
      const result = (await this.read(job.kind, session, job.id)) as ProbeRecord['update']
      if (
        result?.sessionId === session &&
        result.scope === 'per_interface' &&
        result.routeEpoch >= this.epoch &&
        Array.isArray(result.samples) &&
        result.samples.some((s) => s.interfaceId === job.id)
      )
        update = result
    } catch {
      /* Local errors produce Unknown records, never failed packets. */
    }
    if (job.generation !== this.generation || session !== this.sessionId) return
    const record: ProbeRecord = {
      kind: job.kind,
      interfaceId: job.id,
      sessionId: session,
      started,
      completed: this.now(),
      sequence,
      update
    }
    const key = `${job.kind}:${job.id}`
    this.cache.set(key, record)
    for (const w of this.waiters.get(key) ?? []) w.resolve(record)
    this.waiters.delete(key)
    this.onRecord(record)
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      if (job.generation !== this.generation || session !== this.sessionId) return
      this.queue.push(job)
      this.drain()
    }, 10_000)
    this.timers.add(timer)
  }
}
