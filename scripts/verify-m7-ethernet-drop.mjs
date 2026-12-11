// M7: manual Ethernet unplug on the installed build. The script only observes;
// the user unplugs and re-plugs the cable when the script prints a marker.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const exe = process.argv[2]
if (!exe) throw new Error('usage: node verify-m7-ethernet-drop.mjs <exe>')
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`)
;(async () => {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({
    executablePath: exe,
    args: [`--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'twinether-m7-eth-'))}`],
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
      const b = boxes.nth(n)
      if ((await b.getAttribute('aria-checked')) !== 'true') await b.click()
    }
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.waitForFunction(() => document.querySelectorAll('.internet-ok').length >= 2, null, {
      timeout: 40000
    })
    const text = async () =>
      (
        await page
          .locator('main')
          .first()
          .innerText()
          .catch(() => '')
      ).replace(/\s+/g, ' ')
    // Split per-card text: Ethernet section is the first TRAFFIC MONITOR block.
    const eth = async () => (await text()).split('TRAFFIC MONITOR')[1] ?? ''
    const wifi = async () => (await text()).split('TRAFFIC MONITOR')[2] ?? ''
    log('READY_UNPLUG_NOW')
    const t0 = Date.now()
    while (Date.now() - t0 < 180000 && !(await eth()).includes('การ์ดออฟไลน์')) {
      await new Promise((r) => setTimeout(r, 1000))
    }
    const ethDuring = await eth()
    const wifiDuring = await wifi()
    log(`ETH_OFFLINE_SEEN=${ethDuring.includes('การ์ดออฟไลน์')}`)
    log(`DURING ETH: ${ethDuring.slice(0, 260)}`)
    log(`DURING WIFI: ${wifiDuring.slice(0, 260)}`)
    log('PLUG_BACK_NOW')
    const t1 = Date.now()
    while (Date.now() - t1 < 180000) {
      if (
        (await page.locator('.internet-ok').count()) >= 2 &&
        !(await eth()).includes('การ์ดออฟไลน์')
      )
        break
      await new Promise((r) => setTimeout(r, 1000))
    }
    await new Promise((r) => setTimeout(r, 10000))
    log(`AFTER internetOk=${await page.locator('.internet-ok').count()}`)
    log(`AFTER ETH: ${(await eth()).slice(0, 260)}`)
  } finally {
    await app.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
