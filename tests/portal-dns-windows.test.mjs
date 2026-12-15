import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { configureArguments } from '../src/main/portal-dns-control.ts'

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
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
)
