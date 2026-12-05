import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import {
  startInterfaceDiscovery,
  DISCOVERY_INTERVAL_MS
} from '../src/renderer/src/lib/interface-discovery.ts'

const both = [
  { id: 'lan', status: 'connected' },
  { id: 'wifi', status: 'connected' }
]
const unplugged = [{ id: 'lan', status: 'disconnected' }, both[1]]

test('discovery updates the summary and adapter metadata after unplug and reconnect without manual refresh', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const states = [both, unplugged, both]
  const snapshots = []
  let calls = 0
  const stop = startInterfaceDiscovery(
    async () => states[calls++],
    (s) => snapshots.push(s)
  )
  t.after(stop)
  await setImmediate()
  assert.equal(snapshots[0].filter((a) => a.status === 'connected').length, 2)
  t.mock.timers.tick(DISCOVERY_INTERVAL_MS)
  await setImmediate()
  assert.equal(snapshots.at(-1).filter((a) => a.status === 'connected').length, 1)
  assert.equal(snapshots.at(-1)[0].status, 'disconnected')
  t.mock.timers.tick(DISCOVERY_INTERVAL_MS)
  await setImmediate()
  assert.equal(snapshots.at(-1).filter((a) => a.status === 'connected').length, 2)
})

test('a slow discovery never overlaps, and cancellation drops its late result', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let resolveRead
  let calls = 0
  const snapshots = []
  const stop = startInterfaceDiscovery(
    () => {
      calls++
      return new Promise((resolve) => {
        resolveRead = resolve
      })
    },
    (s) => snapshots.push(s)
  )
  t.after(stop)
  t.mock.timers.tick(60_000)
  assert.equal(calls, 1)
  resolveRead(both)
  await setImmediate()
  t.mock.timers.tick(DISCOVERY_INTERVAL_MS - 1)
  assert.equal(calls, 1)
  t.mock.timers.tick(1)
  assert.equal(calls, 2)
  stop()
  resolveRead(unplugged)
  await setImmediate()
  t.mock.timers.tick(60_000)
  assert.equal(calls, 2)
  assert.deepEqual(snapshots, [both])
})

test('a temporary failure keeps the last good metadata and polling recovers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  const snapshots = []
  const stop = startInterfaceDiscovery(
    async () => {
      calls++
      if (calls === 1 || calls === 3) throw Error('Agent unavailable')
      return calls === 2 ? both : unplugged
    },
    (s) => snapshots.push(s)
  )
  t.after(stop)
  await setImmediate()
  assert.deepEqual(snapshots, [null])
  t.mock.timers.tick(DISCOVERY_INTERVAL_MS)
  await setImmediate()
  assert.deepEqual(snapshots, [null, both])
  t.mock.timers.tick(DISCOVERY_INTERVAL_MS)
  await setImmediate()
  assert.deepEqual(snapshots, [null, both])
  t.mock.timers.tick(DISCOVERY_INTERVAL_MS)
  await setImmediate()
  assert.deepEqual(snapshots, [null, both, unplugged])
})

test('manual refresh or unmount cannot publish a stale generation', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let resolveOld
  const snapshots = []
  const stopOld = startInterfaceDiscovery(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve
      }),
    (s) => snapshots.push(s)
  )
  stopOld()
  const stopNew = startInterfaceDiscovery(
    async () => unplugged,
    (s) => snapshots.push(s)
  )
  t.after(stopNew)
  await setImmediate()
  resolveOld(both)
  await setImmediate()
  assert.deepEqual(snapshots, [unplugged])
  stopNew()
  t.mock.timers.tick(60_000)
  await setImmediate()
  assert.deepEqual(snapshots, [unplugged])
})
