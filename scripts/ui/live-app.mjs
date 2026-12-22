// Shared steps for scripts that drive the real app. `npm run test:ui` runs the page steps
// against the mocked bridge, so a UI change that breaks a live script is noticed early.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const button = (page, name) => page.getByRole('button', { name, exact: true })

/** Starts an isolated instance: its own settings folder, never the user's. */
export async function launchApp(executablePath, { args = [], hidden = true, ...options } = {}) {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'twinether-live-'))
  const app = await _electron.launch({
    executablePath,
    args: [...args, `--user-data-dir=${userData}`],
    env,
    ...options
  })
  const page = await app.firstWindow()
  if (hidden)
    // Rendering and timers stay active; only this test window is kept out of the way.
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.setBackgroundThrottling(false)
        window.hide()
      }
    })
  return { app, page }
}

/** A new settings folder always opens the first setup. */
export async function skipSetup(page) {
  await button(page, 'ข้ามการตั้งค่า').click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
}

export async function openSection(page, name) {
  await page
    .getByRole('complementary', { name: 'แถบเมนู' })
    .getByRole('button', { name, exact: true })
    .click()
  await page.getByRole('heading', { level: 1, name, exact: true }).waitFor()
}

/** Monitors every physical Wi-Fi and Ethernet card, then returns to the home page. */
export async function monitorPhysicalCards(page) {
  await openSection(page, 'ตั้งค่า')
  const boxes = page
    .getByRole('group', { name: 'การ์ดที่ติดตาม' })
    .getByRole('list')
    .first()
    .getByRole('checkbox')
  await boxes.first().waitFor()
  for (let index = 0; index < (await boxes.count()); index++) await boxes.nth(index).check()
  await openSection(page, 'หน้าหลัก')
  await button(page, 'เริ่มติดตาม').click()
  await button(page, 'หยุดติดตาม').waitFor()
}

export async function stopMonitoring(page) {
  await openSection(page, 'หน้าหลัก')
  await button(page, 'หยุดติดตาม').click()
  await button(page, 'เริ่มติดตาม').waitFor()
}

/**
 * Reads both lanes of the home page. Each check is { tone, text }, where tone is
 * ok, problem, offline or unknown.
 */
export function readLanes(page) {
  return page.locator('[data-usage]').evaluateAll((lanes) =>
    lanes.map((lane) => {
      const check = (name) => {
        const result = lane.querySelector(`[data-health="${name}"] dd`)
        return { tone: result.dataset.tone, text: result.textContent.trim() }
      }
      return {
        type: lane.dataset.lane,
        usage: lane.dataset.usage,
        gateway: check('Gateway'),
        dns: check('DNS'),
        internet: check('Internet'),
        text: lane.innerText.replace(/\s+/g, ' ')
      }
    })
  )
}

/** Polls until the condition accepts the lanes. Returns the last reading and whether it passed. */
export async function waitForLanes(page, condition, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const lanes = await readLanes(page)
    if (condition(lanes)) return { passed: true, lanes }
    if (Date.now() > deadline) return { passed: false, lanes }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

export const allOnline = (lanes) =>
  lanes.length === 2 && lanes.every((lane) => lane.internet.tone === 'ok')

/** Reads the detailed checks of the preferred Wi-Fi and Ethernet cards. */
export async function readDiagnostics(page) {
  await openSection(page, 'ตรวจปัญหา')
  const cards = {}
  for (const tab of ['Wi-Fi', 'Ethernet']) {
    await page.getByRole('tab', { name: tab, exact: true }).click()
    cards[tab] = await page
      .getByRole('list', { name: /^ผลตรวจของ / })
      .locator('> li')
      .evaluateAll((rows) =>
        Object.fromEntries(
          rows.map((row) => {
            const result = row.querySelector('dd')
            return [
              row.querySelector('dt').textContent,
              {
                tone: result.dataset.tone,
                text: result.textContent.trim(),
                detail: row.querySelector('p').textContent
              }
            ]
          })
        )
      )
  }
  return cards
}

/** The routing page row of one card. */
export const routeChoice = (page, name) =>
  page.locator('[data-route-choice]').filter({
    has: page.getByRole('radio', { name: `ใช้ ${name}`, exact: true })
  })

export const waitForPrimary = (page, name, timeout) =>
  routeChoice(page, name).locator('[data-route-current]').waitFor({ timeout })

/** Opens a UAC prompt in the real app. Ask the user for readiness first. */
export async function requestSwitch(page, name) {
  await page.getByRole('radio', { name: `ใช้ ${name}`, exact: true }).check()
  await button(page, 'ตรวจสอบก่อนสลับ').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
}

/** The button that restores a manual switch. Clicking it opens a UAC prompt in the real app. */
export const restoreButton = (page) => button(page, 'คืนค่าเดิม')
