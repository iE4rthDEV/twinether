import assert from 'node:assert/strict'
import test from 'node:test'
import { routeRecovery } from '../src/renderer/src/lib/route-recovery.ts'

const none = { present: false }
const valid = { present: true, valid: true }
const invalid = { present: true, valid: false }
const route = (pending = none, autoPending = none) => ({ available: true, pending, autoPending })
const auto = (phase = 'off', available = true) => ({ available, status: { phase } })

test('normal operation does not ask for recovery', () => {
  assert.equal(routeRecovery(route(), auto()), 'none')
  assert.equal(routeRecovery(null, auto()), 'none')
  assert.equal(routeRecovery(route(valid), auto()), 'none', 'after a manual switch')
  for (const phase of ['arming', 'preferred', 'backup', 'switching', 'paused', 'stopping'])
    assert.equal(routeRecovery(route(none, valid), auto(phase)), 'none', phase)
})

test('leftover Auto values ask for recovery', () => {
  assert.equal(routeRecovery(route(none, valid), auto('off')), 'recoverable')
  assert.equal(routeRecovery(route(none, valid), auto('recovery')), 'recoverable')
  assert.equal(routeRecovery(route(none, valid), auto('off', false)), 'recoverable')
  assert.equal(routeRecovery(null, auto('recovery')), 'recoverable', 'route cannot be read')
})

test('values that cannot be validated are never called recoverable', () => {
  assert.equal(routeRecovery(route(invalid), auto()), 'invalid')
  assert.equal(routeRecovery(route({ present: true }), auto()), 'invalid')
  assert.equal(routeRecovery(route(none, invalid), auto('recovery')), 'invalid')
  assert.equal(routeRecovery(route(none, invalid), auto('preferred')), 'invalid')
})
