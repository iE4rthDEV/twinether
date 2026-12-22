// Read-only: observe Captive Portal state on real cards. Never logs in or changes the network.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  launchApp,
  monitorPhysicalCards,
  readDiagnostics,
  skipSetup,
  stopMonitoring
} from './ui/live-app.mjs'

const project = fileURLToPath(new URL('..', import.meta.url))
const { app, page } = await launchApp(
  process.argv[2] || path.join(project, 'dist/win-unpacked/TwinEther.exe')
)
try {
  await skipSetup(page)
  await monitorPhysicalCards(page)
  await page.waitForTimeout(40_000)
  const cards = await readDiagnostics(page)
  await page.screenshot({
    path: path.join(project, 'docs/screenshots/live-portal-expiry.png'),
    fullPage: true
  })
  console.log(JSON.stringify(cards, null, 2))
  await stopMonitoring(page)
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await app.close()
}
