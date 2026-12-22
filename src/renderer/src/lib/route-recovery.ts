import type { AutoFailoverStatus, RouteStatus } from '../../../shared/backend'

export type RouteRecovery = 'none' | 'recoverable' | 'invalid'

/**
 * Tells real recovery apart from normal operation. `present` alone is not enough:
 * `pending` stays present after every successful manual switch, and `autoPending`
 * stays present for as long as Auto runs.
 */
export function routeRecovery(
  route: RouteStatus | null,
  auto: { available: boolean; status: Pick<AutoFailoverStatus, 'phase'> }
): RouteRecovery {
  const { pending, autoPending } = route?.available
    ? route
    : { pending: undefined, autoPending: undefined }
  // Saved values that cannot be validated must never be guessed or restored.
  if (
    (pending?.present && pending.valid !== true) ||
    (autoPending?.present && autoPending.valid !== true)
  )
    return 'invalid'
  if (auto.available && auto.status.phase === 'recovery') return 'recoverable'
  const autoIsRunning = auto.available && auto.status.phase !== 'off'
  return autoPending?.present && !autoIsRunning ? 'recoverable' : 'none'
}
