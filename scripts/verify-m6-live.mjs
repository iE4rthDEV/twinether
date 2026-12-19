import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
;(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'twinether-m6-live-'))
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({
    executablePath: process.argv[2] || path.join(scriptDir, '../dist/win-unpacked/TwinEther.exe'),
    args: [`--user-data-dir=${userData}`],
    env
  })
  const diagnostics = []
  let closing = false
  app.process().stderr.on('data', (data) => {
    diagnostics.push(String(data).slice(0, 1000))
    if (diagnostics.length > 12) diagnostics.shift()
  })
  app.process().on('exit', (code, signal) => {
    if (!closing) console.error('Unexpected test app exit', { code, signal, diagnostics })
  })
  try {
    const page = await app.firstWindow()
    // Keep the isolated test window out of the user's way during the real-time
    // warmup. Rendering/timers remain active; only this test instance is hidden.
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.setBackgroundThrottling(false)
        window.hide()
      }
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.getByLabel('แบบละเอียด').check()
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มใช้งาน', exact: true }).click()
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    const boxes = page.getByRole('checkbox', { name: /^ติดตาม / })
    await boxes.first().waitFor()
    for (let n = 0; n < (await boxes.count()); n++) {
      const box = boxes.nth(n)
      if ((await box.getAttribute('aria-checked')) !== 'true') {
        const id = await box.getAttribute('id')
        await box.click()
        await page.waitForFunction(
          (id) => document.getElementById(id)?.getAttribute('aria-checked') === 'true',
          id
        )
      }
    }
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    await page.waitForFunction(() => document.querySelectorAll('.internet-ok').length >= 2, null, {
      timeout: 35000
    })
    await page.waitForFunction(
      () => document.querySelectorAll('.portal-not_detected').length >= 2,
      null,
      { timeout: 35000 }
    )
    const results = await page.locator('.internet-health').allTextContents()
    const portal = await page.locator('.captive-portal-health').allTextContents()
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.packet-loss-health strong')].length >= 2 &&
        [...document.querySelectorAll('.packet-loss-health strong')].every((element) =>
          element.textContent.includes('%')
        ),
      null,
      { timeout: 85000 }
    )
    const packetLoss = await page.locator('.packet-loss-health').allTextContents()
    assert.ok(packetLoss.every((text) => text.includes('%')))
    assert.ok(portal.every((text) => text.includes('HTTP 200')))
    await page.screenshot({
      path: path.join(scriptDir, '../docs/screenshots/m6-diagnostics-packaged-live.png'),
      fullPage: true
    })

    await page.getByRole('button', { name: 'เหตุการณ์', exact: true }).click()
    await page.getByRole('heading', { name: 'ประวัติเหตุการณ์' }).waitFor()
    const logBefore = await page.locator('.event-log-row').allTextContents()
    await page.getByRole('switch', { name: 'โหมดมืด' }).click()
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    await page.getByRole('button', { name: 'เหตุการณ์', exact: true }).click()
    assert.deepEqual(await page.locator('.event-log-row').allTextContents(), logBefore)
    await page.screenshot({
      path: path.join(scriptDir, '../docs/screenshots/m6-event-log-m6-packaged-live.png'),
      fullPage: true
    })
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).waitFor()
    await page.getByRole('button', { name: 'เหตุการณ์', exact: true }).click()
    assert.deepEqual(await page.locator('.event-log-row').allTextContents(), logBefore)
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    assert.ok(
      (await page.locator('.packet-loss-health').first().innerText()).includes('เริ่มติดตาม')
    )
    assert.deepEqual(errors, [])
    console.log(
      JSON.stringify({
        packaged: 'PASS',
        internet: results,
        portal,
        packetLoss,
        eventCount: logBefore.length,
        pageErrors: errors,
        isolatedUserData: true
      })
    )
  } finally {
    closing = true
    await app.close()
  }
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
