import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { Agent } from '../src/main/agent.ts'

test(
  'two physical interfaces retain independent health and traffic in one session',
  {
    timeout: 30_000
  },
  async (t) => {
    const agent = new Agent(
      join(process.cwd(), 'rust/network-agent/target/release/network-agent.exe')
    )
    t.after(() => agent.stop())
    agent.start()
    for (let i = 0; agent.status === 'starting' && i < 200; i++) await delay(20)
    assert.equal(agent.status, 'ready')
    const adapters = (await agent.request('get_network_interfaces')).filter(
      (a) => a.isPhysical && a.status === 'connected' && a.ipv4 && a.gateway
    )
    if (adapters.length < 2) return t.skip('Requires two connected physical IPv4 interfaces')
    const sessionId = randomUUID()
    const interfaceIds = adapters.map((a) => a.id)
    const updates = []
    agent.onTraffic = (update) => updates.push(update)
    await agent.request('start_monitoring', undefined, { sessionId, interfaceIds })
    for (const adapter of adapters) {
      const gateway = await agent.request('get_gateway_health', 8500, { interfaceId: adapter.id })
      const dns = await agent.request('get_dns_health', 8500, { interfaceId: adapter.id })
      assert.equal(gateway.interfaceId, adapter.id)
      assert.equal(gateway.sourceIp, adapter.ipv4)
      assert.equal(gateway.gateway, adapter.gateway)
      assert.equal(dns.interfaceId, adapter.id)
      assert.equal(dns.sourceIp, adapter.ipv4)
      assert.ok(adapter.dns.includes(dns.server))
      // This hardware acceptance check deliberately requires actual replies.
      assert.equal(gateway.status, 'reachable', adapter.name + ' Gateway')
      assert.equal(dns.status, 'reachable', adapter.name + ' DNS')
      t.diagnostic(`${adapter.name}: Gateway ${gateway.latencyMs} ms; DNS ${dns.latencyMs} ms`)
    }
    const internet = await Promise.all(
      interfaceIds.map((id) =>
        agent.request('get_internet_health', 24000, { sessionId, interfaceIds: [id] })
      )
    )
    for (const [i, update] of internet.entries()) {
      assert.equal(update.sessionId, sessionId)
      assert.equal(update.scope, 'per_interface')
      assert.equal(update.samples.length, 1)
      assert.equal(update.samples[0].interfaceId, interfaceIds[i])
      assert.equal(update.samples[0].status, 'ok', adapters[i].name + ' bound Internet')
      assert.ok(Number.isInteger(update.samples[0].httpsLatencyMs))
      t.diagnostic(`${adapters[i].name}: independent HTTPS ${update.samples[0].httpsLatencyMs} ms`)
    }
    for (let i = 0; updates.length < 3 && i < 200; i++) await delay(20)
    assert.ok(updates.length >= 3)
    for (const update of updates) {
      assert.equal(update.sessionId, sessionId)
      assert.deepEqual(update.samples.map((s) => s.interfaceId).sort(), [...interfaceIds].sort())
    }
    for (const sample of updates.at(-1).samples) {
      assert.equal(sample.state, 'live')
      assert.ok(Number.isFinite(sample.downloadMbps) && sample.downloadMbps >= 0)
      assert.ok(Number.isFinite(sample.uploadMbps) && sample.uploadMbps >= 0)
    }
    assert.equal(await agent.request('ping'), 'pong')
    await agent.request('stop_monitoring')
    const stoppedAt = updates.length
    await delay(1250)
    assert.equal(updates.length, stoppedAt)
    await assert.rejects(
      agent.request('get_internet_health', 16000, { sessionId, interfaceIds }),
      /current monitored session/
    )
  }
)
