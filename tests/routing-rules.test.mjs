import assert from 'node:assert/strict'
import test from 'node:test'
import {
  autoCandidates,
  autoStartBlock,
  manualLockReason,
  routeTarget
} from '../src/renderer/src/lib/routing-rules.ts'

const none = { present: false }
const saved = { present: true, valid: true }
const route = (overrides = {}) => ({
  available: true,
  winnerId: 'wifi',
  interfaces: [{ id: 'wifi' }, { id: 'lan' }],
  pending: none,
  autoPending: none,
  lastResult: null,
  ...overrides
})
const auto = (phase = 'off', targetId = null, available = true) => ({
  available,
  status: { phase, targetId, preferredId: 'wifi', backupId: 'lan' }
})

test('the TwinEther target never comes from the route Windows uses', () => {
  assert.deepEqual(routeTarget(route(), auto()), { state: 'none' })
  assert.deepEqual(routeTarget(route(), auto('switching', 'lan')), { state: 'set', id: 'lan' })
  // Between switches Auto reports no targetId, even while Windows still uses another link.
  assert.deepEqual(routeTarget(route(), auto('backup')), { state: 'set', id: 'lan' })
  assert.deepEqual(routeTarget(route({ winnerId: 'lan' }), auto('preferred')), {
    state: 'set',
    id: 'wifi'
  })
  for (const phase of ['paused', 'stopping', 'recovery'])
    assert.deepEqual(routeTarget(route(), auto(phase)), { state: 'unknown' }, phase)
  assert.deepEqual(routeTarget(route(), auto('arming')), { state: 'unknown' })
  assert.deepEqual(routeTarget(route({ pending: { ...saved, target: 'lan' } }), auto()), {
    state: 'set',
    id: 'lan'
  })
  for (const [name, status, autoState] of [
    ['Auto cannot be read', route(), auto('off', null, false)],
    ['route cannot be read', route({ available: false }), auto()],
    ['no route yet', null, auto()],
    ['invalid pending data', route({ pending: { present: true, target: 'lan' } }), auto()],
    ['missing Auto recovery data', route({ autoPending: undefined }), auto()]
  ])
    assert.deepEqual(routeTarget(status, autoState), { state: 'unknown' }, name)
})

test('manual switching is open only when every blocking state is known to be clear', () => {
  assert.equal(manualLockReason(route(), auto(), true), null)
  for (const [name, args] of Object.entries({
    'Auto unreadable': [route(), auto('off', null, false), true],
    'Auto recovery': [route(), auto('recovery'), true],
    'Agent lost': [route(), auto(), false],
    'no route yet': [null, auto(), true],
    'Helper unusable': [route({ available: false, reason: 'HELPER_UNVERIFIED' }), auto(), true],
    'missing Auto recovery data': [route({ autoPending: undefined }), auto(), true],
    'saved manual values': [route({ pending: saved }), auto(), true],
    'saved Auto values': [route({ autoPending: saved }), auto(), true]
  }))
    assert.equal(typeof manualLockReason(...args), 'string', name)
  for (const phase of ['arming', 'preferred', 'backup', 'switching', 'paused', 'stopping'])
    assert.match(manualLockReason(route(), auto(phase), true), /หยุดก่อน/, phase)
})

test('Auto candidates are connected physical adapters with IPv4 and a known route', () => {
  const adapter = (id, overrides = {}) => ({
    id,
    isPhysical: true,
    status: 'connected',
    ipv4: '192.0.2.2',
    ...overrides
  })
  const ids = (adapters, status = route()) => autoCandidates(adapters, status).map(({ id }) => id)
  assert.deepEqual(ids([adapter('wifi'), adapter('lan')]), ['wifi', 'lan'])
  assert.deepEqual(
    ids([
      adapter('wifi', { status: 'disconnected' }),
      adapter('lan', { ipv4: null }),
      adapter('no-route')
    ]),
    []
  )
  assert.deepEqual(ids([adapter('wifi', { isPhysical: false })]), [])
  assert.deepEqual(ids([adapter('wifi')], null), [])
})

test('Auto can start only with a different, eligible, monitored pair that Windows uses', () => {
  const block = (overrides = {}) =>
    autoStartBlock({
      route: route(),
      auto: auto(),
      preferredId: 'wifi',
      backupId: 'lan',
      candidateIds: ['wifi', 'lan'],
      monitoredIds: ['wifi', 'lan'],
      ...overrides
    })
  assert.equal(block(), null)
  for (const [expected, overrides] of [
    [/อ่านสถานะสลับอัตโนมัติไม่ได้/, { auto: auto('off', null, false) }],
    [/อ่านสถานะเส้นทางไม่ได้/, { route: null }],
    [/อ่านสถานะเส้นทางไม่ได้/, { route: route({ available: false }) }],
    [/การกู้ค่า/, { route: route({ autoPending: undefined }) }],
    [/ต้องคืนค่าก่อน/, { route: route({ pending: saved }) }],
    [/ต้องคืนค่าก่อน/, { route: route({ autoPending: saved }) }],
    [/ต้องคืนค่าก่อน/, { auto: auto('recovery') }],
    [/ที่ต่างกัน/, { backupId: '' }],
    [/ที่ต่างกัน/, { backupId: 'wifi' }],
    [/ต้องเชื่อมต่อ/, { candidateIds: ['wifi'] }],
    [/เริ่มติดตาม/, { monitoredIds: ['lan'] }],
    [/ที่ Windows เลือกไม่ได้/, { route: route({ winnerId: null }) }],
    [/นอกคู่/, { route: route({ winnerId: 'vpn' }) }]
  ])
    assert.match(block(overrides), expected)
})
