// M7: DNS failure on the installed build. Observer only: an elevated helper adds and
// removes the temporary Firewall rule, coordinated through marker files in <markerDir>.
import fs from 'node:fs'
import path from 'node:path'
import {
  allOnline,
  launchApp,
  monitorPhysicalCards,
  skipSetup,
  waitForLanes
} from './ui/live-app.mjs'

const [exe, markerDir] = process.argv.slice(2)
if (!exe || !markerDir) throw new Error('usage: node verify-m7-dns-block.mjs <exe> <markerDir>')
const log = (message) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`)
const mark = (name) => fs.writeFileSync(path.join(markerDir, name), 'x')
const dnsPasses = (lane) => lane.dns.tone === 'ok'

let app
try {
  const launched = await launchApp(exe)
  app = launched.app
  const { page } = launched
  await skipSetup(page)
  await monitorPhysicalCards(page)
  const before = await waitForLanes(
    page,
    (lanes) => allOnline(lanes) && lanes.every(dnsPasses),
    40_000
  )
  if (!before.passed) throw new Error(`Not online: ${JSON.stringify(before.lanes)}`)
  mark('ready')
  log('READY_WAITING_FOR_BLOCK')
  const blocked = await waitForLanes(page, (lanes) => !lanes.some(dnsPasses), 150_000)
  log(`BLOCKED=${blocked.passed} ${JSON.stringify(blocked.lanes)}`)
  mark('done')
  log('DONE_UNBLOCK_NOW')
  const recovered = await waitForLanes(page, (lanes) => lanes.every(dnsPasses), 150_000)
  log(`RECOVERED=${recovered.passed} ${JSON.stringify(recovered.lanes)}`)
  if (!blocked.passed || !recovered.passed) process.exitCode = 1
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  // The elevated helper removes the Firewall rule when it sees this, whatever happened here.
  mark('done')
  await app?.close()
}
