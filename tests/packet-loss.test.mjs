import assert from 'node:assert/strict'
import test from 'node:test'
import { PacketLossWindow } from '../src/renderer/src/lib/packet-loss.ts'

const health = (checkedAt, status = 'reachable', extra = {}) => ({
  interfaceId: 'lan',
  sourceIp: '192.0.2.2',
  gateway: '192.0.2.1',
  checkedAt,
  status,
  ...extra
})

test('gateway loss needs ten real probes; two failures out of ten is 20 percent', () => {
  const window = new PacketLossWindow()
  for (let n = 1; n <= 9; n++) {
    assert.equal(
      window.record(health(n * 5000, n <= 2 ? 'no_reply' : 'reachable'), n * 5000).percent,
      null
    )
  }
  assert.deepEqual(window.record(health(50000), 50000), {
    percent: 20,
    sent: 10,
    failed: 2,
    minimum: 10,
    windowMs: 120000,
    target: '192.0.2.1'
  })
})

test('duplicates, out-of-order replies and local errors cannot inflate the probe count', () => {
  const window = new PacketLossWindow()
  window.record(health(10000), 10000)
  window.record(health(10000, 'no_reply'), 10000)
  window.record(health(9000), 10000)
  for (const status of ['unknown', 'error', 'unsupported', 'no_gateway', 'no_ipv4']) {
    const result = window.record(health(11000, status), 11000)
    assert.equal(result.percent, null)
    assert.equal(result.sent, 1)
  }
})

test('window expires by time, unavailable data is Unknown and stale success never looks like 0 percent', () => {
  const window = new PacketLossWindow()
  let last
  for (let n = 1; n <= 12; n++) last = window.record(health(n * 5000), n * 5000)
  assert.equal(last.percent, 0)
  assert.equal(window.record(health(60000), 80000).percent, null)
  assert.equal(window.record(health(60000), 185000).sent, 0)
})

test('source/gateway changes and disconnect reset the window; another interface cannot contaminate it', () => {
  const window = new PacketLossWindow()
  for (let n = 1; n <= 10; n++) window.record(health(n * 5000), n * 5000)
  assert.equal(window.record(health(55000, 'reachable', { interfaceId: 'wifi' }), 55000).sent, 1)
  assert.equal(window.record(health(60000, 'reachable', { gateway: '192.0.2.254' }), 60000).sent, 1)
  assert.equal(window.record(health(65000, 'disconnected'), 65000).sent, 0)
  assert.equal(window.record(health(70000, 'reachable'), 70000).sent, 1)
})

test('memory stays bounded even if a caller submits probes more often than the normal cadence', () => {
  const window = new PacketLossWindow()
  let result
  for (let n = 1; n <= 10000; n++) result = window.record(health(n), n)
  assert.equal(result.sent, 24)
  assert.equal(result.percent, 0)
})

// Two slow gateways and DNS share the local worker; sampling is slower than 5s.
test('sustained loss is measurable even when both adapters slow each gateway cadence to eight seconds', () => {
  const window = new PacketLossWindow()
  let result
  for (let n = 1; n <= 10; n++) result = window.record(health(n * 8000, 'no_reply'), n * 8000)
  assert.equal(result.sent, 10)
  assert.equal(result.failed, 10)
  assert.equal(result.percent, 100)
})
