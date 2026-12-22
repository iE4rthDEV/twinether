import assert from 'node:assert/strict'
import test from 'node:test'
import { connectionSummary, summaryDetail } from '../src/renderer/src/lib/connection-summary.ts'
import {
  dnsResult,
  gatewayResult,
  internetResult,
  internetTone
} from '../src/renderer/src/lib/health-tone.ts'
import { chartWindow, sharedTrafficMax } from '../src/renderer/src/lib/traffic-scale.ts'

const point = (downloadMbps, uploadMbps = 0, elapsedMs = 0) => ({
  interfaceId: 'wifi',
  state: 'live',
  downloadMbps,
  uploadMbps,
  elapsedMs
})

test('both lanes share one rounded traffic maximum', () => {
  assert.equal(sharedTrafficMax([[point(5)], [point(500)]]), 500)
  assert.equal(sharedTrafficMax([[point(5)], [point(501)]]), 1000)
  assert.equal(sharedTrafficMax([[point(3, 42)], []]), 50, 'upload counts too')
  for (const [rate, expected] of [
    [1.01, 2],
    [2, 2],
    [2.1, 5],
    [5.5, 10],
    [10, 10],
    [11, 20],
    [100, 100],
    [1000, 1000],
    [2300, 5000]
  ])
    assert.equal(sharedTrafficMax([[point(rate)]]), expected, `${rate} Mbps`)
})

test('the traffic maximum ignores invalid rates and never drops below 1 Mbps', () => {
  assert.equal(sharedTrafficMax([]), 1)
  assert.equal(sharedTrafficMax([[point(0)], [point(0.2)]]), 1)
  assert.equal(sharedTrafficMax([[point(null, null), point(NaN, Infinity), point(-900, 4)]]), 5)
})

test('the chart keeps only the 60 seconds before the shared end', () => {
  const points = [0, 10_000, 40_000, 70_000, 71_000].map((at) => point(1, 1, at))
  assert.deepEqual(
    chartWindow(points, 70_000).map((item) => item.elapsedMs),
    [10_000, 40_000, 70_000]
  )
})

const current = (health) => ({ health, active: true, stale: false })

test('gateway and DNS results separate problems from local limits', () => {
  const tones = (read, statuses) =>
    Object.fromEntries(statuses.map((status) => [status, read(current({ status })).tone]))
  assert.deepEqual(
    tones(gatewayResult, [
      'reachable',
      'no_reply',
      'unreachable',
      'disconnected',
      'unknown',
      'no_ipv4',
      'no_gateway',
      'unsupported',
      'error',
      'something_new'
    ]),
    {
      reachable: 'ok',
      no_reply: 'problem',
      unreachable: 'problem',
      disconnected: 'offline',
      unknown: 'unknown',
      no_ipv4: 'unknown',
      no_gateway: 'unknown',
      unsupported: 'unknown',
      error: 'unknown',
      something_new: 'unknown'
    }
  )
  assert.equal(gatewayResult(current({ status: 'no_reply' })).text, 'ไม่ตอบ ping')
  assert.deepEqual(
    tones(dnsResult, [
      'reachable',
      'no_reply',
      'resolution_failed',
      'truncated',
      'disconnected',
      'unknown',
      'no_ipv4',
      'no_dns',
      'unsupported',
      'error'
    ]),
    {
      reachable: 'ok',
      no_reply: 'problem',
      resolution_failed: 'problem',
      truncated: 'problem',
      disconnected: 'offline',
      unknown: 'unknown',
      no_ipv4: 'unknown',
      no_dns: 'unknown',
      unsupported: 'unknown',
      error: 'unknown'
    }
  )
})

test('only a classified network failure makes Internet a problem', () => {
  const tone = (status, classification) => internetTone(current({ status, classification }))
  assert.equal(tone('ok', 'success'), 'ok')
  for (const status of ['timeout', 'probe_failed']) {
    assert.equal(tone(status, 'network_failure'), 'problem')
    for (const classification of ['local_error', 'unknown', 'unsupported', undefined])
      assert.equal(tone(status, classification), 'unknown', `${status} ${classification}`)
  }
  assert.equal(tone('ok', 'local_error'), 'unknown')
  assert.equal(tone('disconnected', 'unknown'), 'offline')
  assert.equal(tone('unknown', 'network_failure'), 'unknown')
  assert.equal(tone('unsupported', 'unsupported'), 'unknown')
})

