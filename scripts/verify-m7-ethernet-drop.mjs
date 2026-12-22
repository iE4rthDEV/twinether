// M7: manual Ethernet unplug on the installed build. The script only observes;
// the user unplugs and re-plugs the cable when the script prints a marker.
import {
  allOnline,
  launchApp,
  monitorPhysicalCards,
  readLanes,
  skipSetup,
  waitForLanes
} from './ui/live-app.mjs'

const exe = process.argv[2]
if (!exe) throw new Error('usage: node verify-m7-ethernet-drop.mjs <exe>')
const log = (message) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`)
const ethernet = (lanes) => lanes.find((lane) => lane.type === 'ethernet')
const summary = (lanes) => JSON.stringify(lanes)

const { app, page } = await launchApp(exe)
try {
  await skipSetup(page)
  await monitorPhysicalCards(page)
  const before = await waitForLanes(page, allOnline, 40_000)
  if (!before.passed) throw new Error(`Not online: ${summary(before.lanes)}`)
  log('READY_UNPLUG_NOW')
  const unplugged = await waitForLanes(
    page,
    (lanes) => ethernet(lanes)?.text.includes('ไม่ได้เชื่อมต่อ'),
    180_000
  )
  log(`ETH_OFFLINE_SEEN=${unplugged.passed}`)
  log(`DURING: ${summary(unplugged.lanes)}`)
  log('PLUG_BACK_NOW')
  const back = await waitForLanes(page, allOnline, 180_000)
  log(`ONLINE_AGAIN=${back.passed}`)
  await page.waitForTimeout(10_000)
  log(`AFTER: ${summary(await readLanes(page))}`)
  if (!unplugged.passed || !back.passed) process.exitCode = 1
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await app.close()
}
