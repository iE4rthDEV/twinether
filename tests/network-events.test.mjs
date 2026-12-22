import assert from 'node:assert/strict'
import test from 'node:test'
import { NetworkEventLog, EVENT_LOG_LIMIT } from '../src/renderer/src/lib/network-events.ts'

const adapter = (id = 'lan', overrides = {}) => ({
  id,
  name: id === 'lan' ? 'Ethernet' : 'Wi-Fi',
  ipv4: '192.0.2.2',
  gateway: '192.0.2.1',
  status: 'connected',
  ...overrides
})
const gateway = (status, checkedAt, overrides = {}) => ({
  interfaceId: 'lan',
  sourceIp: '192.0.2.2',
  gateway: '192.0.2.1',
  status,
  checkedAt,
  ...overrides
})
const internet = (status, checkedAt, overrides = {}) => ({
  interfaceId: 'lan',
  status,
  checkedAt,
  endpoint: 'https://example.test/',
  classification: status === 'ok' ? 'success' : 'network_failure',
  ...overrides
})
function setup(ids = ['lan']) {
  const log = new NetworkEventLog()
  log.start('run', ids, 100)
  const observe = (overrides = {}) =>
    log.observe({
      sessionId: 'run',
      adapters: ids.map((id) => adapter(id)),
      samples: [],
      gateways: {},
      internet: {},
      observedAt: 100,
      ...overrides
    })
  return { log, observe }
}
const types = (log) => log.snapshot().map((event) => event.type)

test('first observations are baselines and repeated healthy or failed checks do not spam events', () => {
  const { log, observe } = setup()
  observe({ gateways: { lan: gateway('reachable', 101) }, internet: { lan: internet('ok', 101) } })
  for (let n = 102; n < 120; n++) {
    observe({
      observedAt: n,
      gateways: { lan: gateway('reachable', n) },
      internet: { lan: internet('ok', n) }
    })
  }
  assert.deepEqual(types(log), [])
  observe({
    gateways: { lan: gateway('no_reply', 120) },
    internet: { lan: internet('timeout', 120) }
  })
  observe({
    gateways: { lan: gateway('no_reply', 121) },
    internet: { lan: internet('probe_failed', 121) }
  })
  observe({ gateways: { lan: gateway('reachable', 122) }, internet: { lan: internet('ok', 122) } })
  assert.deepEqual(types(log), [
    'gateway_lost',
    'internet_lost',
    'gateway_restored',
    'internet_restored'
  ])
  assert.match(log.snapshot()[1].message, /ตรวจ Internet ไม่ผ่าน/)
  assert.equal(log.snapshot()[1].detail, 'https://example.test/')
})

test('a local or unclassified Internet failure is not logged as an outage', () => {
  const { log, observe } = setup()
  observe({ internet: { lan: internet('ok', 101) } })
  const others = ['local_error', 'unknown', 'unsupported', undefined]
  for (const [index, classification] of others.entries())
    for (const [step, status] of ['timeout', 'probe_failed'].entries())
      observe({ internet: { lan: internet(status, 102 + index * 2 + step, { classification }) } })
  assert.deepEqual(types(log), [])
  observe({ internet: { lan: internet('timeout', 120) } })
  assert.deepEqual(types(log), ['internet_lost'])
})

test('unknown, unsupported and IPC errors are not outages; last definitive health survives unknown', () => {
  const { log, observe } = setup()
  observe({ gateways: { lan: gateway('reachable', 101) }, internet: { lan: internet('ok', 101) } })
  for (const [index, status] of [
    'unknown',
    'error',
    'unsupported',
    'no_gateway',
    'no_ipv4'
  ].entries()) {
    observe({
      gateways: { lan: gateway(status, 102 + index) },
      internet: { lan: internet('unknown', 102 + index) }
    })
  }
  assert.deepEqual(types(log), [])
  observe({
    gateways: { lan: gateway('unreachable', 110) },
    internet: { lan: internet('probe_failed', 110) }
  })
  assert.deepEqual(types(log), ['gateway_lost', 'internet_lost'])
})

test('fresh traffic beats stale discovery and unplug emits only a link event, with no health cascade', () => {
  const { log, observe } = setup(['lan', 'wifi'])
  observe({ gateways: { lan: gateway('reachable', 101) }, internet: { lan: internet('ok', 101) } })
  observe({
    observedAt: 120,
    samples: [
      { interfaceId: 'lan', state: 'offline' },
      { interfaceId: 'wifi', state: 'live' }
    ],
    gateways: { lan: gateway('no_reply', 120) },
    internet: { lan: internet('timeout', 120) }
  })
  assert.deepEqual(types(log), ['disconnected'])
  assert.equal(log.snapshot()[0].interfaceId, 'lan')
  assert.equal(log.snapshot()[0].interfaceName, 'Ethernet')
  observe({
    observedAt: 130,
    adapters: [adapter('lan', { status: 'disconnected' }), adapter('wifi')],
    samples: [{ interfaceId: 'lan', state: 'live' }]
  })
  assert.deepEqual(types(log), ['disconnected', 'connected'])
  assert.equal(log.snapshot()[1].timestamp, new Date(130).toISOString())
})

