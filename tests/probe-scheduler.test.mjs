import test from 'node:test'
import assert from 'node:assert/strict'
import { ProbeScheduler } from '../src/main/probe-scheduler.ts'
const settle = async () => {
  for (let n = 0; n < 12; n++) await Promise.resolve()
}
function update(sessionId, id, routeEpoch = 0) {
  return {
    sessionId,
    scope: 'per_interface',
    routeEpoch,
    endpoint: 'fixture',
    samples: [{ interfaceId: id, status: 'ok' }]
  }
}

test('renderer reads share main polling; independent bounded pools isolate slow interfaces', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = [],
    pending = []
  const scheduler = new ProbeScheduler(
    (kind, session, id) =>
      new Promise((resolve) => {
        calls.push({ kind, session, id })
        pending.push({ kind, session, id, resolve })
      }),
    () => 0
  )
  try {
    scheduler.start('s', ['a', 'b', 'c'])
    assert.equal(calls.length, 4, 'two jobs per pool')
    const one = scheduler.get('internet', 's', 'a'),
      two = scheduler.get('internet', 's', 'a')
    pending.find((p) => p.kind === 'internet' && p.id === 'a').resolve(update('s', 'a'))
    await settle()
    assert.deepEqual(await one, await two)
    assert.equal(calls.filter((c) => c.kind === 'internet' && c.id === 'a').length, 1)
    assert(
      calls.some((c) => c.kind === 'internet' && c.id === 'c'),
      'slow b does not block c'
    )
    assert.deepEqual(await scheduler.get('internet', 's', 'a'), update('s', 'a'))
    assert.equal(calls.length, 5, 'cache read adds no IO')
    pending.find((p) => p.kind === 'internet' && p.id === 'c').resolve(update('s', 'c'))
    await settle()
    t.mock.timers.tick(10000)
    await settle()
    assert(calls.some((c, i) => i > 4 && c.id === 'a'))
  } finally {
    scheduler.stop()
  }
})
test('stop rejects pending UI readers and late results cannot cross monitoring sessions', async () => {
  let finish
  const scheduler = new ProbeScheduler((_kind, session, id) =>
    session === 'old'
      ? new Promise((resolve) => {
          finish = () => resolve(update(session, id))
        })
      : Promise.resolve(update(session, id))
  )
  try {
    scheduler.start('old', ['a'])
    const waiting = assert.rejects(scheduler.get('internet', 'old', 'a'), /stopped/)
    scheduler.stop()
    await waiting
    scheduler.start('new', ['a'])
    finish()
    await settle()
    assert.equal((await scheduler.get('internet', 'new', 'a')).sessionId, 'new')
    await assert.rejects(scheduler.get('internet', 'old', 'a'), /mismatch/)
  } finally {
    scheduler.stop()
  }
})
test('route change discards pre-change results and emits local failures as null records', async () => {
  const jobs = [],
    records = []
  const scheduler = new ProbeScheduler(
    (kind, session, id) =>
      new Promise((resolve, reject) => jobs.push({ kind, session, id, resolve, reject }))
  )
  scheduler.onRecord = (r) => records.push(r)
  try {
    scheduler.start('s', ['a'])
    scheduler.routeChanged('s', 2)
    for (const j of jobs.slice(0, 2)) j.resolve(update('s', 'a', 0))
    await settle()
    assert.equal(records.length, 0)
    jobs.find((j, i) => i >= 2 && j.kind === 'internet').reject(Error('local IPC failure'))
    await settle()
    assert.equal(records.length, 1)
    assert.equal(records[0].update, null)
    await assert.rejects(scheduler.get('internet', 's', 'a'), /unavailable/)
  } finally {
    scheduler.stop()
  }
})
