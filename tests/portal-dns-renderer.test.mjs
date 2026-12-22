import assert from 'node:assert/strict'
import test from 'node:test'
import {
  areAccessPointsValid,
  hostsActionText,
  isPortalHostname,
  parseAccessPoints,
  portalActionText,
  portalStatusIsStale
} from '../src/renderer/src/lib/portal-dns.ts'

test('Portal hostnames accept only plain DNS names', () => {
  for (const name of ['login.example.net', 'portal', 'a-1.example'])
    assert.equal(isPortalHostname(name), true, name)
  for (const name of [
    '',
    '.example',
    'example.',
    '-a.example',
    'http://login.example',
    'a b.example',
    `${'a'.repeat(64)}.example`,
    Array(64).fill('abc').join('.')
  ])
    assert.equal(isPortalHostname(name), false, name)
})

test('the access point list rejects empty, malformed, duplicate and oversized input', () => {
  const point = (index) => `12:34:56:78:9a:${index.toString(16).padStart(2, '0')}`
  const list = (length) => Array.from({ length }, (_, index) => point(index))
  assert.deepEqual(parseAccessPoints(` ${point(1)}\n\n${point(2)} `), [point(1), point(2)])
  assert.equal(areAccessPointsValid(list(16)), true)
  assert.equal(areAccessPointsValid(list(17)), false)
  assert.equal(areAccessPointsValid(parseAccessPoints(' \n')), false)
  assert.equal(areAccessPointsValid(['12:34:56:78:9a']), false)
  assert.equal(areAccessPointsValid(['12:34:56:78:9a:bc', '12:34:56:78:9A:BC']), false)
})

test('an enabled status without a trustworthy recent timestamp is stale', () => {
  const now = 1_000_000
  const stale = (checkedAt, enabled = true) => portalStatusIsStale({ enabled, checkedAt }, now)
  assert.equal(stale(now), false)
  assert.equal(stale(now - 150_000), false)
  assert.equal(stale(now + 2_000), false)
  assert.equal(stale(now - 150_001), true)
  assert.equal(stale(now + 2_001), true)
  assert.equal(stale(undefined), true)
  assert.equal(stale(NaN), true)
  assert.equal(stale(undefined, false), false)
  assert.equal(portalStatusIsStale(undefined, now), false)
})

test('an unknown command result is never described as success', () => {
  assert.equal(portalActionText('OK'), 'บันทึกแล้ว')
  assert.match(portalActionText('SOMETHING_NEW'), /ไม่สำเร็จ/)
  assert.equal(hostsActionText('OK'), '')
  assert.match(hostsActionText('SOMETHING_NEW'), /ไม่สำเร็จ/)
})
