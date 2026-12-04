import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { Agent } from '../src/main/agent.ts'

const executable = join(process.cwd(), 'rust/network-agent/target/release/network-agent.exe')

test(
  'gateway probes use live adapter configuration and preserve traffic and command responsiveness',
  { timeout: 20_000 },
  async (t) => {
    const agent = new Agent(executable)
    t.after(() => agent.stop())
    agent.start()
    for (let i = 0; agent.status === 'starting' && i < 200; i++) await delay(20)
    assert.equal(agent.status, 'ready')
    const adapters = await agent.request('get_network_interfaces')
    const active = adapters.find(
      (a) => a.status === 'connected' && a.ipv4 && a.gateway && !a.gateway.includes(':')
    )
    assert.ok(active, 'Expected an active IPv4 gateway on the test machine')
    await assert.rejects(
      agent.request('get_gateway_health', 8500, { interfaceId: 'invalid' }),
      /adapter GUID/
    )
    await assert.rejects(
      agent.request('get_gateway_health', 8500, { interfaceId: randomUUID() }),
      /Interface not found/
    )
    const sessionId = randomUUID()
    const updates = []
    agent.onTraffic = (update) => updates.push(update)
    await agent.request('start_monitoring', undefined, { sessionId, interfaceIds: [active.id] })
    const probes = Array.from({ length: 8 }, () =>
      agent.request('get_gateway_health', 8500, { interfaceId: active.id })
    )
    assert.equal(await agent.request('ping', 1500), 'pong')
    const results = await Promise.all(probes)
    for (const health of results) {
      assert.equal(health.interfaceId, active.id)
      assert.equal(health.sourceIp, active.ipv4)
      assert.equal(health.gateway, active.gateway)
      assert.ok(['reachable', 'no_reply', 'unreachable', 'error'].includes(health.status))
      assert.ok(
        Number.isFinite(health.checkedAt) && Math.abs(Date.now() - health.checkedAt) < 15_000
      )
      if (health.status === 'reachable') {
        assert.ok(Number.isInteger(health.latencyMs) && health.latencyMs >= 0)
        assert.equal(health.errorCode, null)
      } else assert.equal(health.latencyMs, null)
    }
    for (let i = 0; updates.length < 3 && i < 200; i++) await delay(20)
    assert.ok(updates.length >= 3)
    assert.ok(updates.every((u) => u.sessionId === sessionId))
    assert.equal(updates.at(-1).samples[0].state, 'live')
    const offline = adapters.find((a) => a.status !== 'connected')
    if (offline) {
      const health = await agent.request('get_gateway_health', 8500, { interfaceId: offline.id })
      assert.equal(health.status, 'disconnected')
      assert.equal(health.latencyMs, null)
    }
    const dns = await agent.request('get_dns_health', 8500, { interfaceId: active.id })
    assert.equal(dns.interfaceId, active.id)
    assert.equal(dns.sourceIp, active.ipv4)
    assert.equal(dns.probeName, 'example.com')
    if (dns.server) assert.ok(active.dns.includes(dns.server))
    assert.ok(
      [
        'reachable',
        'no_reply',
        'resolution_failed',
        'truncated',
        'no_dns',
        'unsupported',
        'error'
      ].includes(dns.status)
    )
    if (dns.status === 'reachable') assert.equal(dns.responseCode, 0)
    t.diagnostic('Live DNS: ' + dns.status + ', latency ' + dns.latencyMs + ' ms')
    await agent.request('stop_monitoring')
    t.diagnostic(
      'Live gateway: ' +
        results[0].status +
        ', latency ' +
        results[0].latencyMs +
        ' ms; traffic remained live'
    )
  }
)

test('agent exits on stdin EOF while the probe worker is idle', { timeout: 5000 }, async (t) => {
  const child = spawn(executable, [], { windowsHide: true })
  t.after(() => child.kill())
  const closed = new Promise((resolve, reject) => {
    child.once('close', resolve)
    child.once('error', reject)
  })
  child.stdin.end()
  assert.equal(await closed, 0)
})
