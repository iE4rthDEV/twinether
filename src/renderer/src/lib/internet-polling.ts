import type { InternetHealth, InternetUpdate, InternetSample } from '../../../shared/backend'
import { startInterfacePolling } from './interface-polling.ts'

export function startInternetPolling(options: {
  sessionId: string
  interfaceIds: readonly string[]
  read: (id: string) => Promise<InternetUpdate>
  publish: (health: InternetHealth) => void
  currentEpoch: () => number
}): () => void {
  return startInterfacePolling<InternetSample>({
    ...options,
    intervalMs: 10_000,
    failure: (id) => ({
      interfaceId: id,
      status: 'unknown',
      reason: 'request_failed',
      httpsLatencyMs: null,
      checkedAt: Date.now(),
      endpoint: 'https://api.ipify.org/',
      scope: 'per_interface',
      routeEpoch: options.currentEpoch()
    })
  })
}
