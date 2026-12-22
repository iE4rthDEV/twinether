import type { CaptivePortalHealth } from '../../../shared/backend'
import { startCaptivePolling } from '../lib/captive-polling'
import { useProbeHealth } from './use-probe-health'

export function useCaptivePortal(
  ids: string[],
  sessionId: string | null
): Record<string, CaptivePortalHealth> {
  return useProbeHealth(ids, sessionId, startCaptivePolling, window.backend.getCaptivePortal)
}
