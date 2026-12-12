import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
// Read-only: observe Captive Portal state on real cards. Never logs in or changes the network.
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
;(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'twinether-portal-expiry-'))
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({
    executablePath:
      process.argv[2] || path.join(scriptDir, '../dist/m6-diagnostics/win-unpacked/TwinEther.exe'),
    args: [`--user-data-dir=${userData}`],
    env
  })
  try {
    const page = await app.firstWindow()
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        w.webContents.setBackgroundThrottling(false)
        w.hide()
      }
    })
    await page.getByRole('button', { name: 'การ์ดเครือข่าย', exact: true }).click()
    const boxes = page.getByRole('checkbox', { name: /^ติดตาม / })
    await boxes.first().waitFor()
    for (let n = 0; n < (await boxes.count()); n++) {
      const box = boxes.nth(n)
      if ((await box.getAttribute('aria-checked')) !== 'true') await box.click()
    }
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    await page.waitForTimeout(40000)
    const portal = await page
      .locator('.captive-portal-health')
      .evaluateAll((els) =>
        els.map((e) => ({ cls: e.className, text: e.innerText.replace(/\s+/g, ' ') }))
      )
    const internet = await page.locator('.internet-health').allTextContents()
    await page.screenshot({
      path: path.join(scriptDir, '../docs/screenshots/m6-portal-expiry-live.png'),
      fullPage: true
    })
    console.log(JSON.stringify({ portal, internet }, null, 2))
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).click()
  } finally {
    await app.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
