export interface ProbeSample {
  interfaceId: string
}
export interface ProbeUpdate<T extends ProbeSample> {
  sessionId: string
  endpoint: string
  scope: 'per_interface'
  routeEpoch: number
  samples: T[]
}
export type ProbeHealth<T extends ProbeSample> = T &
  Pick<ProbeUpdate<T>, 'endpoint' | 'scope' | 'routeEpoch'>

export interface PollingOptions<T extends ProbeSample> {
  sessionId: string
  interfaceIds: readonly string[]
  read: (id: string) => Promise<ProbeUpdate<T>>
  publish: (health: ProbeHealth<T>) => void
  currentEpoch: () => number
}

// Both internet and captive checks are independent, bounded, completion-based
// pollers. Rejected IPC is unknown data, never proof that a link is offline.
export function startInterfacePolling<T extends ProbeSample>({
  sessionId,
  interfaceIds,
  read,
  publish,
  currentEpoch,
  failure,
  intervalMs
}: PollingOptions<T> & {
  failure: (id: string) => ProbeHealth<T>
  intervalMs: number
}): () => void {
  let active = true
  let inFlight = 0
  const ready = [...new Set(interfaceIds)]
  const timers = new Set<ReturnType<typeof setTimeout>>()
  async function poll(id: string): Promise<void> {
    try {
      const update = await read(id)
      if (!active || update.routeEpoch < currentEpoch()) return
      const sample = update.samples.find((sample) => sample.interfaceId === id)
      if (update.sessionId !== sessionId || update.scope !== 'per_interface' || !sample)
        throw Error('Probe response does not match interface/session')
      publish({
        ...sample,
        endpoint: update.endpoint,
        scope: update.scope,
        routeEpoch: update.routeEpoch
      })
    } catch {
      if (active) publish(failure(id))
    } finally {
      if (active) {
        const timer = setTimeout(() => {
          timers.delete(timer)
          ready.push(id)
          drain()
        }, intervalMs)
        timers.add(timer)
      }
    }
  }
  function drain(): void {
    while (active && inFlight < 2 && ready.length) {
      const id = ready.shift()!
      inFlight++
      void poll(id).finally(() => {
        inFlight--
        drain()
      })
    }
  }
  drain()
  return () => {
    active = false
    timers.forEach(clearTimeout)
    timers.clear()
    ready.length = 0
  }
}
