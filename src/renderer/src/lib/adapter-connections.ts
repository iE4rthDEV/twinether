import type { NetworkInterface } from '../../../shared/backend'

type Adapter = Pick<NetworkInterface, 'id' | 'status' | 'isPhysical' | 'type'>

export function summarizeAdapterConnections(
  adapters: readonly Adapter[],
  selectedIds: readonly string[]
): { connected: number; total: number; disconnectedSelected: number } {
  const physical = adapters.filter((adapter) => adapter.isPhysical && adapter.type !== 'other')
  const connected = physical.filter((adapter) => adapter.status === 'connected').length
  const selected = new Set(selectedIds)
  const disconnectedSelected = physical.filter(
    (adapter) => adapter.status !== 'connected' && selected.has(adapter.id)
  ).length
  return { connected, total: connected + disconnectedSelected, disconnectedSelected }
}
