// M7: DNS failure on the installed build. Observer only: an elevated helper adds and
// removes the temporary Firewall rule, coordinated through marker files in <markerDir>.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const exe = process.argv[2]
const markerDir = process.argv[3]
if (!exe || !markerDir) throw new Error('usage: node verify-m7-dns-block.mjs <exe> <markerDir>')
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
;(async () => {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({
    executablePath: exe,
    args: [`--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'twinether-m7-dns-'))}`],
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
    const cards = async () => {
      const t = (
        await page
          .locator('main')
          .first()
          .innerText()
          .catch(() => '')
      ).replace(/\s+/g, ' ')
      return t.split('TRAFFIC MONITOR').slice(1)
    }
    const dnsOk = (c) => /DNS \S+ DNS OK/.test(c)
    log(`BASELINE dnsOk=${(await cards()).map(dnsOk)}`)
    fs.writeFileSync(path.join(markerDir, 'ready'), 'x')
    log('READY_WAITING_FOR_BLOCK')
    let t0 = Date.now()
    while (Date.now() - t0 < 150000 && (await cards()).some(dnsOk)) await sleep(1000)
    const during = await cards()
    log(`BLOCKED dnsOk=${during.map(dnsOk)} after ${Math.round((Date.now() - t0) / 1000)}s`)
    for (const c of during) log(`DURING: ${c.slice(0, 300)}`)
    fs.writeFileSync(path.join(markerDir, 'done'), 'x')
    log('DONE_UNBLOCK_NOW')
    t0 = Date.now()
    while (Date.now() - t0 < 150000 && !(await cards()).every(dnsOk)) await sleep(1000)
    const after = await cards()
    log(
      `RECOVERED dnsOk=${after.map(dnsOk)} internetOk=${await page.locator('.internet-ok').count()}`
    )
    for (const c of after) log(`AFTER: ${c.slice(0, 300)}`)
  } finally {
    fs.writeFileSync(path.join(markerDir, 'done'), 'x')
    await app.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
