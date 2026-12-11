import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { Agent } from '../src/main/agent.ts'

test(
  'real captive checks use monitored interfaces, reject foreign sessions, and leave traffic/HTTPS responsive',
  { timeout: 30000 },
  async (t) => {
    const agent = new Agent(
      join(process.cwd(), 'rust/network-agent/target/release/network-agent.exe')
    )
    t.after(() => agent.stop())
    agent.start()
    for (let n = 0; agent.status === 'starting' && n < 200; n++) await delay(20)
    assert.equal(agent.status, 'ready')
    const adapters = await agent.request('get_network_interfaces')
    const active = adapters.filter((a) => a.isPhysical && a.status === 'connected' && a.ipv4)
    const loopback = adapters.find((a) => a.ipv4 === '127.0.0.1')
    assert.ok(active.length > 0 && loopback)
    const sessionId = randomUUID(),
      interfaceIds = [...active.map((a) => a.id), loopback.id]
    const one = { sessionId, interfaceIds: [active[0].id] }
    await assert.rejects(
      agent.request('get_captive_portal', 18000, one),
      /current monitored session/
    )
    await agent.request('start_monitoring', undefined, { sessionId, interfaceIds })
    await assert.rejects(
      agent.request('get_captive_portal', 18000, { ...one, sessionId: randomUUID() }),
      /current monitored session/
    )
    await assert.rejects(
      agent.request('get_captive_portal', 18000, { sessionId, interfaceIds: [randomUUID()] }),
      /current monitored session/
    )
    await assert.rejects(
      agent.request('get_captive_portal', 18000, { sessionId, interfaceIds }),
      /current monitored session/
    )
    const traffic = []
    agent.onTraffic = (value) => traffic.push(value)
    const requests = interfaceIds.map((id) =>
      agent.request('get_captive_portal', 18000, { sessionId, interfaceIds: [id] })
    )
    const https = agent.request('get_internet_health', 24000, one)
    assert.equal(await agent.request('ping', 1500), 'pong')
    const results = await Promise.all(requests)
    for (const [index, result] of results.entries()) {
      assert.equal(result.sessionId, sessionId)
      assert.equal(result.scope, 'per_interface')
      assert.equal(result.endpoint, 'http://www.msftconnecttest.com/connecttest.txt')
      assert.equal(result.samples.length, 1)
      assert.equal(result.samples[0].interfaceId, interfaceIds[index])
      assert.ok(
        ['not_detected', 'login_required', 'unknown', 'unsupported'].includes(
          result.samples[0].status
        )
      )
      assert.equal(JSON.stringify(result).includes('location'), false)
      t.diagnostic(`${index}: ${result.samples[0].status}/${result.samples[0].reason}`)
    }
    assert.equal(results.at(-1).samples[0].status, 'unsupported')
    assert.equal((await https).sessionId, sessionId)
    for (let n = 0; traffic.length < 2 && n < 100; n++) await delay(20)
    assert.ok(traffic.length >= 2)
    await agent.request('stop_monitoring')
    await assert.rejects(
      agent.request('get_captive_portal', 18000, one),
      /current monitored session/
    )
  }
)
