// Run as the normal signed-in user while the elevated live fixture waits for the same gate.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron } from 'playwright'
import { skipSetup } from './ui/live-app.mjs'

const gate = process.argv[2]
if (!gate) throw Error('Pass the live notification fixture gate directory')
const root = join(process.env.ProgramFiles, 'TwinEther')
const helper = join(root, 'resources', 'metric-helper.exe')
const deadline = Date.now() + 90000
let ready = false
while (Date.now() < deadline) {
  try {
    const status = JSON.parse(
      execFileSync(helper, ['portal-status'], { encoding: 'utf8', windowsHide: true })
    )
    if (status.phase === 'active' && status.profile?.hostname === 'twinether-verify.test') {
      ready = true
      break
    }
  } catch (error) {
    // The installer temporarily removes the Helper during an in-place upgrade.
    if (error.code !== 'ENOENT') throw error
  }
  await delay(500)
}
assert.ok(ready, 'The live fixture never activated the test profile')

const app = await _electron.launch({
  executablePath: join(root, 'TwinEther.exe'),
  args: ['--portal-notifier', `--user-data-dir=${join(gate, 'user-data')}`],
  timeout: 15000
})
try {
  await app.evaluate(({ BrowserWindow, Notification }) => {
    if (BrowserWindow.getAllWindows().length) throw Error('Notifier opened a window at login')
    if (!Notification.isSupported()) throw Error('Windows notification support is unavailable')
    const show = Notification.prototype.show
    Notification.prototype.show = function (...args) {
      globalThis.fixtureToast = this
      return show.apply(this, args)
    }
  })
  await writeFile(join(gate, 'observing'), '')
  let notification = false
  for (let attempt = 0; attempt < 25; attempt++) {
    notification = await app.evaluate(() => Boolean(globalThis.fixtureToast))
    if (notification) break
    await delay(1000)
  }
  assert.ok(notification, 'The background process did not request a Windows notification')
  await app.evaluate(({ BrowserWindow }) => {
    if (BrowserWindow.getAllWindows().length) throw Error('An alert opened the UI without a click')
    // Drive Electron's notification click handler without requiring a person to click a toast.
    globalThis.fixtureToast.emit('click')
  })
  const page = await app.firstWindow()
  await skipSetup(page)
  await page
    .getByRole('heading', { level: 1, name: 'Wi-Fi ที่ต้องล็อกอิน' })
    .waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: /^ประวัติปัญหา Portal DNS/ }).click()
  await page.getByText(/จุดกระจายสัญญาณนี้ยังไม่ได้อนุญาต/).waitFor()
  console.log(
    'PASS: installed notifier requested a toast with the window closed, click opened Portal DNS, history visible'
  )
  await writeFile(join(gate, 'checked'), '')
} finally {
  await app.close()
}
