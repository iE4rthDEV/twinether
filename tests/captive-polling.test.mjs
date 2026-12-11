import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { startCaptivePolling, CAPTIVE_ENDPOINT } from '../src/renderer/src/lib/captive-polling.ts'

const update = (id, status = 'not_detected', extra = {}) => ({
  sessionId: 'run',
  scope: 'per_interface',
  routeEpoch: 2,
  endpoint: CAPTIVE_ENDPOINT,
  samples: [
    {
      interfaceId: id,
      status,
      reason: 'fixture',
      checkedAt: 1,
      httpStatus: status === 'login_required' ? 302 : 200
    }
  ],
  ...extra
})

test('portal expiry/recovery publishes independently per interface and uses completion plus 30 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const values = [],
    calls = []
  let state = 'not_detected'
  const stop = startCaptivePolling({
    sessionId: 'run',
    interfaceIds: ['lan', 'wifi'],
    currentEpoch: () => 2,
    read: async (id) => {
      calls.push(id)
      return update(id, id === 'wifi' ? state : 'not_detected')
    },
    publish: (value) => values.push(value)
  })
  t.after(stop)
  await setImmediate()
  assert.equal(calls.length, 2)
  state = 'login_required'
  t.mock.timers.tick(29999)
  await setImmediate()
  assert.equal(calls.length, 2)
  t.mock.timers.tick(1)
  await setImmediate()
  assert.equal(values.at(-1).status, 'login_required')
  assert.equal(values.at(-2).status, 'not_detected')
  state = 'not_detected'
  t.mock.timers.tick(30000)
  await setImmediate()
  assert.equal(values.at(-1).status, 'not_detected')
})

test('a silent portal request does not block the other interface or overlap itself', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = [],
    values = []
  let resolve
  const stop = startCaptivePolling({
    sessionId: 'run',
    interfaceIds: ['slow', 'wifi'],
    currentEpoch: () => 2,
    read: (id) => {
      calls.push(id)
      return id === 'slow'
        ? new Promise((r) => {
            resolve = r
          })
        : Promise.resolve(update(id))
    },
    publish: (value) => values.push(value)
  })
  t.after(stop)
  await setImmediate()
  t.mock.timers.tick(30000)
  await setImmediate()
  assert.deepEqual(calls, ['slow', 'wifi', 'wifi'])
  stop()
  resolve(update('slow', 'login_required'))
  await setImmediate()
  assert.ok(values.every((value) => value.interfaceId === 'wifi'))
})

test('IPC errors, foreign sessions and foreign interfaces can only produce Unknown', async (t) => {
  for (const read of [
    async () => {
      throw Error('timeout')
    },
    async (id) => update(id, 'login_required', { sessionId: 'old' }),
    async () => update('foreign', 'login_required')
  ]) {
    const values = []
    const stop = startCaptivePolling({
      sessionId: 'run',
      interfaceIds: ['wifi'],
      currentEpoch: () => 2,
      read,
      publish: (value) => values.push(value)
    })
    t.after(stop)
    await setImmediate()
    stop()
    assert.equal(values.length, 1)
    assert.equal(values[0].status, 'unknown')
    assert.equal(values[0].httpStatus, null)
  }
})

test('old route results are discarded and Stop clears queued retries', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let count = 0
  const values = []
  const stop = startCaptivePolling({
    sessionId: 'run',
    interfaceIds: ['wifi'],
    currentEpoch: () => 3,
    read: async (id) => {
      count++
      return update(id, 'login_required')
    },
    publish: (value) => values.push(value)
  })
  await setImmediate()
  assert.deepEqual(values, [])
  stop()
  t.mock.timers.tick(90000)
  await setImmediate()
  assert.equal(count, 1)
})
