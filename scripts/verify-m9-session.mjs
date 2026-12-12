// REAL METRIC CHANGES. Run only after the user approves this individual round.
// One Auto session/UAC, switch backup -> preferred, stop, verify baseline in finally.
import assert from 'node:assert/strict'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { AutoHelper } from '../src/main/auto-helper.ts'
import { RouteControl } from '../src/main/route-control.ts'
import { Agent } from '../src/main/agent.ts'

const [directory, preferred, backup, confirmation] = process.argv.slice(2)
if (!directory || !preferred || !backup || confirmation !== '--apply-approved-round') {
  throw Error(
    'Usage (after approval): node scripts/verify-m9-session.mjs <installed directory> <preferred GUID> <backup GUID> --apply-approved-round'
  )
}
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
assert(GUID.test(preferred) && GUID.test(backup) && preferred !== backup)
assert(path.isAbsolute(directory))
const helperPath = path.join(directory, 'resources/metric-helper.exe')
const routes = new RouteControl({ helperPath, hashPath: helperPath + '.sha256', requireHash: true })
const helper = new AutoHelper(helperPath)
const agent = new Agent(path.join(directory, 'resources/network-agent.exe'))
const sessionId = randomUUID(),
  ids = [preferred, backup]
let before,
  started = false,
  restoreRequired = false
const evidence = []
async function health(id) {
  const update = await agent.request('get_internet_health', 24000, {
    sessionId,
    interfaceIds: [id]
  })
  const sample = update.samples.find((s) => s.interfaceId === id)
  assert.equal(sample?.classification, 'success', `fresh bound Internet probe must pass: ${id}`)
  return sample
}
function verifyBaseline(after) {
  assert(after.available && !after.autoPending?.present, 'Auto recovery state must be cleared')
  for (const original of before.interfaces.filter((i) => ids.includes(i.id))) {
    const current = after.interfaces.find((i) => i.id === original.id)
    assert(current, 'both adapters must still be present')
    assert.equal(current.automatic, original.automatic)
    if (!original.automatic) assert.equal(current.metric, original.metric)
  }
}
try {
  await routes.verifyHelper()
  before = await routes.status()
  assert(
    before.available && !before.pending.present && !before.autoPending?.present,
    'no pending M8/M9 state before starting'
  )
  assert(
    ids.every((id) => before.interfaces.some((i) => i.id === id)),
    'pair must be eligible'
  )
  agent.start()
  for (let n = 0; n < 100 && agent.status === 'starting'; n++) await delay(50)
  assert.equal(agent.status, 'ready')
  await agent.request('start_monitoring', undefined, { sessionId, interfaceIds: ids })
  await Promise.all(ids.map(health))
  restoreRequired = true
  console.log('Opening one Auto session; Windows will ask for UAC. No Firewall rule is changed.')
  await helper.start(preferred, backup)
  started = true
  assert.equal((await routes.status()).autoPending?.present, true)
  for (const role of ['backup', 'preferred']) {
    const target = role === 'backup' ? backup : preferred
    const result = await helper.request('activate', role)
    assert.equal(result.winnerId, target)
    const actual = await routes.status()
    assert.equal(actual.winnerId, target)
    await health(target)
    await helper.request('confirm')
    evidence.push({ role, winnerId: actual.winnerId, interfaces: actual.interfaces })
  }
  await helper.request('stop-and-restore')
  started = false
  verifyBaseline(await routes.status())
  restoreRequired = false
  console.log(JSON.stringify({ ok: true, verified: evidence, baselineRestored: true }, null, 2))
} finally {
  if (started) {
    try {
      await helper.request('stop-and-restore')
    } catch (e) {
      console.error('Session cleanup:', String(e))
    }
  }
  helper.close()
  await agent.stop()
  if (restoreRequired && before) {
    let after = await routes.status()
    for (let n = 0; n < 20 && after.autoPending?.present; n++) {
      await delay(1000)
      after = await routes.status()
    }
    // Recovery remains explicit: do not silently request another UAC or invent original values.
    verifyBaseline(after)
    console.log('Final safety check: baseline restored')
  }
}
