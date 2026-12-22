// M7: Wi-Fi disconnect on the installed build. Always reconnects in finally.
import { execFileSync } from 'node:child_process'
import {
  allOnline,
  launchApp,
  monitorPhysicalCards,
  readLanes,
  skipSetup,
  waitForLanes
} from './ui/live-app.mjs'

const [exe, ssid] = process.argv.slice(2)
if (!exe || !ssid) throw new Error('usage: node verify-m7-wifi-drop.mjs <exe> <saved-wifi-name>')
const netsh = (...args) => execFileSync('netsh', args, { encoding: 'utf8' })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const { app, page } = await launchApp(exe)
let dropped = false
try {
  await skipSetup(page)
  await monitorPhysicalCards(page)
  const before = await waitForLanes(page, allOnline, 40_000)
  if (!before.passed) throw new Error(`Not online: ${JSON.stringify(before.lanes)}`)
  dropped = true
  netsh('wlan', 'disconnect')
  await sleep(35_000)
  const during = await readLanes(page)
  const stillMonitoring = await page
    .getByRole('button', { name: 'หยุดติดตาม', exact: true })
    .isVisible()
  netsh('wlan', 'connect', `name=${ssid}`)
  dropped = false
  await sleep(45_000)
  const after = await readLanes(page)
  console.log(
    JSON.stringify(
      { before: before.lanes, during, after, stillMonitoring, recovered: allOnline(after) },
      null,
      1
    )
  )
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  if (dropped) netsh('wlan', 'connect', `name=${ssid}`)
  await app.close()
}
