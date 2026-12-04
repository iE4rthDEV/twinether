import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setDefaultHighWaterMark, getDefaultHighWaterMark } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { Agent } from '../src/main/agent.ts'

const exe = fileURLToPath(
  new URL('../rust/network-agent/target/release/network-agent.exe', import.meta.url)
)
const fixture = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url))

async function start(testContext, agent) {
  testContext.after(() => agent.stop())
  agent.start()
  for (let round = 0; agent.status === 'starting' && round < 200; round++) await delay(20)
  assert.equal(agent.status, 'ready')
}

test(
  'real Rust agent keeps stdout JSONL, logs malformed input to stderr, exits on shutdown',
  { timeout: 10_000 },
  async (t) => {
    const child = spawn(exe, [], { windowsHide: true })
    t.after(() => child.kill())
    const stdout = []
    const stderr = []
    child.stdout.on('data', (chunk) => stdout.push(chunk))
    child.stderr.on('data', (chunk) => stderr.push(chunk))
    const closed = new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    child.stdin.end(
      'bad json\n' +
        '{"type":"command","id":"p","command":"ping"}\n' +
        '{"type":"command","id":"s","command":"shutdown"}\n'
    )
    assert.equal(await closed, 0)
    const [ready, ping, shutdown] = Buffer.concat(stdout)
      .toString()
      .trim()
      .split('\n')
      .map(JSON.parse)
    assert.equal(ready.event, 'ready')
    assert.ok(Number.isFinite(Date.parse(ready.timestamp)))
    assert.deepEqual(ping, { type: 'response', id: 'p', success: true, data: 'pong' })
    assert.equal(shutdown.id, 's')
    assert.equal(shutdown.success, true)
    assert.match(Buffer.concat(stderr).toString(), /Invalid JSONL/)
  }
)

test(
  'split ready, malformed input, and reversed responses in one chunk',
  { timeout: 10_000 },
  async (t) => {
    const agent = new Agent(process.execPath, [fixture, 'pair'])
    await start(t, agent)
    const first = agent.request('ping')
    const second = agent.request('ping')
    const [firstId, secondId] = [...agent.pending.keys()]
    assert.deepEqual(await Promise.all([first, second]), [firstId, secondId])
    assert.equal(agent.pending.size, 0)
  }
)

test(
  'timeout frees the pending request and stop force-kills an unresponsive child',
  { timeout: 10_000 },
  async (t) => {
    const agent = new Agent(process.execPath, [fixture, 'silent'])
    await start(t, agent)
    await assert.rejects(agent.request('ping', 30), /timed out/)
    assert.equal(agent.pending.size, 0)
    await agent.stop()
    assert.equal(agent.status, 'unavailable')
    assert.equal(agent.child, undefined)
  }
)

test('process exit rejects pending requests', { timeout: 10_000 }, async (t) => {
  const agent = new Agent(process.execPath, [fixture, 'exit'])
  await start(t, agent)
  await assert.rejects(agent.request('ping'), /Agent closed/)
  assert.equal(agent.status, 'unavailable')
  assert.equal(agent.pending.size, 0)
})

test(
  'accepted write survives backpressure without retransmission',
  { timeout: 10_000 },
  async (t) => {
    const agent = new Agent(process.execPath, [fixture])
    const previous = getDefaultHighWaterMark(false)
    setDefaultHighWaterMark(false, 1)
    try {
      await start(t, agent)
    } finally {
      setDefaultHighWaterMark(false, previous)
    }
    const reply = agent.request('ping')
    assert.equal(agent.child.stdin.writableNeedDrain, true)
    await assert.rejects(agent.request('ping'), /queue full/)
    assert.match(await reply, /^[0-9a-f-]{36}$/)
    assert.equal(agent.child.stdin.writableNeedDrain, false)
    assert.match(await agent.request('ping'), /^[0-9a-f-]{36}$/)
  }
)
