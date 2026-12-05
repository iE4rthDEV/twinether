import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { Agent } from '../src/main/agent.ts'

test(
  'Internet health probes each monitored interface independently and preserves session isolation',
  { timeout: 25_000 },
  async (t) => {
    const agent = new Agent(
      join(process.cwd(), 'rust/network-agent/target/release/network-agent.exe')
    )
    t.after(() => agent.stop())
    agent.start()
    for (let i = 0; agent.status === 'starting' && i < 200; i++) await delay(20)
    assert.equal(agent.status, 'ready')
    const adapters = await agent.request('get_network_interfaces')
    const active = adapters.find((a) => a.isPhysical && a.status === 'connected' && a.ipv4)
    const loopback = adapters.find((a) => a.ipv4 === '127.0.0.1')
    assert.ok(active && loopback)
    const payload = { sessionId: randomUUID(), interfaceIds: [active.id, loopback.id] }
    await assert.rejects(
      agent.request('get_internet_health', 16000, payload),
      /current monitored session/
    )
    const traffic = []
    agent.onTraffic = (u) => traffic.push(u)
    await agent.request('start_monitoring', undefined, payload)
    await assert.rejects(
      agent.request('get_internet_health', 16000, { ...payload, sessionId: randomUUID() }),
      /current monitored session/
    )
    await assert.rejects(
      agent.request('get_internet_health', 16000, { ...payload, interfaceIds: [randomUUID()] }),
      /current monitored session/
    )
    const probe = agent.request('get_internet_health', 24000, {
      ...payload,
      interfaceIds: [active.id]
    })
    const localProbe = agent.request('get_internet_health', 24000, {
      ...payload,
      interfaceIds: [loopback.id]
    })
    assert.equal(await agent.request('ping', 1500), 'pong')
    const gateway = await agent.request('get_gateway_health', 8500, { interfaceId: active.id })
    assert.equal(gateway.interfaceId, active.id)
    const [update, localUpdate] = await Promise.all([probe, localProbe])
    assert.equal(update.sessionId, payload.sessionId)
    assert.equal(update.endpoint, 'https://api.ipify.org/')
    assert.equal(update.scope, 'per_interface')
    assert.ok(Number.isInteger(update.routeEpoch))
    assert.equal(update.samples.length, 1)
    const local = localUpdate.samples[0]
    assert.equal(local.interfaceId, loopback.id)
    assert.equal(local.status, 'unsupported')
    assert.equal(local.httpsLatencyMs, null)
    const internet = update.samples.find((s) => s.interfaceId === active.id)
    assert.ok(['ok', 'unknown', 'timeout', 'probe_failed'].includes(internet.status))
    if (internet.status === 'ok')
      assert.ok(Number.isInteger(internet.httpsLatencyMs) && internet.httpsLatencyMs >= 0)
    else assert.equal(internet.httpsLatencyMs, null)
    for (let i = 0; traffic.length < 2 && i < 100; i++) await delay(20)
    assert.ok(traffic.length >= 2)
    assert.ok(traffic.every((u) => u.sessionId === payload.sessionId))
    await agent.request('stop_monitoring')
    await assert.rejects(
      agent.request('get_internet_health', 16000, payload),
      /current monitored session/
    )
    t.diagnostic(
      'Internet ' +
        internet.status +
        ' / ' +
        internet.reason +
        ' / HTTPS ' +
        internet.httpsLatencyMs +
        ' ms; Loopback unsupported; traffic and local probes responsive'
    )
  }
)
