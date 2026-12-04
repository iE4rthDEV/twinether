import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { Agent } from '../src/main/agent.ts'
import { TrafficHistoryBuffer } from '../src/renderer/src/lib/traffic-history.ts'

test(
  'real Rust agent emits per-interface batches until stop and remains responsive',
  { timeout: 15_000 },
  async (t) => {
    const agent = new Agent(
      join(process.cwd(), 'rust/network-agent/target/release/network-agent.exe')
    )
    t.after(() => agent.stop())
    const ready = new Promise((resolve, reject) => {
      agent.onStatus = (status) => {
        if (status === 'ready') resolve()
        if (status === 'unavailable') reject(new Error('Agent unavailable'))
      }
    })
    agent.start()
    await ready
    const adapters = await agent.request('get_network_interfaces')
    const active = adapters.find((item) => item.status === 'connected')
    assert.ok(active, 'Expected at least one connected local interface')
    const missing = randomUUID()
    const sessionId = randomUUID()
    const updates = []
    agent.onTraffic = (update) => updates.push(update)
    await assert.rejects(
      agent.request('start_monitoring', undefined, { sessionId, interfaceIds: [] }),
      /between 1 and 256/
    )
    await agent.request('start_monitoring', undefined, {
      sessionId,
      interfaceIds: [active.id, missing]
    })
    for (let round = 0; updates.length < 2 && round < 150; round++) await delay(20)
    assert.ok(updates.length >= 2)
    assert.ok(updates.every((update) => update.sessionId === sessionId))
    assert.ok(updates[1].elapsedMs > updates[0].elapsedMs)
    assert.deepEqual(
      updates[0].samples.map((sample) => sample.state),
      ['sampling', 'offline']
    )
    assert.equal(updates[1].samples[0].state, 'live')
    assert.ok(updates[1].samples[0].downloadMbps >= 0)
    assert.ok(updates[1].samples[0].uploadMbps >= 0)
    assert.equal(updates[1].samples[1].downloadMbps, null)
    assert.equal(await agent.request('ping'), 'pong')
    await agent.request('stop_monitoring')
    const stoppedAt = updates.length
    await delay(1_250)
    assert.equal(updates.length, stoppedAt)
  }
)

test('history rotates in order, keeps adapters separate and drops samples older than five minutes', () => {
  const buffer = new TrafficHistoryBuffer()
  const update = (elapsedMs, ids) => ({
    elapsedMs,
    samples: ids.map((interfaceId) => ({
      interfaceId,
      downloadMbps: 1,
      uploadMbps: 2,
      state: 'live'
    }))
  })
  buffer.record(update(0, ['old']))
  for (let i = 1; i <= 300; i++) buffer.record(update(i * 1_000, ['lan', 'wifi']))
  const snapshot = buffer.record(update(301_000, ['lan', 'wifi']))
  assert.equal(snapshot.old.length, 0)
  assert.equal(snapshot.lan.length, 300)
  assert.equal(snapshot.lan[0].elapsedMs, 2_000)
  assert.equal(snapshot.lan.at(-1).elapsedMs, 301_000)
  assert.equal(snapshot.wifi.at(-1).interfaceId, 'wifi')
  assert.equal(buffer.record(update(301_000, ['lan'])), undefined)
})
