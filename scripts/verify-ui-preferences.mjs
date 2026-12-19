// Renderer-only preference checks; the bridge is entirely simulated.
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../out/renderer/', import.meta.url))
const server = http.createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(req.url.split('?')[0])
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname)
    if (!file.startsWith(root)) return res.writeHead(403).end()
    res.setHeader(
      'Content-Type',
      {
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.html': 'text/html',
        '.woff2': 'font/woff2',
        '.woff': 'font/woff'
      }[path.extname(file)] ?? 'application/octet-stream'
    )
    res.end(fs.readFileSync(file))
  } catch {
    res.writeHead(404).end()
  }
})
function installBackend(options = {}) {
  const adapters = [
    { id: 'wifi', name: 'Wi-Fi', type: 'wifi' },
    { id: 'wifi2', name: 'Wi-Fi USB', type: 'wifi' },
    { id: 'lan', name: 'Ethernet', type: 'ethernet' }
  ].map((a) => ({
    ...a,
    description: 'fixture',
    isPhysical: true,
    status: 'connected',
    ipv4: '192.0.2.2',
    gateway: '192.0.2.1',
    dns: ['192.0.2.1']
  }))
  window.fixture = { starts: 0, routeWrites: 0 }
  window.backend = {
    getBackendStatus: async () => options.status ?? 'ready',
    onBackendStatusChanged: () => () => {},
    restartBackend: async () => {},
    getNetworkInterfaces: async () =>
      options.single ? adapters.filter((a) => a.id === 'wifi') : adapters,
    getSavedSelection: async () => ['wifi', 'lan'],
    saveSelection: async () => {},
    onMonitoringUpdate: () => () => {},
    onInternetRouteChanged: () => () => {},
    startMonitoring: async (_session, ids) => {
      window.fixture.starts++
      window.fixture.monitoredIds = ids
    },
    stopMonitoring: async () => {},
    getRouteStatus: async () => ({
      available: true,
      winnerId: 'wifi',
      interfaces: [],
      pending: { present: false },
      lastResult: null
    }),
    getAutoFailoverStatus: async () => ({
      phase: 'off',
      reason: '',
      preferredId: null,
      backupId: null,
      targetId: null,
      winnerId: null,
      cooldownRemainingMs: 0,
      events: []
    }),
    onAutoFailoverChanged: () => () => {},
    setPrimaryRoute: async () => {
      window.fixture.routeWrites++
    }
  }
}
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const url = `http://127.0.0.1:${server.address().port}`
try {
  {
    const context = await browser.newContext({ reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.addInitScript(installBackend)
    await page.goto(url)
    await page.getByRole('heading', { name: 'เลือกรูปแบบการแสดงผล' }).waitFor()
    assert.equal(await page.getByLabel('แบบสรุป').isChecked(), true)
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'onboarding-heading')
    await page.keyboard.press('Tab')
    assert.equal(
      await page.evaluate(
        () => !!document.querySelector('[role=dialog]')?.contains(document.activeElement)
      ),
      true
    )
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value
      }, theme)
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      assert.deepEqual(
        result.violations.map((v) => v.id),
        [],
        theme
      )
    }
    await page.getByRole('button', { name: 'ข้ามขั้นตอนนี้' }).click()
    await page.getByRole('heading', { name: 'เลือกคู่เครือข่าย' }).waitFor()
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value
      }, theme)
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      assert.deepEqual(
        result.violations.map((v) => v.id),
        [],
        `pair step ${theme}`
      )
    }
    assert.equal(await page.getByLabel('Wi-Fi บนหน้าภาพรวม').inputValue(), 'wifi')
    await page.getByRole('button', { name: 'ข้ามการเลือกคู่' }).click()
    await page.getByText('ยังไม่ได้เลือก Wi-Fi', { exact: true }).waitFor()
    assert.deepEqual(await page.evaluate(() => window.fixture), { starts: 0, routeWrites: 0 })
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    const settingsTheme = page.getByRole('switch', { name: 'โหมดมืดในตั้งค่า' })
    const topTheme = page.getByRole('switch', { name: 'โหมดมืด', exact: true })
    // The contrast loop above changes the DOM directly; restore the controlled theme first.
    await page.evaluate(
      (checked) => {
        document.documentElement.dataset.theme = checked ? 'dark' : 'light'
      },
      (await topTheme.getAttribute('aria-checked')) === 'true'
    )
    const initialTheme = await page.evaluate(() => document.documentElement.dataset.theme)
    await settingsTheme.click({ timeout: 2000 })
    assert.notEqual(await page.evaluate(() => document.documentElement.dataset.theme), initialTheme)
    assert.equal(
      await settingsTheme.getAttribute('aria-checked'),
      await topTheme.getAttribute('aria-checked')
    )
    await topTheme.click()
    assert.equal(
      await settingsTheme.getAttribute('aria-checked'),
      await topTheme.getAttribute('aria-checked')
    )
    await page.getByLabel('Wi-Fi บนหน้าภาพรวม').selectOption('wifi2')
    await page.getByLabel('Ethernet บนหน้าภาพรวม').selectOption('lan')
    await page.getByLabel('แบบละเอียด').check()
    for (const width of [768, 1024]) {
      await page.setViewportSize({ width, height: 900 })
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      assert.deepEqual(
        result.violations.map((v) => v.id),
        [],
        `settings width ${width}`
      )
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false
      )
    }
    await page.reload()
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    assert.equal(await page.getByLabel('Wi-Fi บนหน้าภาพรวม').inputValue(), 'wifi2')
    assert.equal(await page.getByLabel('Ethernet บนหน้าภาพรวม').inputValue(), 'lan')
    assert.equal(await page.getByLabel('แบบละเอียด').isChecked(), true)
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    const otherWifi = page
      .locator('.traffic-card')
      .filter({ has: page.getByRole('heading', { name: 'Wi-Fi USB', exact: true }) })
    await otherWifi
      .getByText('ไม่ได้ติดตามการ์ดนี้', { exact: true })
      .first()
      .waitFor({ timeout: 2000 })
    assert.deepEqual((await page.evaluate(() => window.fixture.monitoredIds)).sort(), [
      'lan',
      'wifi'
    ])
    await page.getByRole('button', { name: 'ดูรายละเอียด Wi-Fi USB' }).click()
    await page.waitForFunction(() => document.activeElement?.id === 'adapter-detail-wifi2')
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend)
    await page.addInitScript(() => localStorage.setItem('twinether.ui-preferences.v1', '{bad'))
    await page.goto(url)
    await page.getByRole('heading', { name: 'เลือกรูปแบบการแสดงผล' }).waitFor()
    await page.getByRole('button', { name: 'ข้ามขั้นตอนนี้' }).click()
    await page.getByRole('button', { name: 'ข้ามการเลือกคู่' }).click()
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    await page.evaluate(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'twinether.ui-preferences.v1') throw new Error('storage blocked')
        return original.call(this, key, value)
      }
    })
    await page.getByLabel('แบบละเอียด').check()
    await page
      .getByRole('alert')
      .getByText('บันทึกหรืออ่านการตั้งค่าไม่สำเร็จ ค่าอาจไม่อยู่หลังปิดแอป')
      .waitFor()
    assert.equal(await page.getByLabel('แบบละเอียด').isChecked(), true)
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend)
    await page.addInitScript(() =>
      localStorage.setItem(
        'twinether.ui-preferences.v1',
        JSON.stringify({ completed: true, detail: 'summary', wifiId: 'missing', ethernetId: 'lan' })
      )
    )
    await page.goto(url)
    await page.getByText('ไม่พบ Wi-Fi ที่เลือก', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    assert.equal(await page.getByLabel('Wi-Fi บนหน้าภาพรวม').inputValue(), 'missing')
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend, { status: 'unavailable' })
    await page.goto(url)
    await page.getByRole('button', { name: 'ข้ามขั้นตอนนี้' }).click()
    await page.getByText('ยังอ่านรายการการ์ดไม่ได้ ข้ามและเลือกภายหลังในตั้งค่าได้').waitFor()
    await page.getByRole('button', { name: 'ข้ามการเลือกคู่' }).click()
    await page.getByRole('heading', { name: 'ยังเชื่อมต่อ Agent ไม่ได้' }).waitFor()
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    await page.getByRole('heading', { name: 'ตั้งค่า', exact: true }).waitFor()
    assert.deepEqual(await page.evaluate(() => window.fixture), { starts: 0, routeWrites: 0 })
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend, { single: true })
    await page.goto(url)
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await page
      .getByLabel('Wi-Fi บนหน้าภาพรวม')
      .locator('option[value="wifi"]')
      .waitFor({ state: 'attached' })
    assert.equal(await page.getByLabel('Wi-Fi บนหน้าภาพรวม').inputValue(), 'wifi')
    assert.equal(await page.getByLabel('Ethernet บนหน้าภาพรวม').inputValue(), '')
    await page.getByRole('button', { name: 'เริ่มใช้งาน' }).click()
    await page.getByText('ยังไม่ได้เลือก Ethernet', { exact: true }).waitFor()
    await context.close()
  }
  console.log(
    'UI preferences: onboarding/skip/persistence/storage failure/missing pair/drill-down/axe passed'
  )
} finally {
  await browser.close()
  server.close()
}
