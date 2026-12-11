import type { InternetHealth } from '../../../shared/backend'
import { startInternetPolling } from '../lib/internet-polling'
import { useProbeHealth } from './use-probe-health'

export function useInternetHealth(
  ids: string[],
  sessionId: string | null
): Record<string, InternetHealth> {
  return useProbeHealth(ids, sessionId, startInternetPolling, window.backend.getInternetHealth)
}
