import assert from 'node:assert/strict'
import test from 'node:test'
import { adapterHealth } from '../src/renderer/src/lib/adapter-health.ts'

const now = 1_000_000
const health = (overrides = {}) =>
  adapterHealth({
    active: true,
    linkDown: false,
    now,
    gateway: { status: 'reachable', checkedAt: now },
    dns: { status: 'reachable', checkedAt: now },
    internet: { status: 'ok', classification: 'success', httpsLatencyMs: 20, checkedAt: now },
    portal: { status: 'login_required', httpStatus: 302, checkedAt: now },
    packetLoss: { percent: 0, sent: 10, failed: 0, minimum: 10, windowMs: 120_000, target: null },
    ...overrides
  })
const CHECKS = ['gateway', 'dns', 'internet', 'portal', 'packetLoss']
const tones = (result) => CHECKS.map((name) => result[name].tone)

test('current results are shown with their details', () => {
  const result = health()
  assert.deepEqual(tones(result), ['ok', 'ok', 'ok', 'problem', 'ok'])
  assert.equal(result.httpsLatencyMs, 20)
  assert.equal(result.loginRequired, true)
  assert.equal(result.packetLoss.text, '0%')
})

test('a dropped link overrides checks that finished before it', () => {
  const result = health({ linkDown: true })
  assert.deepEqual(tones(result), ['offline', 'offline', 'offline', 'offline', 'unknown'])
  assert.equal(result.httpsLatencyMs, null)
  assert.equal(result.loginRequired, false)
})

test('unmonitored, old and missing results are all unknown', () => {
  for (const overrides of [
    { active: false },
    { active: false, linkDown: true },
    { now: now + 100_000 },
    {
      gateway: undefined,
      dns: undefined,
      internet: undefined,
      portal: undefined,
      packetLoss: undefined
    }
  ]) {
    const result = health(overrides)
    assert.deepEqual(
      tones(result),
      CHECKS.map(() => 'unknown'),
      JSON.stringify(overrides)
    )
    assert.equal(result.httpsLatencyMs, null)
    assert.equal(result.loginRequired, false)
  }
})
