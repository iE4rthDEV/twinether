import type { CaptivePortalSample } from '../../../shared/backend'
import { startInterfacePolling, type PollingOptions } from './interface-polling.ts'

export const CAPTIVE_ENDPOINT = 'http://www.msftconnecttest.com/connecttest.txt'
export function startCaptivePolling(options: PollingOptions<CaptivePortalSample>): () => void {
  return startInterfacePolling<CaptivePortalSample>({
    ...options,
    intervalMs: 30_000,
    failure: (id) => ({
      interfaceId: id,
      status: 'unknown',
      reason: 'request_failed',
      httpStatus: null,
      checkedAt: Date.now(),
      endpoint: CAPTIVE_ENDPOINT,
      scope: 'per_interface',
      routeEpoch: options.currentEpoch()
    })
  })
}