test('reconnection and source changes discard cached probe results and rebaseline health', () => {
  const { log, observe } = setup()
  observe({ gateways: { lan: gateway('reachable', 101) }, internet: { lan: internet('ok', 101) } })
  observe({ observedAt: 110, samples: [{ interfaceId: 'lan', state: 'offline' }] })
  observe({
    observedAt: 120,
    samples: [{ interfaceId: 'lan', state: 'live' }],
    gateways: { lan: gateway('no_reply', 105) },
    internet: { lan: internet('timeout', 105) }
  })
  observe({
    observedAt: 130,
    gateways: { lan: gateway('reachable', 130) },
    internet: { lan: internet('ok', 130) }
  })
  observe({
    observedAt: 140,
    adapters: [adapter('lan', { ipv4: '192.0.2.3' })],
    gateways: { lan: gateway('no_reply', 141) },
    internet: { lan: internet('timeout', 135) }
  })
  assert.deepEqual(types(log), ['disconnected', 'connected'])
})

test('out-of-order and duplicate health responses never manufacture losses or restorations', () => {
  const { log, observe } = setup()
  observe({ internet: { lan: internet('ok', 101) } })
  observe({ internet: { lan: internet('timeout', 120) } })
  observe({ internet: { lan: internet('ok', 110) } })
  observe({ internet: { lan: internet('ok', 120) } })
  assert.deepEqual(types(log), ['internet_lost'])
  observe({ internet: { lan: internet('ok', 121) } })
  assert.deepEqual(types(log), ['internet_lost', 'internet_restored'])
})

test('interfaces are independent and unselected interfaces never generate events', () => {
  const { log, observe } = setup(['lan', 'wifi'])
  observe({
    internet: { lan: internet('ok', 101), wifi: internet('ok', 101, { interfaceId: 'wifi' }) }
  })
  observe({
    adapters: [adapter('extra', { status: 'disconnected' }), adapter('lan'), adapter('wifi')],
    internet: { lan: internet('ok', 120), wifi: internet('timeout', 120, { interfaceId: 'wifi' }) }
  })
  assert.deepEqual(types(log), ['internet_lost'])
  assert.equal(log.snapshot()[0].interfaceId, 'wifi')
})

test('stop freezes history, next successful session clears it, and old-session data is ignored', () => {
  const { log, observe } = setup()
  observe()
  observe({ samples: [{ interfaceId: 'lan', state: 'offline' }], observedAt: 110 })
  const saved = log.snapshot()
  log.stop()
  assert.equal(observe({ observedAt: 120 }), false)
  assert.equal(log.snapshot(), saved)
  log.start('next', ['lan'], 200)
  assert.equal(observe(), false)
  assert.deepEqual(types(log), [])
  observe({ sessionId: 'next', internet: { lan: internet('ok', 101) }, observedAt: 201 })
  observe({ sessionId: 'next', internet: { lan: internet('timeout', 202) }, observedAt: 202 })
  assert.deepEqual(types(log), [])
})

test('only the newest 500 events survive thousands of transitions, with stable unique identities', () => {
  const { log, observe } = setup()
  observe()
  for (let n = 1; n <= 2000; n++) {
    observe({
      observedAt: 100 + n,
      samples: [{ interfaceId: 'lan', state: n % 2 ? 'offline' : 'live' }]
    })
  }
  const entries = log.snapshot()
  assert.equal(entries.length, EVENT_LOG_LIMIT)
  assert.equal(entries[0].id, 'run:1501')
  assert.equal(entries.at(-1).id, 'run:2000')
  assert.equal(new Set(entries.map((entry) => entry.id)).size, EVENT_LOG_LIMIT)
})

test('sampling and unavailable traffic, missing adapters and failed discovery are not disconnects', () => {
  const { log, observe } = setup()
  observe()
  for (const state of ['sampling', 'unavailable']) {
    observe({ adapters: [], samples: [{ interfaceId: 'lan', state }] })
  }
  observe({ adapters: [] })
  assert.deepEqual(types(log), [])
})

test('two simulated days of minute-by-minute outages retain only 500 recent events', () => {
  const { log, observe } = setup()
  observe()
  for (let minute = 1; minute <= 48 * 60; minute++) {
    observe({
      observedAt: 100 + minute * 60000,
      samples: [{ interfaceId: 'lan', state: minute % 2 ? 'offline' : 'live' }]
    })
  }
  assert.equal(log.snapshot().length, 500)
  assert.equal(log.snapshot().at(-1).timestamp, new Date(100 + 48 * 60 * 60000).toISOString())
})
