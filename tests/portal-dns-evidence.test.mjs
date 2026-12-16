import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectPortal } from '../src/main/portal-dns-evidence.ts'

const observation = {
  ssid: 'Dorm',
  accessPoint: '12:34:56:78:9a:bc',
  dhcpDnsServers: ['192.0.2.1'],
  dnsRouteVerified: true
}
const profile = {
  interfaceId: 'wifi',
  ssid: 'Dorm',
  accessPoints: [observation.accessPoint],
  hostname: 'configured.example',
  dnsServer: '192.0.2.1'
}

function fixture(suggestion = 'portal.example') {
  const calls = []
  const sources = {
    observe: async () => observation,
    saved: async () => [profile],
    request: async (command, payload) => {
      calls.push([command, payload])
      return command === 'inspect_captive_portal'
        ? {
            samples: [{ interfaceId: 'wifi', status: 'login_required', portalHostname: suggestion }]
          }
        : 'resolved'
    }
  }
  return { calls, sources }
}

test('hostname suggestion is distinct from DNS evidence for the configured hostname', async () => {
  const { calls, sources } = fixture()
  const result = await inspectPortal('wifi', sources)
  assert.equal(result.suggestedHostname, 'portal.example')
  assert.equal(result.dns, 'resolved')
  assert.equal(result.checkedHostname, 'configured.example')
  assert.deepEqual(calls[1], [
    'get_portal_dns_health',
    {
      interfaceId: 'wifi',
      hostname: 'configured.example',
      server: '192.0.2.1'
    }
  ])
})

test('rejects malformed hostname hints and leaves unverified DNS unknown', async () => {
  const { calls, sources } = fixture('https://user:secret@portal.example/login')
  sources.observe = async () => ({ ...observation, dnsRouteVerified: false })
  const result = await inspectPortal('wifi', sources)
  assert.equal(result.suggestedHostname, null)
  assert.equal(result.dns, 'unknown')
  assert.equal(calls.length, 1)
  assert.ok(!JSON.stringify(result).includes('secret'))
})

test('does not return evidence after the access point changes', async () => {
  const { sources } = fixture()
  sources.saved = async () => []
  let count = 0
  sources.observe = async () =>
    ++count === 1 ? observation : { ...observation, accessPoint: 'other' }
  await assert.rejects(inspectPortal('wifi', sources), /WIFI_CHANGED_DURING_CHECK/)
})
