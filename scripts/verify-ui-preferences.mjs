import { chooseSelectOption, readSelectValue, waitForSelectValue } from './ui-select.mjs'
// Renderer-only preference checks; the bridge is entirely simulated.
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath, pathToFileURL } from 'node:url'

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
  if (options.system)
    adapters.push({
      ...adapters[0],
      id: 'virtual',
      name: 'Virtual',
      type: 'other',
      isPhysical: false
    })
  window.fixture = { starts: 0, routeWrites: 0 }
  const portalFocusListeners = new Set()
  window.emitPortalFocus = () => portalFocusListeners.forEach((listener) => listener())
  window.backend = {
    onPortalDnsFocus: (listener) => {
      portalFocusListeners.add(listener)
      return () => portalFocusListeners.delete(listener)
    },
    getBackendStatus: async () => options.status ?? 'ready',
    onBackendStatusChanged: () => () => {},
    restartBackend: async () => {},
    getNetworkInterfaces: async () =>
      options.single ? adapters.filter((a) => a.id === 'wifi') : adapters,
    getSavedSelection: async () => ['wifi', 'lan'],
    saveSelection: async (ids) => {
      window.fixture.savedSelection = ids
    },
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
    await page.getByRole('heading', { name: 'อยากดูข้อมูลแบบไหน?' }).waitFor()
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
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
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
    assert.equal(await readSelectValue(page.getByLabel('Wi-Fi บนหน้าภาพรวม')), 'wifi')
    await chooseSelectOption(page.getByLabel('Wi-Fi บนหน้าภาพรวม'), '')
    await chooseSelectOption(page.getByLabel('Ethernet บนหน้าภาพรวม'), '')
    await page.getByRole('button', { name: 'เริ่มใช้งาน', exact: true }).click()
    await page.getByText('ยังไม่ได้เลือก Wi-Fi', { exact: true }).waitFor()
    assert.equal(await page.locator('.traffic-card').count(), 2)
    for (const card of await page.locator('.traffic-card').all()) {
      assert.equal(await card.getByRole('img', { name: 'ไม่มีข้อมูล traffic' }).count(), 1)
      assert.match(await card.locator('[data-rate=download]').innerText(), /—/)
      assert.match(await card.locator('[data-health=internet]').innerText(), /ยังไม่ทราบ/)
      assert.doesNotMatch(await card.innerText(), /เชื่อมต่อแล้ว|ตรวจผ่าน/)
    }
    assert.deepEqual(await page.evaluate(() => window.fixture), { starts: 0, routeWrites: 0 })
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    const settingsTheme = page.getByLabel('ธีม', { exact: true })
    const topTheme = page.getByRole('switch', { name: 'โหมดมืด', exact: true })
    // The contrast loop above changes the DOM directly; restore the controlled theme first.
    await page.evaluate(
      (checked) => {
        document.documentElement.dataset.theme = checked ? 'dark' : 'light'
      },
      (await topTheme.getAttribute('aria-checked')) === 'true'
    )
    const initialTheme = await page.evaluate(() => document.documentElement.dataset.theme)
    assert.equal(
      await topTheme.locator(initialTheme === 'dark' ? '.lucide-sun' : '.lucide-moon').count(),
      1
    )
    await chooseSelectOption(settingsTheme, initialTheme === 'dark' ? 'light' : 'dark')
    assert.notEqual(await page.evaluate(() => document.documentElement.dataset.theme), initialTheme)
    assert.equal(
      await topTheme.locator(initialTheme === 'dark' ? '.lucide-moon' : '.lucide-sun').count(),
      1
    )
    assert.equal(
      await readSelectValue(settingsTheme),
      (await topTheme.getAttribute('aria-checked')) === 'true' ? 'dark' : 'light'
    )
    await topTheme.click()
    assert.equal(
      await readSelectValue(settingsTheme),
      (await topTheme.getAttribute('aria-checked')) === 'true' ? 'dark' : 'light'
    )
    await chooseSelectOption(page.getByLabel('Wi-Fi คู่หลัก'), 'wifi2')
    await chooseSelectOption(page.getByLabel('Ethernet คู่หลัก'), 'lan')
    await chooseSelectOption(page.getByLabel('รายละเอียดหน้าภาพรวม'), 'detailed')
    await page.getByRole('button', { name: 'ดูขั้นตอนเริ่มต้นอีกครั้ง' }).click()
    assert.equal(await page.getByLabel('แบบละเอียด').isChecked(), true)
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    assert.equal(await readSelectValue(page.getByLabel('Wi-Fi บนหน้าภาพรวม')), 'wifi2')
    assert.equal(await readSelectValue(page.getByLabel('Ethernet บนหน้าภาพรวม')), 'lan')
    await page.getByRole('button', { name: 'เริ่มใช้งาน', exact: true }).click()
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
    assert.equal(await readSelectValue(page.getByLabel('Wi-Fi คู่หลัก')), 'wifi2')
    assert.equal(await readSelectValue(page.getByLabel('Ethernet คู่หลัก')), 'lan')
    assert.equal(await readSelectValue(page.getByLabel('รายละเอียดหน้าภาพรวม')), 'detailed')
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    const otherWifi = page.locator('.traffic-card').filter({ hasText: 'Wi-Fi USB' })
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
    await page.goto(url)
    await page.getByRole('heading', { name: 'อยากดูข้อมูลแบบไหน?' }).waitFor()
    await page.evaluate(() => window.emitPortalFocus())
    assert.equal(await page.getByRole('dialog').count(), 1)
    await page.getByRole('button', { name: 'ข้ามการตั้งค่า' }).click()
    const portal = page.getByRole('dialog', { name: 'Portal DNS' })
    await portal.waitFor()
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )
    assert.equal(await page.getByRole('dialog').count(), 1)
    assert.equal(
      await page.evaluate(() =>
        document.querySelector('[role=dialog]')?.contains(document.activeElement)
      ),
      true
    )
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend)
    await page.goto(`${url}/?view=portal`)
    await page.getByRole('heading', { name: 'อยากดูข้อมูลแบบไหน?' }).waitFor()
    assert.equal(await page.getByRole('dialog').count(), 1)
    await page.getByRole('button', { name: 'ข้ามการตั้งค่า' }).click()
    await page.getByRole('dialog', { name: 'Portal DNS' }).waitFor()
    assert.equal(await page.getByRole('dialog').count(), 1)
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend)
    await page.addInitScript(() => localStorage.setItem('twinether.ui-preferences.v1', '{bad'))
    await page.goto(url)
    await page.getByRole('heading', { name: 'อยากดูข้อมูลแบบไหน?' }).waitFor()
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มใช้งาน', exact: true }).click()
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    await page.evaluate(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'twinether.ui-preferences.v1') throw new Error('storage blocked')
        return original.call(this, key, value)
      }
    })
    await chooseSelectOption(page.getByLabel('รายละเอียดหน้าภาพรวม'), 'detailed')
    await page
      .getByRole('alert')
      .getByText('บันทึกหรืออ่านการตั้งค่าไม่สำเร็จ ค่าอาจไม่อยู่หลังปิดแอป')
      .waitFor()
    assert.equal(await readSelectValue(page.getByLabel('รายละเอียดหน้าภาพรวม')), 'detailed')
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
    await page.getByText('ไม่พบ Wi-Fi ที่เลือก · ตรวจการเชื่อมต่อหรือเลือกคู่ในตั้งค่า', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    assert.equal(await readSelectValue(page.getByLabel('Wi-Fi คู่หลัก')), 'missing')
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend, { status: 'unavailable' })
    await page.goto(url)
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await page.getByText('ยังอ่านรายการการ์ดไม่ได้ ข้ามและเลือกภายหลังในตั้งค่าได้').waitFor()
    await page.getByRole('button', { name: 'เริ่มใช้งาน', exact: true }).click()
    await page.getByText('ยังเริ่มติดตามไม่ได้ ตรวจ Agent และเลือก adapter ที่พร้อมก่อน', { exact: true }).waitFor()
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
    await waitForSelectValue(page
      .getByLabel('Wi-Fi บนหน้าภาพรวม'), 'wifi')
    assert.equal(await readSelectValue(page.getByLabel('Wi-Fi บนหน้าภาพรวม')), 'wifi')
    assert.equal(await readSelectValue(page.getByLabel('Ethernet บนหน้าภาพรวม')), '')
    await page.getByRole('button', { name: 'เริ่มใช้งาน' }).click()
    await page.getByText('ยังไม่ได้เลือก Ethernet', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    await page.getByRole('tab', { name: 'Ethernet', exact: true }).click()
    const emptyPanel = page.getByRole('tabpanel')
    await emptyPanel.getByText('ไม่พบ adapter', { exact: true }).waitFor()
    for (const selector of [
      '.gateway-health:not(.dns-health):not(.internet-health):not(.packet-loss-health)',
      '.dns-health',
      '.internet-health',
      '.packet-loss-health'
    ]) {
      const row = emptyPanel.locator(selector)
      assert.equal(await row.count(), 1)
      assert.match(await row.innerText(), /ไม่ทราบ/)
      assert.doesNotMatch(
        await row.locator('.gateway-result').innerText(),
        /ตอบสนอง|DNS OK|Internet OK|0%/
      )
    }
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend, { system: true })
    await page.addInitScript(() =>
      localStorage.setItem(
        'twinether.ui-preferences.v1',
        JSON.stringify({ completed: true, detail: 'summary', wifiId: 'wifi', ethernetId: 'lan' })
      )
    )
    await page.goto(url)
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    await page.getByRole('tab', { name: 'Adapter อื่น' }).click()
    await page.getByRole('checkbox', { name: 'ติดตาม Virtual' }).check()
    assert.deepEqual(await page.evaluate(() => window.fixture.savedSelection), [
      'wifi',
      'lan',
      'virtual'
    ])
    await page.getByRole('tab', { name: 'Wi-Fi' }).click()
    for (const width of [768, 520]) {
      await page.setViewportSize({ width, height: 900 })
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        `diagnostics ${width}px`
      )
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      assert.deepEqual(
        result.violations.map((violation) => violation.id),
        [],
        `diagnostics ${width}px`
      )
    }
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend, { status: 'unavailable' })
    await page.addInitScript(() =>
      localStorage.setItem(
        'twinether.ui-preferences.v1',
        JSON.stringify({ completed: true, detail: 'summary', wifiId: 'wifi', ethernetId: 'lan' })
      )
    )
    await page.goto(url)
    await page.getByText('อ่านข้อมูล Wi-Fi ไม่ได้', { exact: true }).waitFor()
    assert.equal(await page.getByText('กำลังอ่าน Wi-Fi', { exact: true }).count(), 0)
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend, { status: 'starting' })
    await page.addInitScript(() =>
      localStorage.setItem(
        'twinether.ui-preferences.v1',
        JSON.stringify({ completed: true, detail: 'summary', wifiId: null, ethernetId: null })
      )
    )
    await page.goto(url)
    await page.getByText('กำลังเชื่อมต่อ Agent…', { exact: true }).waitFor()
    assert.equal(await page.getByText('ยังเริ่มติดตามไม่ได้ ตรวจ Agent และเลือก adapter ที่พร้อมก่อน', { exact: true }).count(), 0)
    assert.equal(
      await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).isDisabled(),
      true
    )
    assert.deepEqual(await page.evaluate(() => window.fixture), { starts: 0, routeWrites: 0 })
    await context.close()
  }
  {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript(installBackend)
    await page.goto(url)
    await page.getByRole('button', { name: 'ข้ามการตั้งค่า' }).click()
    await page.getByRole('heading', { name: 'ภาพรวมเครือข่าย' }).waitFor()
    assert.equal(await page.getByRole('dialog').count(), 0)
    assert.deepEqual(await page.evaluate(() => window.fixture), { starts: 0, routeWrites: 0 })
    await context.close()
  }
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      colorScheme: 'dark',
      reducedMotion: 'reduce'
    })
    const actual = await context.newPage()
    await actual.addInitScript(installBackend)
    await actual.addInitScript(() => {
      const original = window.backend.getRouteStatus
      window.backend.getRouteStatus = async () => ({
        ...(await original()),
        winnerId: 'lan',
        interfaces: [{ id: 'wifi' }, { id: 'lan' }],
        autoPending: { present: false }
      })
      const readAdapters = window.backend.getNetworkInterfaces
      window.backend.getNetworkInterfaces = async () =>
        (await readAdapters()).filter((adapter) => adapter.id !== 'wifi2')
    })
    await actual.addInitScript(() => {
      localStorage.setItem('twinether.theme', 'dark')
      localStorage.setItem(
        'twinether.ui-preferences.v1',
        JSON.stringify({ completed: true, detail: 'summary', wifiId: 'wifi', ethernetId: 'lan' })
      )
    })
    await actual.goto(url)
    await actual.locator('.traffic-card').first().waitFor()
    const reference = await context.newPage()
    await reference.goto(
      pathToFileURL(path.resolve('src/renderer/prototype/twinether-ui-prototype.html')).href
    )
    await reference.locator('#skip').click()
    await Promise.all([
      actual.evaluate(() => document.fonts.ready),
      reference.evaluate(() => document.fonts.ready)
    ])
    for (const [actualSelector, referenceSelector] of [
      ['.sidebar', '.rail'],
      ['.topbar', '.top'],
      ['.page-heading', '.heading'],
      ['.traffic-card', '.network'],
      ['.prototype-network-head', '.network-head'],
      ['.prototype-throughput', '.throughput'],
      ['.prototype-chart', '.chart'],
      ['.prototype-chart-labels', '.chart-labels'],
      ['.prototype-health', '.health']
    ]) {
      const a = await actual.locator(actualSelector).first().boundingBox()
      const b = await reference.locator(referenceSelector).first().boundingBox()
      for (const key of ['x', 'y', 'width', 'height']) {
        assert.ok(
          Math.abs(a[key] - b[key]) <= 1,
          `${actualSelector} ${key}: ${a[key]} vs ${b[key]}`
        )
      }
    }
    for (const [actualKey, referenceKey] of [
      ['--bg', '--bg'],
      ['--rail', '--rail'],
      ['--solid', '--surface'],
      ['--raised', '--raised'],
      ['--line', '--border'],
      ['--brand', '--accent'],
      ['--action', '--accent-line']
    ]) {
      const a = await actual.evaluate(
        (key) => getComputedStyle(document.documentElement).getPropertyValue(key).trim(),
        actualKey
      )
      const b = await reference.evaluate(
        (key) => getComputedStyle(document.documentElement).getPropertyValue(key).trim(),
        referenceKey
      )
      assert.equal(a, b, `prototype token ${actualKey}`)
    }
    for (const [name, pageId, title] of [
      ['เส้นทาง', 'route', 'สลับเส้นทางด้วยตัวเอง'],
      ['วินิจฉัย', 'diagnose', 'Wi-Fi'],
      ['เหตุการณ์', 'events', 'เหตุการณ์ล่าสุด'],
      ['ตั้งค่า', 'settings', 'การแสดงผล']
    ]) {
      await actual.getByRole('button', { name, exact: true }).click()
      await reference.locator(`[data-page=${pageId}]`).click()
      const a = await actual
        .getByRole('heading', { name: title, exact: true })
        .first()
        .locator('xpath=ancestor::article[1]')
        .boundingBox()
      const b = await reference
        .getByRole('heading', { name: title, exact: true })
        .first()
        .locator('xpath=ancestor::section[1]')
        .boundingBox()
      for (const key of ['x', 'y', 'width', 'height']) {
        assert.ok(Math.abs(a[key] - b[key]) <= 2, `${name} ${key}: ${a[key]} vs ${b[key]}`)
      }
      if (name === 'เส้นทาง') {
        const actualAuto = await actual
          .getByRole('heading', { name: 'Auto failover', exact: true })
          .locator('xpath=ancestor::article[1]')
          .boundingBox()
        const referenceAuto = await reference
          .getByRole('heading', { name: 'Auto failover', exact: true })
          .locator('xpath=ancestor::section[1]')
          .boundingBox()
        for (const key of ['x', 'y', 'width', 'height']) {
          assert.ok(
            Math.abs(actualAuto[key] - referenceAuto[key]) <= 2,
            `Auto ${key}: ${actualAuto[key]} vs ${referenceAuto[key]}`
          )
        }
      }
    }
    const compareModal = async (actualDialog, referenceDialog) => {
      const a = await actualDialog.boundingBox()
      const b = await referenceDialog.boundingBox()
      assert.ok(Math.abs(a.width - b.width) <= 1, `dialog width: ${a.width} vs ${b.width}`)
      assert.ok(Math.abs(a.x + a.width / 2 - b.x - b.width / 2) <= 1, 'dialog horizontal center')
      assert.ok(Math.abs(a.y + a.height / 2 - b.y - b.height / 2) <= 1, 'dialog vertical center')
    }
    await actual.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
    await reference.locator('[data-page=route]').click()
    await actual.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
    await reference.locator('#route-preview').click()
    await compareModal(
      actual.getByRole('alertdialog'),
      reference.locator('#route-modal .modal-card')
    )
    await actual.keyboard.press('Escape')
    await reference.locator('#route-cancel').click()
    await actual.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
    await reference.locator('#failover-preview').click()
    await compareModal(
      actual.getByRole('dialog', { name: 'Auto failover และ recovery' }),
      reference.locator('.prototype-modal:not([hidden]) .flow-card')
    )
    await actual.keyboard.press('Escape')
    await reference.locator('.prototype-modal:not([hidden]) [data-a=close]').click()
    await actual.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    await reference.locator('[data-page=diagnose]').click()
    await actual.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
    await reference.locator('#portal-preview').click()
    await compareModal(
      actual.getByRole('dialog', { name: 'Portal DNS' }),
      reference.locator('.prototype-modal:not([hidden]) .flow-card')
    )
    await actual.keyboard.press('Escape')
    await reference.locator('.prototype-modal:not([hidden]) [data-a=close]').click()
    await actual.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await reference.locator('[data-page=home]').click()
    await actual.setViewportSize({ width: 768, height: 1000 })
    await reference.setViewportSize({ width: 768, height: 1000 })
    for (const [actualSelector, referenceSelector] of [
      ['.sidebar', '.rail'],
      ['.topbar', '.top'],
      ['.traffic-card', '.network']
    ]) {
      const a = await actual.locator(actualSelector).first().boundingBox()
      const b = await reference.locator(referenceSelector).first().boundingBox()
      for (const key of ['x', 'y', 'width', 'height'])
        assert.ok(
          Math.abs(a[key] - b[key]) <= 2,
          `768px ${actualSelector} ${key}: ${a[key]} vs ${b[key]}`
        )
    }
    for (const [name, pageId, title] of [
      ['เส้นทาง', 'route', 'สลับเส้นทางด้วยตัวเอง'],
      ['วินิจฉัย', 'diagnose', 'Wi-Fi'],
      ['เหตุการณ์', 'events', 'เหตุการณ์ล่าสุด'],
      ['ตั้งค่า', 'settings', 'การแสดงผล']
    ]) {
      await actual.getByRole('button', { name, exact: true }).click()
      await reference.locator(`[data-page=${pageId}]`).click()
      const a = await actual
        .getByRole('heading', { name: title, exact: true })
        .first()
        .locator('xpath=ancestor::article[1]')
        .boundingBox()
      const b = await reference
        .getByRole('heading', { name: title, exact: true })
        .first()
        .locator('xpath=ancestor::section[1]')
        .boundingBox()
      for (const key of ['x', 'y', 'width'])
        assert.ok(Math.abs(a[key] - b[key]) <= 2, `768px ${name} ${key}: ${a[key]} vs ${b[key]}`)
    }
    await actual.evaluate(() => {
      document.documentElement.dataset.theme = 'light'
    })
    await reference.evaluate(() => {
      document.documentElement.dataset.theme = 'light'
    })
    for (const [actualKey, referenceKey] of [
      ['--bg', '--bg'],
      ['--rail', '--rail'],
      ['--solid', '--surface'],
      ['--raised', '--raised'],
      ['--line', '--border'],
      ['--brand', '--accent'],
      ['--action', '--accent-line']
    ]) {
      const a = await actual.evaluate(
        (key) => getComputedStyle(document.documentElement).getPropertyValue(key).trim(),
        actualKey
      )
      const b = await reference.evaluate(
        (key) => getComputedStyle(document.documentElement).getPropertyValue(key).trim(),
        referenceKey
      )
      assert.equal(a, b, `light prototype token ${actualKey}`)
    }
    await context.close()
  }
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      colorScheme: 'dark'
    })
    const actual = await context.newPage()
    await actual.addInitScript(installBackend)
    await actual.goto(url)
    const reference = await context.newPage()
    await reference.goto(
      pathToFileURL(path.resolve('src/renderer/prototype/twinether-ui-prototype.html')).href
    )
    await Promise.all([
      actual.evaluate(() => document.fonts.ready),
      reference.evaluate(() => document.fonts.ready)
    ])
    const a = await actual.getByRole('dialog').boundingBox()
    const b = await reference.locator('#onboarding .dialog').boundingBox()
    for (const key of ['x', 'y', 'width', 'height']) {
      assert.ok(Math.abs(a[key] - b[key]) <= 2, `onboarding 1 ${key}: ${a[key]} vs ${b[key]}`)
    }
    await actual.getByRole('radio', { name: 'แบบละเอียด' }).check()
    await actual.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    const wifi = actual.getByLabel('Wi-Fi บนหน้าภาพรวม')
    const ethernet = actual.getByLabel('Ethernet บนหน้าภาพรวม')
    await waitForSelectValue(wifi, 'wifi')
    const wideWifi = await wifi.boundingBox()
    const wideEthernet = await ethernet.boundingBox()
    assert.ok(wideWifi.x < wideEthernet.x && wideWifi.y === wideEthernet.y)
    await chooseSelectOption(wifi, 'wifi2')
    await actual.getByRole('button', { name: 'ย้อนกลับ', exact: true }).click()
    assert.equal(await actual.getByRole('radio', { name: 'แบบละเอียด' }).isChecked(), true)
    await actual.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    assert.equal(await readSelectValue(wifi), 'wifi2')
    await actual.setViewportSize({ width: 420, height: 650 })
    const narrowWifi = await wifi.boundingBox()
    const narrowEthernet = await ethernet.boundingBox()
    assert.ok(narrowWifi.x === narrowEthernet.x && narrowWifi.y < narrowEthernet.y)
    await actual.getByRole('button', { name: 'ไว้ทีหลัง', exact: true }).click()
    await actual.getByRole('dialog').waitFor({ state: 'hidden' })
    const savedPreferences = await actual.evaluate(() =>
      JSON.parse(localStorage.getItem('twinether.ui-preferences.v1'))
    )
    assert.deepEqual(savedPreferences, {
      completed: true,
      detail: 'detailed',
      wifiId: null,
      ethernetId: null
    })
    assert.deepEqual(await actual.evaluate(() => window.fixture), { starts: 0, routeWrites: 0 })
    await context.close()
  }
  console.log(
    'UI preferences: onboarding/skip/persistence/storage failure/missing pair/drill-down/axe passed'
  )
} finally {
  await browser.close()
  server.close()
}
