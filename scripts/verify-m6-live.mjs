// Read-only check of a built package with this computer's real cards and isolated settings.
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  allOnline,
  launchApp,
  monitorPhysicalCards,
  openSection,
  readDiagnostics,
  readLanes,
  skipSetup,
  stopMonitoring,
  waitForLanes
} from './ui/live-app.mjs'

const project = fileURLToPath(new URL('..', import.meta.url))
const screenshot = (name) => path.join(project, 'docs/screenshots', name)
const { app, page } = await launchApp(
  process.argv[2] || path.join(project, 'dist/win-unpacked/TwinEther.exe')
)
const stderr = []
let closing = false
app.process().stderr.on('data', (data) => {
  stderr.push(String(data).slice(0, 1000))
  if (stderr.length > 12) stderr.shift()
})
app.process().on('exit', (code, signal) => {
  if (!closing) console.error('Unexpected test app exit', { code, signal, stderr })
})
try {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await skipSetup(page)
  await monitorPhysicalCards(page)
  const online = await waitForLanes(page, allOnline, 35_000)
  assert.ok(online.passed, `Both cards should pass: ${JSON.stringify(online.lanes)}`)

  // Portal checks run every 30 seconds; packet loss needs ten gateway pings.
  const deadline = Date.now() + 85_000
  let cards = await readDiagnostics(page)
  const complete = () =>
    Object.values(cards).every(
      (card) =>
        card['หน้าล็อกอิน'].tone === 'ok' && card['Packet loss ถึง Gateway'].text.endsWith('%')
    )
  while (!complete() && Date.now() < deadline) {
    await page.waitForTimeout(2000)
    cards = await readDiagnostics(page)
  }
  assert.ok(complete(), `Portal and packet loss should finish: ${JSON.stringify(cards)}`)
  for (const card of Object.values(cards)) assert.match(card['หน้าล็อกอิน'].detail, /HTTP 200/)
  await page.screenshot({ path: screenshot('live-diagnostics.png'), fullPage: true })

  const eventRows = page.getByRole('list', { name: 'เหตุการณ์' }).locator('> li')
  await openSection(page, 'ประวัติ')
  const events = await eventRows.allTextContents()
  await page.getByRole('switch', { name: 'โหมดมืด' }).click()
  await openSection(page, 'ตรวจปัญหา')
  await openSection(page, 'ประวัติ')
  // Real cards can add events at any time, but changing the page or theme cannot remove them.
  const eventsAfter = await eventRows.allTextContents()
  assert.deepEqual(eventsAfter.slice(eventsAfter.length - events.length), events)
  await page.screenshot({ path: screenshot('live-history.png'), fullPage: true })

  await stopMonitoring(page)
  const stopped = await readLanes(page)
  assert.ok(stopped.every((lane) => lane.internet.tone === 'unknown'))
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ packaged: 'PASS', cards, eventCount: eventsAfter.length }, null, 2))
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  closing = true
  await app.close()
}
