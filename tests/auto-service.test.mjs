import test from 'node:test'
import assert from 'node:assert/strict'
import { AutoFailoverService } from '../src/main/auto-service.ts'
const A = '0664f5de-4572-4b23-81fa-76ad68c37634',
  B = 'ca2d5470-bdbc-49b9-87fa-4f678c0d7c3d'
const settle = async () => {
  for (let n = 0; n < 25; n++) await Promise.resolve()
}
function fixture(t, extra = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0,
    sequence = 0
  let route = {
    available: true,
    winnerId: A,
    pending: { present: false },
    autoPending: { present: false },
    lastResult: null,
    interfaces: [A, B].map((id, i) => ({
      id,
      index: i + 1,
      metric: i ? 50 : 10,
      automatic: false,
      routeMetric: i ? 50 : 10,
      effective: i ? 100 : 20
    }))
  }
  const calls = []
  const helper = {
    onLost: () => {},
    start: async () => {
      route.autoPending.present = true
    },
    request: async (command, target) => {
      calls.push([command, target])
      if (command === 'activate') {
        route.winnerId = target === 'preferred' ? A : B
        return { winnerId: route.winnerId, changed: target !== 'preferred' }
      }
      if (command === 'stop-and-restore') route.autoPending.present = false
      return {}
    },
    close: () => {},
    ...extra.helper
  }
  const service = new AutoFailoverService({
    helper,
    verifyHelper: async () => {},
    routeStatus: async () => structuredClone(route),
    interfaces: async () =>
      [A, B].map((id) => ({ id, isPhysical: true, status: 'connected', ipv4: '192.0.2.2' })),
    monitoring: () => ({ sessionId: 'monitor', interfaceIds: [A, B] }),
    now: () => now,
    ...extra.options
  })
  const record = (id, at, classification = 'success', overrides = {}) => {
    now = at
    service.observe({
      kind: 'internet',
      interfaceId: id,
      sessionId: 'monitor',
      sequence: ++sequence,
      started: at,
      completed: at,
      update: {
        sessionId: 'monitor',
        scope: 'per_interface',
        routeEpoch: 0,
        samples: [
          {
            interfaceId: id,
            status: classification === 'success' ? 'ok' : 'probe_failed',
            sourceIp: '192.0.2.2',
            classification
          }
        ]
      },
      ...overrides
    })
  }
  const advance = async (ms) => {
    now += ms
    t.mock.timers.tick(ms)
    await settle()
  }
  t.after(async () => {
    await service.stop()
  })
  return {
    service,
    helper,
    calls,
    record,
    advance,
    route,
    setNow: (n) => {
      now = n
    }
  }
}
test('opening, verifying fresh post-switch health and stopping owns exactly one Helper session', async (t) => {
  const f = fixture(t)
  await f.service.start(A, B)
  assert.equal(f.service.status().phase, 'arming')
  f.record(A, 0)
  f.record(B, 0)
  await f.advance(5000)
  f.record(A, 10000)
  f.record(B, 10000)
  await f.advance(5000)
  assert.equal(f.service.status().phase, 'switching')
  assert.deepEqual(f.calls, [['activate', 'preferred']])
  f.record(A, 16000)
  await f.advance(250)
  assert.equal(f.service.status().phase, 'preferred')
  assert.deepEqual(f.calls[1], ['confirm', undefined])
  await f.service.stop()
  assert.equal(f.service.status().phase, 'off')
  assert.equal(f.calls.filter(([c]) => c === 'stop-and-restore').length, 1)
})
test('unavailable Monitoring and existing M8 recovery block elevation', async (t) => {
  const f = fixture(t, { options: { monitoring: () => null } })
  await assert.rejects(f.service.start(A, B), /START_MONITORING/)
  assert.equal(f.calls.length, 0)
})
test('missing Auto recovery readback cannot authorize start or claim successful stop', async (t) => {
  const f = fixture(t)
  await f.service.start(A, B)
  delete f.route.autoPending
  await f.service.stop()
  assert.equal(f.service.status().phase, 'recovery')
  assert.equal(f.service.locked, true)
  f.service.recovered(structuredClone(f.route))
  assert.equal(f.service.status().phase, 'recovery')
  f.route.autoPending = { present: false }
})

test('missing Auto pending state blocks Helper startup', async (t) => {
  const f = fixture(t)
  delete f.route.autoPending
  await assert.rejects(f.service.start(A, B), /PENDING_STATE/)
  assert.equal(f.service.status().phase, 'recovery')
  f.route.autoPending = { present: false }
})

test('state pending is checked before Helper startup', async (t) => {
  let starts = 0
  const f = fixture(t, {
    helper: {
      start: async () => {
        starts++
      }
    }
  })
  f.route.pending.present = true
  await assert.rejects(f.service.start(A, B), /PENDING_STATE/)
  assert.equal(starts, 0)
  assert.equal(f.service.status().phase, 'off')
})

for (const code of ['UAC_CANCELLED', 'UAC_TIMEOUT']) {
  test(`${code} plus Helper loss during startup releases ownership and returns Off`, async (t) => {
    let f
    f = fixture(t, {
      helper: {
        start: async () => {
          f.helper.onLost(code)
          throw Error(code)
        }
      }
    })
    await assert.rejects(f.service.start(A, B), new RegExp(code))
    assert.equal(f.service.status().phase, 'off')
    assert.equal(f.service.locked, false)
    assert.equal(
      f.calls.some(([command]) => command === 'activate'),
      false
    )
  })
}
test('Stop cancels a delayed UAC launch before commit instead of waiting for approval', async (t) => {
  let rejectStart
  const f = fixture(t, {
    helper: {
      start: () =>
        new Promise((_resolve, reject) => {
          rejectStart = reject
        }),
      close: () => {
        rejectStart?.(Error('CANCELLED'))
      }
    }
  })
  const opening = assert.rejects(f.service.start(A, B), /CANCELLED/)
  await settle()
  await f.service.stop()
  await opening
  assert.equal(f.service.status().phase, 'off')
  assert.equal(
    f.calls.some(([c]) => c === 'activate'),
    false
  )
})
test('external metric changes pause Auto without writing back over user changes', async (t) => {
  const f = fixture(t)
  await f.service.start(A, B)
  f.route.interfaces[0].metric = 999
  await f.advance(5000)
  assert.equal(f.service.status().phase, 'paused')
  assert.match(f.service.status().reason, /EXTERNAL_CHANGE/)
  assert.equal(
    f.calls.some(([c]) => c === 'activate'),
    false
  )
})
test('failed cleanup keeps Recovery required rather than falsely reporting Off', async (t) => {
  const f = fixture(t, {
    helper: {
      request: async () => {
        throw Error('HELPER_LOST')
      }
    }
  })
  await f.service.start(A, B)
  await f.service.stop()
  assert.equal(f.service.status().phase, 'recovery')
})
