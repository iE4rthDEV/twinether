// M7: Wi-Fi disconnect on the installed build. Always reconnects in finally.
import { _electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const exe = process.argv[2]
const ssid = process.argv[3]
if (!exe || !ssid) throw new Error('usage: node verify-m7-wifi-drop.mjs <exe> <saved-wifi-name>')
const netsh = (...a) => execFileSync('netsh', a, { encoding: 'utf8' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
;(async () => {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({
    executablePath: exe,
    args: [`--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'twinether-m7-'))}`],
    env
  })
  let dropped = false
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
      const b = boxes.nth(n)
      if ((await b.getAttribute('aria-checked')) !== 'true') await b.click()
    }
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.waitForFunction(() => document.querySelectorAll('.internet-ok').length >= 2, null, {
      timeout: 40000
    })
    const snap = async (label) => ({
      label,
      text: (
        await page
          .locator('main')
          .first()
          .innerText()
          .catch(() => '')
      ).replace(/\s+/g, ' ')
    })
    const before = await snap('before')
    netsh('wlan', 'disconnect')
    dropped = true
    await sleep(35000)
    const during = await snap('during-wifi-down')
    const stopButtonCount = await page
      .getByRole('button', { name: 'หยุดติดตาม', exact: true })
      .count()
    netsh('wlan', 'connect', `name=${ssid}`)
    dropped = false
    await sleep(45000)
    const after = await snap('after-reconnect')
    const internetOkAfter = await page.locator('.internet-ok').count()
    console.log(
      JSON.stringify({ before, during, after, stopButtonCount, internetOkAfter }, null, 1)
    )
  } finally {
    if (dropped) netsh('wlan', 'connect', `name=${ssid}`)
    await app.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
