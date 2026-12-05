import type { InternetHealth, InternetUpdate } from '../../../shared/backend'

const INTERVAL_MS = 10_000
const CONCURRENCY = 2

// The backend boundary is injectable so scheduling/session behavior can be tested
// without a browser, live ISP, or mocks of React and internal collaborators.
export function startInternetPolling({
  sessionId,
  interfaceIds,
  read,
  publish,
  currentEpoch
}: {
  sessionId: string
  interfaceIds: readonly string[]
  read: (id: string) => Promise<InternetUpdate>
  publish: (health: InternetHealth) => void
  currentEpoch: () => number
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
        throw new Error('Internet response does not match the requested interface/session')
      publish({
        ...sample,
        endpoint: update.endpoint,
        scope: update.scope,
        routeEpoch: update.routeEpoch
      })
    } catch {
      if (active)
        publish({
          interfaceId: id,
          status: 'unknown',
          reason: 'request_failed',
          httpsLatencyMs: null,
          checkedAt: Date.now(),
          endpoint: 'https://api.ipify.org/',
          scope: 'per_interface',
          routeEpoch: currentEpoch()
        })
    } finally {
      if (active) {
        const timer = setTimeout(() => {
          timers.delete(timer)
          ready.push(id)
          drain()
        }, INTERVAL_MS)
        timers.add(timer)
      }
    }
  }

  function drain(): void {
    while (active && inFlight < CONCURRENCY && ready.length) {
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