test('missing, unmonitored or stale results are never a success or a problem', () => {
  for (const [read, good, bad] of [
    [gatewayResult, { status: 'reachable' }, { status: 'unreachable' }],
    [dnsResult, { status: 'reachable' }, { status: 'no_reply' }],
    [internetResult, { status: 'ok' }, { status: 'timeout', classification: 'network_failure' }]
  ]) {
    for (const health of [good, bad]) {
      assert.equal(read({ health, active: false, stale: false }).tone, 'unknown')
      assert.deepEqual(read({ health, active: true, stale: true }), {
        tone: 'unknown',
        text: 'ข้อมูลเก่า'
      })
    }
    assert.equal(read({ active: true, stale: false }).tone, 'unknown')
  }
})

const lane = (type, internet = 'unknown', overrides = {}) => ({
  id: type,
  name: type === 'wifi' ? 'Wi-Fi' : 'Ethernet',
  type,
  internet,
  loginRequired: false,
  ...overrides
})
const summary = (overrides = {}) =>
  connectionSummary({
    recovery: 'none',
    backendStatus: 'ready',
    monitoring: true,
    winner: { id: 'wifi', name: 'Wi-Fi' },
    lanes: [lane('wifi', 'ok'), lane('ethernet', 'ok')],
    ...overrides
  })
const expectSummary = (overrides, tone, title, action) =>
  assert.deepEqual(summary(overrides), { tone, title, action })

test('summary rules 1-6: state that comes before a health result', () => {
  // Each case keeps the later conditions true as well, so the order is tested too.
  const later = { backendStatus: 'unavailable', monitoring: false, winner: null }
  for (const recovery of ['recoverable', 'invalid'])
    expectSummary({ ...later, recovery }, 'warning', 'มีค่าเส้นทางเดิมที่ต้องตรวจสอบ', 'routing')
  expectSummary(later, 'warning', 'ตัวตรวจเครือข่ายไม่พร้อม', 'restart')
  expectSummary(
    { ...later, backendStatus: 'starting' },
    'info',
    'กำลังเชื่อมต่อตัวตรวจเครือข่าย',
    null
  )
  expectSummary({ monitoring: false, winner: null }, 'info', 'ยังไม่ได้เริ่มติดตาม', 'start')
  expectSummary({ winner: null }, 'info', 'ยังไม่ทราบว่า Windows ใช้เส้นไหน', 'routing')
  expectSummary(
    { winner: { id: 'vpn', name: 'Office VPN' } },
    'info',
    'Windows ใช้ Office VPN ซึ่งอยู่นอกคู่ที่แสดง',
    'routing'
  )
})

test('summary rules 7-12: the health of the lane Windows uses', () => {
  expectSummary(
    { lanes: [lane('wifi', 'ok', { loginRequired: true }), lane('ethernet', 'ok')] },
    'warning',
    'Wi-Fi นี้ต้องล็อกอิน',
    'portal'
  )
  expectSummary({}, 'success', 'ตรวจ Internet ผ่าน Wi-Fi สำเร็จ', null)
  expectSummary(
    { lanes: [lane('wifi', 'problem'), lane('ethernet', 'ok')] },
    'warning',
    'ตรวจ Internet ผ่าน Wi-Fi ไม่สำเร็จ แต่ Ethernet ยังตรวจผ่าน',
    'routing'
  )
  for (const other of ['problem', 'unknown', 'offline'])
    expectSummary(
      { lanes: [lane('wifi', 'problem'), lane('ethernet', other)] },
      'warning',
      'ตรวจ Internet ผ่าน Wi-Fi ไม่สำเร็จ',
      'diagnostics'
    )
  expectSummary(
    { lanes: [lane('wifi', 'offline'), lane('ethernet', 'ok')] },
    'warning',
    'Wi-Fi ไม่ได้เชื่อมต่อ',
    null
  )
  expectSummary(
    { lanes: [lane('wifi', 'unknown'), lane('ethernet', 'ok')] },
    'info',
    'กำลังรอผลตรวจของ Wi-Fi',
    null
  )
})

test('a login page on Wi-Fi does not affect the summary while Ethernet is used', () => {
  expectSummary(
    {
      winner: { id: 'ethernet', name: 'Ethernet' },
      lanes: [lane('wifi', 'problem', { loginRequired: true }), lane('ethernet', 'ok')]
    },
    'success',
    'ตรวจ Internet ผ่าน Ethernet สำเร็จ',
    null
  )
})

test('the detail line states facts and says when they are unknown', () => {
  assert.equal(
    summaryDetail({ winnerName: 'Wi-Fi', autoPhase: 'off', canRestoreManual: true }),
    'Windows ใช้ Wi-Fi ตอนนี้ · สลับอัตโนมัติปิดอยู่ · คืนค่าเส้นทางเดิมได้ในหน้าสลับเส้นทาง'
  )
  assert.equal(
    summaryDetail({ winnerName: null, autoPhase: null, canRestoreManual: false }),
    'ยังไม่ทราบเส้นที่ Windows ใช้ · ยังไม่ทราบสถานะสลับอัตโนมัติ'
  )
})
