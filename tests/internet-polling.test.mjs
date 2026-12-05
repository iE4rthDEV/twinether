import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { startInternetPolling } from '../src/renderer/src/lib/internet-polling.ts'

const update = (id, overrides = {}) => ({
  sessionId: 'session',
  endpoint: 'https://api.ipify.org/',
  scope: 'per_interface',
  routeEpoch: 5,
  samples: [
    { interfaceId: id, status: 'ok', reason: 'interface_bound', httpsLatencyMs: 20, checkedAt: 1 }
  ],
  ...overrides
})

test('a stalled interface does not block healthy interfaces and requests stay bounded', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let resolveSlow
  let running = 0
  let peak = 0
  const calls = []
  const results = []
  const stop = startInternetPolling({
    sessionId: 'session',
    interfaceIds: ['slow', 'lan', 'third', 'lan'],
    currentEpoch: () => 5,
    read: (id) => {
      calls.push(id)
      running++
      peak = Math.max(peak, running)
      const result =
        id === 'slow'
          ? new Promise((resolve) => {
              resolveSlow = resolve
            })
          : Promise.resolve(update(id))
      return result.finally(() => {
        running--
      })
    },
    publish: (h) => results.push(h)
  })
  t.after(stop)
  await setImmediate()
  assert.deepEqual(calls, ['slow', 'lan', 'third'])
  assert.deepEqual(
    results.map((h) => h.interfaceId),
    ['lan', 'third']
  )
  assert.equal(peak, 2)
  t.mock.timers.tick(10_000)
  await setImmediate()
  assert.equal(calls.filter((id) => id === 'slow').length, 1)
  assert.equal(calls.filter((id) => id === 'lan').length, 2)
  assert.equal(peak, 2)
  stop()
  resolveSlow(update('slow'))
  await setImmediate()
  assert.ok(results.every((h) => h.interfaceId !== 'slow'))
})

test('request failure is isolated to its interface and both interfaces keep polling', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const results = {}
  let failures = 0
  const stop = startInternetPolling({
    sessionId: 'session',
    interfaceIds: ['bad', 'good'],
    currentEpoch: () => 5,
    read: async (id) => {
      if (id === 'bad') {
        failures++
        throw Error('timeout')
      }
      return update(id)
    },
    publish: (h) => {
      results[h.interfaceId] = h
    }
  })
  t.after(stop)
  await setImmediate()
  assert.equal(results.bad.status, 'unknown')
  assert.equal(results.bad.httpsLatencyMs, null)
  assert.equal(results.good.status, 'ok')
  t.mock.timers.tick(10_000)
  await setImmediate()
  assert.equal(failures, 2)
  assert.equal(results.good.status, 'ok')
})

test('old route epochs are discarded but do not permanently stop polling', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  const results = []
  const stop = startInternetPolling({
    sessionId: 'session',
    interfaceIds: ['lan'],
    currentEpoch: () => 5,
    read: async (id) => update(id, { routeEpoch: ++calls === 1 ? 4 : 5 }),
    publish: (h) => results.push(h)
  })
  t.after(stop)
  await setImmediate()
  assert.equal(results.length, 0)
  t.mock.timers.tick(10_000)
  await setImmediate()
  assert.equal(calls, 2)
  assert.equal(results[0].status, 'ok')
})

test('foreign session or interface results can never claim Internet OK for the requested interface', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let calls = 0
  const results = []
  const stop = startInternetPolling({
    sessionId: 'session',
    interfaceIds: ['lan'],
    currentEpoch: () => 5,
    read: async (id) => (++calls === 1 ? update(id, { sessionId: 'old-session' }) : update('wifi')),
    publish: (h) => results.push(h)
  })
  t.after(stop)
  await setImmediate()
  t.mock.timers.tick(10_000)
  await setImmediate()
  assert.equal(results.length, 2)
  assert.ok(
    results.every(
      (h) => h.interfaceId === 'lan' && h.status === 'unknown' && h.httpsLatencyMs === null
    )
  )
})

test('Stop clears queued work and late replies cannot cross into a new session', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = []
  const results = []
  const stopOld = startInternetPolling({
    sessionId: 'session',
    interfaceIds: ['lan', 'wifi', 'queued'],
    currentEpoch: () => 5,
    read: (id) => new Promise((resolve) => pending.push({ id, resolve })),
    publish: (h) => results.push(h)
  })
  stopOld()
  const stopNew = startInternetPolling({
    sessionId: 'new-session',
    interfaceIds: ['lan'],
    currentEpoch: () => 5,
    read: async (id) => update(id, { sessionId: 'new-session' }),
    publish: (h) => results.push(h)
  })
  await setImmediate()
  for (const p of pending) p.resolve(update(p.id))
  await setImmediate()
  assert.equal(pending.length, 2)
  assert.deepEqual(
    results.map((h) => h.interfaceId),
    ['lan']
  )
  stopNew()
  t.mock.timers.tick(60_000)
  await setImmediate()
  assert.equal(results.length, 1)
})
