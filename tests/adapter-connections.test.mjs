import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeAdapterConnections } from '../src/renderer/src/lib/adapter-connections.ts'

const lan = { id: 'lan', type: 'ethernet', isPhysical: true, status: 'connected' }
const wifi = { id: 'wifi', type: 'wifi', isPhysical: true, status: 'disconnected' }

test('disconnected Wi-Fi removed from selection does not remain in the summary denominator', () => {
  assert.deepEqual(summarizeAdapterConnections([lan, wifi], ['lan']), {
    connected: 1,
    total: 1,
    disconnectedSelected: 0
  })
})

test('a selected but disconnected adapter remains in the denominator', () => {
  assert.deepEqual(summarizeAdapterConnections([lan, wifi], ['lan', 'wifi']), {
    connected: 1,
    total: 2,
    disconnectedSelected: 1
  })
})

test('all connected physical adapters count even when not selected for monitoring', () => {
  assert.deepEqual(summarizeAdapterConnections([lan, { ...wifi, status: 'connected' }], []), {
    connected: 2,
    total: 2,
    disconnectedSelected: 0
  })
})

test('no connected or selected adapters produces zero rather than counting installed hardware', () => {
  assert.deepEqual(summarizeAdapterConnections([{ ...lan, status: 'disconnected' }, wifi], []), {
    connected: 0,
    total: 0,
    disconnectedSelected: 0
  })
})

test('all offline adapters count only when selected', () => {
  const adapters = [{ ...lan, status: 'disconnected' }, wifi]
  assert.deepEqual(summarizeAdapterConnections(adapters, ['wifi']), {
    connected: 0,
    total: 1,
    disconnectedSelected: 1
  })
  assert.deepEqual(summarizeAdapterConnections(adapters, ['lan', 'wifi']), {
    connected: 0,
    total: 2,
    disconnectedSelected: 2
  })
})

test('disabled or unknown selected adapters are never treated as connected', () => {
  assert.deepEqual(
    summarizeAdapterConnections(
      [
        { ...lan, status: 'disabled' },
        { ...wifi, status: 'unknown' }
      ],
      ['lan', 'wifi']
    ),
    {
      connected: 0,
      total: 2,
      disconnectedSelected: 2
    }
  )
})

test('virtual adapters, missing IDs and duplicate selections do not inflate the physical summary', () => {
  const virtual = { ...lan, id: 'virtual', isPhysical: false }
  const system = { ...lan, id: 'system', type: 'other' }
  assert.deepEqual(
    summarizeAdapterConnections(
      [lan, wifi, virtual, system],
      ['wifi', 'wifi', 'virtual', 'system', 'missing']
    ),
    {
      connected: 1,
      total: 2,
      disconnectedSelected: 1
    }
  )
})
