import type { NetworkInterface } from '../../../shared/backend'

export const DISCOVERY_INTERVAL_MS = 15_000

export function startInterfaceDiscovery(
  read: () => Promise<NetworkInterface[]>,
  publish: (adapters: NetworkInterface[] | null) => void
): () => void {
  let active = true
  let timer: ReturnType<typeof setTimeout> | undefined
  let hasSnapshot = false

  async function poll(): Promise<void> {
    try {
      const adapters = await read()
      if (active) {
        hasSnapshot = true
        publish(adapters)
      }
    } catch {
      // Keep the last successful snapshot during a temporary background failure.
      if (active && !hasSnapshot) publish(null)
    } finally {
      // Schedule after completion so a slow Agent cannot accumulate requests.
      if (active) timer = setTimeout(() => void poll(), DISCOVERY_INTERVAL_MS)
    }
  }

  void poll()
  return () => {
    active = false
    clearTimeout(timer)
  }
}
