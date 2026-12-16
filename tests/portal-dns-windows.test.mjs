import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { configureArguments } from '../src/main/portal-dns-control.ts'
import { needsPortalBackground, portalAlert } from '../src/main/portal-dns-notifications.ts'

test('Portal DNS alerts only for current problems or an overdue background check', () => {
  const now = 200_000
  const disconnected = {
    enabled: true,
    phase: 'network-not-eligible',
    profiles: [],
    checkedAt: now
  }
  assert.equal(portalAlert(disconnected, now), null)
  assert.equal(needsPortalBackground(disconnected), true)
  assert.equal(needsPortalBackground({ ...disconnected, enabled: false, phase: 'off' }), false)
  const issue = { code: 'ap-not-approved', ssid: 'Guest', at: now - 500 }
  const one = portalAlert({ ...disconnected, problems: [issue] }, now)
  const next = portalAlert(
    { ...disconnected, checkedAt: now + 60000, problems: [issue] },
    now + 60000
  )
  assert.match(one.body, /Guest/)
  assert.equal(one.key, next.key)
  assert.notEqual(
    portalAlert({ ...disconnected, problems: [{ ...issue, at: now }] }, now).key,
    one.key
  )
  assert.match(portalAlert(disconnected, now + 150001).key, /^stale:/)
  assert.equal(
    portalAlert({ ...disconnected, phase: 'recovery-conflict', enabled: false }, now).key,
    'recovery-conflict'
  )
  assert.equal(portalAlert({ ...disconnected, history: [issue] }, now), null)
})

test('only a validated profile crosses the elevation boundary', () => {
  const profile = {
    interfaceId: 'c694ed0a-c065-417d-b010-255821d73e89',
    hostname: 'portal.example',
    dnsServer: '192.0.2.1',
    accessPoints: ['12:34:56:78:9a:bc', '12:34:56:78:9a:bd'],
    ssid: 'Guest "& | Wi-Fi'
  }
  const args = configureArguments(profile)
  assert.equal(args.length, 6)
  assert.equal(args[4], profile.accessPoints.join(','))
  assert.match(args.at(-1), /^[0-9a-f]+$/)
  assert.equal(Buffer.from(args.at(-1), 'hex').toString(), profile.ssid)
  for (const update of [
    { hostname: '.example' },
    { hostname: 'foo.example; command' },
    { interfaceId: 'bad id' },
    { dnsServer: '2001:db8::1' },
    { accessPoints: ['11:invalid'] },
    { accessPoints: [] },
    { accessPoints: ['12:34:56:78:9a:bc', '12:34:56:78:9A:BC'] },
    { ssid: 'ว'.repeat(12) }
  ]) {
    assert.throws(() => configureArguments({ ...profile, ...update }))
  }
})

test(
  'Windows transaction refuses ambiguous or edited rules and cleans up a verified rule',
  { skip: process.platform !== 'win32' },
  () => {
    const temp = mkdtempSync(join(tmpdir(), 'twinether-portal-test-'))
    try {
      const output = execFileSync(
        'powershell.exe',
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          'tests/portal-dns-transaction-fixture.ps1',
          temp
        ],
        { encoding: 'utf8', windowsHide: true, timeout: 20000 }
      )
      assert.match(output, /PORTAL_RECOVERY_OK/)
      assert.match(output, /PORTAL_MULTI_NETWORK_OK/)
      assert.match(output, /PORTAL_HISTORY_OK/)
      assert.match(output, /PORTAL_HOSTS_OK/)
      assert.match(output, /PORTAL_UNINSTALL_OK/)
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
)
