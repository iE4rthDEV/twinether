import test from 'node:test'
import assert from 'node:assert/strict'
import { AutoFailoverPolicy } from '../src/main/auto-failover.ts'

function fixture() {
  const policy = new AutoFailoverPolicy()
  policy.arm('a', 'b', 0)
  let sequence = 0
  const observe = (id, at, verdict = 'success', options = {}) =>
    policy.observe(
      {
        id,
        sequence: ++sequence,
        started: at,
        completed: at,
        generation: '1:192.0.2.2',
        signal: 'internet',
        verdict,
        ...options
      },
      at
    )
  const ready = (at = 0) => {
    observe('a', at)
    observe('b', at)
    observe('a', at + 10000)
    observe('b', at + 10000)
    assert.equal(policy.decide(at + 10000), 'a')
    policy.confirmed('a', at + 10000, false)
  }
  return { policy, observe, ready }
}
test('arming waits for both interfaces and at least two distinct successes', () => {
  const { policy, observe } = fixture()
  observe('a', 0)
  observe('a', 10000)
  observe('b', 10000)
  assert.equal(policy.decide(10000), null)
  observe('b', 20000)
  assert.equal(policy.decide(20000), 'a')
  assert.equal(policy.decide(20001), null, 'no duplicate intention while switching')
})
test('transient loss never switches; sustained outage requires a healthy backup', () => {
  const { policy, observe, ready } = fixture()
  ready()
  observe('a', 20000, 'network_failure')
  observe('b', 20000)
  assert.equal(policy.decide(20000), null)
  observe('a', 35000, 'network_failure')
  observe('b', 35000)
  assert.equal(policy.decide(35000), null)
  observe('a', 50000, 'network_failure')
  observe('b', 50000)
  assert.equal(policy.decide(50000), 'b')
})
test('unknown, local error, duplicate IDs and stale data never count as outage', () => {
  for (const verdict of ['unknown', 'local_error', 'unsupported']) {
    const { policy, observe, ready } = fixture()
    ready()
    observe('a', 20000, 'network_failure')
    observe('a', 35000, verdict)
    observe('a', 50000, 'network_failure')
    observe('b', 50000)
    assert.equal(policy.decide(50000), null)
  }
  const { policy, observe, ready } = fixture()
  ready()
  observe('a', 20000, 'network_failure', { sequence: 100 })
  observe('a', 35000, 'network_failure', { sequence: 100 })
  observe('a', 50000, 'network_failure', { sequence: 100 })
  observe('a', 50000, 'network_failure', { sequence: 101, started: 0 })
  observe('b', 50000)
  assert.equal(policy.decide(50000), null)
})
test('both interfaces down and expired standby evidence do not cause blind switching', () => {
  const { policy, observe, ready } = fixture()
  ready()
  for (const at of [20000, 35000, 50000]) {
    observe('a', at, 'network_failure')
    observe('b', at, 'network_failure')
  }
  assert.equal(policy.decide(50000), null)
  const other = fixture()
  other.ready()
  for (const at of [60000, 75000, 90000]) other.observe('a', at, 'network_failure')
  assert.equal(other.policy.decide(90000), null)
})
test('physical link loss needs two fresh observations and a ready backup', () => {
  const { policy, observe, ready } = fixture()
  ready()
  observe('a', 20000, 'offline', { signal: 'link' })
  observe('b', 20000)
  assert.equal(policy.decide(20000), null)
  observe('a', 25000, 'offline', { signal: 'link' })
  assert.equal(policy.decide(25000), 'b')
})
test('portal login blocks target even while HTTPS succeeds and can trigger sustained failover', () => {
  const { policy, observe, ready } = fixture()
  ready()
  for (const at of [20000, 35000, 50000]) {
    observe('a', at)
    observe('a', at, 'login_required', { signal: 'portal' })
    observe('b', at)
  }
  assert.equal(policy.healthy('a', 50000), false)
  assert.equal(policy.decide(50000), 'b')
})
test('failback requires 120 seconds of uninterrupted recovery, not just cooldown', () => {
  const { policy, observe, ready } = fixture()
  ready()
  for (const at of [20000, 35000, 50000]) {
    observe('a', at, 'network_failure')
    observe('b', at)
  }
  assert.equal(policy.decide(50000), 'b')
  policy.confirmed('b', 50000, true)
  for (let at = 60000; at < 180000; at += 10000) {
    observe('a', at)
    observe('b', at)
    assert.equal(policy.decide(at), null)
  }
  observe('a', 180000)
  observe('b', 180000)
  assert.equal(policy.decide(180000), 'a')
})
test('backup failure allows emergency return during cooldown but only to a healthy preferred', () => {
  const { policy, observe, ready } = fixture()
  ready()
  for (const at of [20000, 35000, 50000]) {
    observe('a', at, 'network_failure')
    observe('b', at)
  }
  assert.equal(policy.decide(50000), 'b')
  policy.confirmed('b', 50000, true)
  for (const at of [60000, 75000, 90000]) {
    observe('a', at)
    observe('b', at, 'network_failure')
  }
  assert.equal(policy.decide(90000), 'a')
})
test('invalidation discards old epoch/source evidence; arming has a bounded deadline', () => {
  const { policy, observe } = fixture()
  observe('a', 0)
  observe('b', 0)
  policy.invalidate(20000)
  observe('a', 30000, 'success', { started: 10000 })
  observe('b', 30000, 'success', { started: 10000 })
  assert.equal(policy.decide(30000), null)
  assert.equal(policy.decide(120000), null)
  assert.equal(policy.snapshot.reason, 'ARMING_TIMEOUT')
})
test('external route flapping pauses on fourth transition and cleanup is still allowed', () => {
  const { policy, ready } = fixture()
  ready()
  for (const at of [20000, 30000, 40000, 50000]) policy.externalTransition(at)
  assert.equal(policy.snapshot.phase, 'paused')
  assert.equal(policy.snapshot.reason, 'SWITCH_STORM')
  policy.stopping()
  policy.stopped(true)
  assert.equal(policy.snapshot.phase, 'off')
})
