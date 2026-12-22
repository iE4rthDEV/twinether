// Checks the built renderer in Microsoft Edge with a mocked bridge. No Windows setting changes.
import AxeBuilder from '@axe-core/playwright'
import react from '@vitejs/plugin-react'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'
import * as live from './ui/live-app.mjs'
import { installMockBridge } from './ui/mock-bridge.mjs'

const project = fileURLToPath(new URL('..', import.meta.url))
const appRoot = path.join(project, 'out/renderer')
const harnessRoot = path.join(project, 'out/ui-harness')
const SECTIONS = [
  'หน้าหลัก',
  'สลับเส้นทาง',
  'ตรวจปัญหา',
  'Wi-Fi ที่ต้องล็อกอิน',
  'ประวัติ',
  'ตั้งค่า'
]
const PREFERENCES_KEY = 'twinether.ui-preferences.v1'
const CONTENT_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

async function serve(root) {
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(request.url.split('?')[0])
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname)
    try {
      const data = fs.readFileSync(file)
      response.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(file)] ?? 'text/plain' })
      response.end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}

await build({
  configFile: false,
  logLevel: 'warn',
  root: path.join(project, 'tests/ui'),
  plugins: [react()],
  build: {
    outDir: harnessRoot,
    emptyOutDir: true,
    rollupOptions: { input: path.join(project, 'tests/ui/portal-harness.html') }
  }
})
const app = await serve(appRoot)
const harness = await serve(harnessRoot)
const browser = await chromium.launch({ channel: 'msedge', headless: true })

async function open(url, { overrides, theme, preferences = {}, hold, fail } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 680 },
    reducedMotion: 'reduce'
  })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(installMockBridge, overrides)
  if (theme)
    await page.addInitScript((value) => localStorage.setItem('twinether.theme', value), theme)
  // Null starts like a new user, text is stored as it is, and an object changes the usual values.
  if (preferences !== null)
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [
        PREFERENCES_KEY,
        typeof preferences === 'string'
          ? preferences
          : JSON.stringify({
              completed: true,
              detail: 'summary',
              wifiId: 'wifi',
              ethernetId: 'lan',
              ...preferences
            })
      ]
    )
  if (hold) await page.addInitScript((name) => window.fixture.hold(name), hold)
  if (fail) await page.addInitScript((name) => window.fixture.fail.add(name), fail)
  await page.clock.install()
  await page.goto(url)
  return { page, errors, context }
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true })
const pane = (page) => page.getByRole('complementary', { name: 'แถบเมนู' })
/** Matches "Wi-Fi" and also "Wi-Fi (adapter name)". */
const lane = (page, title) => page.getByRole('region', { name: new RegExp(`^${title}\\b`) })
const summaryTitle = (page, text) => page.locator('[data-summary]').getByText(text, { exact: true })
const count = (page, name) => page.evaluate((method) => window.fixture.count(method), name)

async function startMonitoring(page) {
  await button(page, 'เริ่มติดตาม').click()
  await button(page, 'หยุดติดตาม').waitFor()
}

async function openRouting(overrides) {
  const opened = await open(app.url, { overrides })
  await button(opened.page, 'สลับเส้นทาง').click()
  await heading(opened.page, 'สลับเส้นทาง').waitFor()
  await opened.page.getByRole('radio').first().waitFor()
  return opened
}
const choice = (page, id) => page.locator(`[data-route-choice=${id}]`)
const autoPanel = (page) => page.getByRole('region', { name: 'สลับอัตโนมัติ (Auto Failover)' })
const focused = (page, text) =>
  page.waitForFunction((value) => document.activeElement?.textContent === value, text)

async function switchToEthernet(page) {
  await page.getByRole('radio', { name: 'ใช้ Ethernet' }).check()
  await button(page, 'ตรวจสอบก่อนสลับ').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
}

async function choosePair(page) {
  const panel = autoPanel(page)
  await panel.getByRole('button', { name: 'ดูรายละเอียด' }).click()
  for (const [label, option] of [
    ['เส้นหลักที่ต้องการ', 'Wi-Fi'],
    ['เส้นสำรอง', 'Ethernet']
  ]) {
    await panel.getByRole('combobox', { name: label }).click()
    await page.getByRole('option', { name: option }).click()
  }
}

async function assertAccessible(page, label) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  assert.deepEqual(
    violations.map((item) => item.id),
    [],
    label
  )
}

const routeWith = (overrides) => ({
  available: true,
  winnerId: 'wifi',
  interfaces: ['lan', 'wifi'].map((id, index) => ({
    id,
    index,
    metric: 10,
    automatic: false,
    routeMetric: 10,
    effective: 20
  })),
  pending: { present: false },
  autoPending: { present: false },
  lastResult: null,
  ...overrides
})
const autoWith = (overrides) => ({
  phase: 'off',
  reason: '',
  preferredId: null,
  backupId: null,
  targetId: null,
  winnerId: 'wifi',
  cooldownRemainingMs: 0,
  events: [],
  ...overrides
})

async function openPortal(overrides) {
  const opened = await open(app.url, { overrides })
  await button(opened.page, 'Wi-Fi ที่ต้องล็อกอิน').click()
  await heading(opened.page, 'Wi-Fi ที่ต้องล็อกอิน').waitFor()
  await portalStatus(opened.page).getByText('อ่านสถานะไม่ได้').waitFor({ state: 'detached' })
  return opened
}
const portalStatus = (page) => page.getByRole('region', { name: 'สถานะกฎ DNS' })
const setWifi = (page, ssid) =>
  page.evaluate((value) => {
    window.fixture.wifi.ssid = value
  }, ssid)
const setCommandResult = (page, result) =>
  page.evaluate((value) => {
    window.fixture.commandResult = value
  }, result)
async function chooseWifiCard(page) {
  await page.getByRole('combobox', { name: 'การ์ด Wi-Fi' }).click()
  await page.getByRole('option', { name: 'Wi-Fi' }).click()
}

const savedPreferences = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFERENCES_KEY)

async function openHarness(overrides) {
  const opened = await open(`${harness.url}portal-harness.html`, { overrides })
  const { page } = opened
  /** Waits until the rendered hook state satisfies the condition, then returns nothing. */
  const until = (condition, argument) => page.waitForFunction(condition, argument)
  await until(() => window.harness?.portal.status && window.harness.hosts.info)
  const chooseWifi = async () => {
    await page.evaluate(() => window.harness.portal.choose('wifi'))
    await until(() => window.harness.portal.observation?.ssid === 'Dorm')
  }
  const fillForm = async () => {
    await chooseWifi()
    await page.evaluate(() => window.harness.portal.setHostname('login.example'))
    await until(() => window.harness.portal.canSave)
  }
  return { ...opened, until, chooseWifi, fillForm }
}

const officeProfile = {
  interfaceId: 'wifi',
  ssid: 'Office',
  hostname: 'login.example',
  dnsServer: '192.0.2.1',
  accessPoints: ['12:34:56:78:9a:bc'],
  phase: 'active'
}
const hostsCandidate = {
  portal: { enabled: true, phase: 'active', profiles: [officeProfile], history: [] },
  hosts: { state: 'candidate', candidate: 'login.example' }
}

/** Uses the states with the most notices, because they need the most room. */
async function checkEveryPage(theme) {
  const { page, errors, context } = await open(app.url, {
    theme,
    preferences: { detail: 'detailed' },
    overrides: {
      ...hostsCandidate,
      route: routeWith({ pending: { present: true, valid: false } }),
      captivePortal: { wifi: { status: 'login_required', httpStatus: 302 } }
    }
  })
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme)
  await startMonitoring(page)
  await page.clock.runFor(3000)
  for (const width of [1440, 1280, 1024, 768, 520]) {
    await page.setViewportSize({ width, height: 680 })
    for (const name of SECTIONS) {
      await button(page, name).click()
      await heading(page, name).waitFor()
      const label = `${theme} ${width} ${name}`
      await assertAccessible(page, label)
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${label} overflows`
      )
    }
  }
  await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
  for (const name of SECTIONS) {
    await button(page, name).click()
    await heading(page, name).waitFor()
    await assertAccessible(page, `${theme} ${name} without the Agent`)
  }
  assert.deepEqual(errors, [])
  await context.close()
}

const checks = {
  async 'changing section or theme keeps the session, graph history and events'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await page.clock.runFor(3000)
    await page.evaluate(() => {
      window.fixture.offline = ['lan']
    })
    await page.clock.runFor(2000)
    const session = await page.evaluate(() => window.fixture.session)
    // Four seconds of history draw a line about four sixtieths of the chart wide.
    const historyShare = () =>
      lane(page, 'Wi-Fi')
        .getByRole('img')
        .evaluate(
          (chart) =>
            chart.querySelector('path[stroke]').getBoundingClientRect().width / chart.clientWidth
        )
    const historyBefore = await historyShare()
    assert.ok(historyBefore > 0.05 && historyBefore < 0.2, `history is ${historyBefore}`)
    await button(page, 'ประวัติ').click()
    const eventRows = page.getByRole('list', { name: 'เหตุการณ์' }).getByRole('listitem')
    await eventRows.first().waitFor()
    const eventsBefore = await eventRows.allTextContents()
    for (const name of SECTIONS) {
      await button(page, name).click()
      await heading(page, name).waitFor()
      await page.waitForFunction(() => document.activeElement?.tagName === 'H1')
    }
    await page.getByRole('switch', { name: 'โหมดมืด' }).click()
    await button(page, 'ประวัติ').click()
    assert.deepEqual(await eventRows.allTextContents(), eventsBefore)
    await button(page, 'หน้าหลัก').click()
    assert.ok((await historyShare()) >= historyBefore)
    assert.equal(await page.evaluate(() => window.fixture.session), session)
    assert.equal(await count(page, 'startMonitoring'), 1)
    assert.equal(await count(page, 'stopMonitoring'), 0)
    for (const method of ['rollbackPortalHostsMigration', 'recoverPortalDns'])
      assert.equal(await count(page, method), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'a failed start is reported and a new session clears old events'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await page.clock.runFor(2000)
    await page.evaluate(() => {
      window.fixture.offline = ['lan']
    })
    await page.clock.runFor(2000)
    await button(page, 'หยุดติดตาม').click()
    await button(page, 'เริ่มติดตาม').waitFor()
    await page.evaluate(() => window.fixture.fail.add('startMonitoring'))
    await button(page, 'เริ่มติดตาม').click()
    await page.getByRole('alert').getByText('เริ่มติดตามไม่สำเร็จ ลองอีกครั้ง').waitFor()
    await button(page, 'ประวัติ').click()
    await page.getByRole('list', { name: 'เหตุการณ์' }).waitFor()
    await page.evaluate(() => window.fixture.fail.clear())
    await button(page, 'หน้าหลัก').click()
    await startMonitoring(page)
    await button(page, 'ประวัติ').click()
    await page.getByText('ยังไม่มีเหตุการณ์ในรอบนี้').waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'only a successful Agent restart resets the workspace'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await page.evaluate(() => {
      window.fixture.fail.add('restartBackend')
      window.fixture.setBackendStatus('unavailable')
    })
    const restart = pane(page).getByRole('button', { name: 'ลองเริ่มใหม่' })
    await restart.click()
    await page.getByText('เริ่มตัวตรวจเครือข่ายใหม่ไม่สำเร็จ ลองอีกครั้ง').waitFor()
    await button(page, 'หยุดติดตาม').waitFor()
    await page.evaluate(() => window.fixture.fail.clear())
    await restart.click()
    await page.getByText('ตัวตรวจเครือข่าย: พร้อม').waitFor()
    await summaryTitle(page, 'ยังไม่ได้เริ่มติดตาม').waitFor()
    await page.waitForFunction(() => document.activeElement?.tagName === 'H1')
    await startMonitoring(page)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'a Portal notification opens the Portal section'() {
    const direct = await open(`${app.url}?view=portal`)
    await heading(direct.page, 'Wi-Fi ที่ต้องล็อกอิน').waitFor()
    await direct.context.close()
    const { page, errors, context } = await open(app.url)
    await heading(page, 'หน้าหลัก').waitFor()
    await page.evaluate(() => window.fixture.focusPortal())
    await heading(page, 'Wi-Fi ที่ต้องล็อกอิน').waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'the pane is 240px with labels, and 48px with names and tooltips below 1008px'() {
    const { page, errors, context } = await open(app.url)
    await page.setViewportSize({ width: 1008, height: 680 })
    await page.waitForFunction(() => document.querySelector('aside').offsetWidth === 240)
    for (const name of SECTIONS) await pane(page).getByText(name, { exact: true }).waitFor()
    // Resizing must not drop keyboard focus.
    await button(page, 'ตั้งค่า').focus()
    await page.setViewportSize({ width: 1007, height: 680 })
    await page.waitForFunction(() => document.querySelector('aside').offsetWidth === 48)
    assert.equal(
      await page.evaluate(() => document.activeElement.getAttribute('aria-label')),
      'ตั้งค่า'
    )
    await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
    await page.getByRole('switch', { name: 'โหมดมืด' }).waitFor()
    await pane(page).getByRole('status').getByText('ตัวตรวจเครือข่าย: ไม่พร้อม').waitFor()
    for (const name of [...SECTIONS, 'ลองเริ่มใหม่']) {
      assert.equal(await pane(page).getByText(name, { exact: true }).count(), 0)
      await pane(page).getByRole('button', { name, exact: true }).focus()
      await page.getByRole('tooltip', { name, exact: true }).waitFor()
    }
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'the whole shell works from the keyboard'() {
    const { page, errors, context } = await open(app.url)
    await heading(page, 'หน้าหลัก').waitFor()
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'ข้ามไปเนื้อหาหลัก')
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'content')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'เริ่มติดตาม')
    await button(page, 'หน้าหลัก').focus()
    const order = []
    for (let index = 0; index < 7; index++) {
      order.push(await page.evaluate(() => document.activeElement.getAttribute('aria-label')))
      await page.keyboard.press('Tab')
    }
    assert.deepEqual(order, [...SECTIONS.slice(0, 5), 'โหมดมืด', 'ตั้งค่า'])
    await button(page, 'ประวัติ').focus()
    await page.keyboard.press('Enter')
    await heading(page, 'ประวัติ').waitFor()
    assert.equal(await button(page, 'ประวัติ').getAttribute('aria-current'), 'page')
    assert.equal(await page.locator('[aria-current=page]').count(), 1)
    const darkMode = page.getByRole('switch', { name: 'โหมดมืด' })
    const before = await darkMode.getAttribute('aria-checked')
    await darkMode.focus()
    await page.keyboard.press('Space')
    assert.notEqual(await darkMode.getAttribute('aria-checked'), before)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'home: the summary and both lanes fit at 1280x680, in both detail levels'() {
    const rowHeights = {}
    for (const detail of ['summary', 'detailed']) {
      const { page, errors, context } = await open(app.url, { preferences: { detail } })
      await startMonitoring(page)
      await page.clock.runFor(3000)
      await summaryTitle(page, 'ตรวจ Internet ผ่าน Wi-Fi สำเร็จ').waitFor()
      const [wifi, ethernet] = [lane(page, 'Wi-Fi'), lane(page, 'Ethernet')]
      const boxes = [await wifi.boundingBox(), await ethernet.boundingBox()]
      assert.ok(boxes[0].y < boxes[1].y, 'Wi-Fi is above Ethernet')
      assert.ok(boxes[1].y + boxes[1].height <= 680, `${detail}: Ethernet ends below the fold`)
      assert.equal(await page.evaluate(() => window.scrollY), 0)
      rowHeights[detail] = boxes.map((box) => box.height)
      assert.equal(await wifi.locator('[data-detail]').count(), detail === 'detailed' ? 2 : 0)
      if (detail === 'detailed') {
        assert.equal(await wifi.locator('[data-detail=latency]').innerText(), '20 ms')
        // The longest result text must not wrap and push the second lane down.
        await page.evaluate(() => {
          window.fixture.internet.wifi = { status: 'timeout', classification: 'local_error' }
        })
        await page.clock.runFor(16_000)
        await wifi.getByText('ตรวจจากเครื่องนี้ไม่ได้').waitFor()
        assert.equal((await wifi.boundingBox()).height, boxes[0].height)
        const { violations } = await new AxeBuilder({ page }).analyze()
        assert.deepEqual(
          violations.map((item) => item.id),
          []
        )
      }
      assert.deepEqual(errors, [])
      await context.close()
    }
    assert.deepEqual(rowHeights.detailed, rowHeights.summary, 'details must not move the lanes')
  },

  async 'home: 5 and 500 Mbps are drawn on one scale'() {
    const { page, errors, context } = await open(app.url, {
      overrides: { rates: { wifi: [500, 0], lan: [5, 0] } }
    })
    await startMonitoring(page)
    await page.clock.runFor(5000)
    await page.getByText('สเกลสูงสุด 500 Mbps ทั้งสองเส้น').waitFor()
    // Height of the download line above the bottom of its own chart, from 0 to 1.
    const level = (title) =>
      lane(page, title)
        .getByRole('img')
        .evaluate((chart) => {
          const area = chart.getBoundingClientRect()
          const line = chart.querySelector('path[stroke]').getBoundingClientRect()
          return (area.bottom - (line.top + line.bottom) / 2) / area.height
        })
    const [fast, slow] = [await level('Wi-Fi'), await level('Ethernet')]
    assert.ok(fast > 0.93, `500 Mbps is at ${fast}`)
    assert.ok(slow > 0 && slow < 0.07, `5 Mbps is at ${slow}`)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'home: only the lane Windows really uses is emphasized'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    const thickness = async () =>
      Promise.all(
        ['Wi-Fi', 'Ethernet'].map(async (title) =>
          Math.round((await lane(page, title).locator('[data-lane-line]').boundingBox()).height)
        )
      )
    const setRoute = async (route, auto = {}) => {
      await page.evaluate(
        ([nextRoute, nextAuto]) => {
          Object.assign(window.fixture.route, nextRoute)
          Object.assign(window.fixture.auto, nextAuto)
        },
        [route, auto]
      )
      await page.clock.runFor(16_000)
    }
    const used = page.getByText('Windows ใช้อยู่', { exact: true })
    await lane(page, 'Wi-Fi').getByText('Windows ใช้อยู่', { exact: true }).waitFor()
    assert.deepEqual(await thickness(), [6, 1])
    assert.equal(await page.getByText('สำรอง', { exact: true }).count(), 0)

    await setRoute({ winnerId: 'lan' })
    await lane(page, 'Ethernet').getByText('Windows ใช้อยู่', { exact: true }).waitFor()
    assert.equal(await used.count(), 1)
    assert.deepEqual(await thickness(), [1, 6])

    await setRoute({ winnerId: 'vpn' })
    await summaryTitle(page, 'Windows ใช้ การ์ดอื่น ซึ่งอยู่นอกคู่ที่แสดง').waitFor()
    assert.equal(await used.count(), 0)
    assert.deepEqual(await thickness(), [1, 1])

    await setRoute({ available: false, winnerId: null })
    await summaryTitle(page, 'ยังไม่ทราบว่า Windows ใช้เส้นไหน').waitFor()
    assert.equal(await page.getByText('ยังไม่ทราบเส้นที่ใช้', { exact: true }).count(), 2)
    assert.deepEqual(await thickness(), [1, 1])

    await setRoute(
      { available: true, winnerId: 'wifi', autoPending: { present: true, valid: true } },
      { phase: 'preferred', preferredId: 'wifi', backupId: 'lan', targetId: 'wifi' }
    )
    await lane(page, 'Ethernet').getByText('สำรอง', { exact: true }).waitFor()
    assert.equal(await page.getByText('สำรอง', { exact: true }).count(), 1)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'home: a failed check is separate from an unknown one, and only suggests a switch'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    const internet = lane(page, 'Wi-Fi').locator('[data-health=Internet] dd')
    const setInternet = async (sample) => {
      await page.evaluate((value) => {
        window.fixture.internet.wifi = value
      }, sample)
      await page.clock.runFor(16_000)
    }
    await setInternet({ status: 'probe_failed', classification: 'local_error' })
    await internet.getByText('ตรวจจากเครื่องนี้ไม่ได้').waitFor()
    assert.equal(await internet.getAttribute('data-tone'), 'unknown')
    await summaryTitle(page, 'กำลังรอผลตรวจของ Wi-Fi').waitFor()

    await setInternet({ status: 'timeout', classification: 'network_failure' })
    await internet.getByText('หมดเวลา').waitFor()
    assert.equal(await internet.getAttribute('data-tone'), 'problem')
    await summaryTitle(
      page,
      'ตรวจ Internet ผ่าน Wi-Fi ไม่สำเร็จ แต่ Ethernet ยังตรวจผ่าน'
    ).waitFor()
    await button(page, 'ดูเส้นทาง').click()
    await heading(page, 'สลับเส้นทาง').waitFor()
    await button(page, 'หน้าหลัก').click()

    await setInternet(undefined)
    await page.evaluate(() => {
      window.fixture.captivePortal.wifi = { status: 'login_required', httpStatus: 302 }
    })
    await page.clock.runFor(31_000)
    await summaryTitle(page, 'Wi-Fi นี้ต้องล็อกอิน').waitFor()
    await button(page, 'ตรวจ Wi-Fi').click()
    await heading(page, 'Wi-Fi ที่ต้องล็อกอิน').waitFor()
    assert.equal(await count(page, 'setPrimaryRoute'), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'home: old traffic and old or undated health are not shown as current'() {
    const { page, errors, context } = await open(app.url, { preferences: { detail: 'detailed' } })
    await startMonitoring(page)
    await page.clock.runFor(3000)
    const wifi = lane(page, 'Wi-Fi')
    await wifi.getByRole('img').waitFor()
    // Rewinding the wall clock must not hide that traffic stopped.
    const wall = await page.evaluate(() => Date.now())
    await page.evaluate(() => {
      window.fixture.pauseTraffic = true
    })
    await page.clock.setSystemTime(wall - 3_600_000)
    await page.clock.runFor(7000)
    await wifi.getByText('ข้อมูลเก่า รอข้อมูลใหม่').waitFor()
    assert.equal(await wifi.getByRole('img').count(), 0)
    assert.equal((await wifi.getByText('—', { exact: true }).count()) >= 2, true)
    await page.clock.setSystemTime(wall + 7000)
    await page.evaluate(() => {
      window.fixture.pauseTraffic = false
    })
    await page.clock.runFor(1500)
    await wifi.getByRole('img').waitFor()

    for (const checkedAt of ['frozen', null]) {
      await page.evaluate((value) => {
        window.fixture.healthCheckedAt = value === 'frozen' ? Date.now() : value
      }, checkedAt)
      await page.clock.runFor(70_000)
      for (const name of ['Gateway', 'DNS', 'Internet']) {
        const result = wifi.locator(`[data-health=${name}] dd`)
        assert.equal(await result.getAttribute('data-tone'), 'unknown', `${name} ${checkedAt}`)
      }
      await wifi.locator('[data-health=Internet]').getByText('ข้อมูลเก่า').waitFor()
      assert.equal(await wifi.locator('[data-detail=packet-loss]').innerText(), 'ข้อมูลเก่า')
      await summaryTitle(page, 'กำลังรอผลตรวจของ Wi-Fi').waitFor()
    }
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'home: packet loss warms up, counts failures, and resets after a reconnect'() {
    const { page, errors, context } = await open(app.url, { preferences: { detail: 'detailed' } })
    await startMonitoring(page)
    await page.clock.runFor(3000)
    const loss = (title) => lane(page, title).locator('[data-detail=packet-loss]')
    assert.equal(await loss('Ethernet').innerText(), 'ยังไม่ทราบ')
    await page.clock.runFor(52_000)
    await loss('Ethernet').getByText('0%', { exact: true }).waitFor()
    await loss('Wi-Fi').getByText('0%', { exact: true }).waitFor()

    // Traffic notices a short unplug before the slower adapter list does.
    await page.evaluate(() => {
      window.fixture.offline = ['lan']
    })
    await page.clock.runFor(1500)
    await lane(page, 'Ethernet').getByText('ไม่ได้เชื่อมต่อ', { exact: true }).first().waitFor()
    await loss('Ethernet').getByText('ยังไม่ทราบ', { exact: true }).waitFor()
    assert.equal(await loss('Wi-Fi').innerText(), '0%')
    await page.evaluate(() => {
      window.fixture.offline = []
    })
    await page.clock.runFor(1500)
    assert.equal(await loss('Ethernet').innerText(), 'ยังไม่ทราบ')
    await page.clock.runFor(55_000)
    await loss('Ethernet').getByText('0%', { exact: true }).waitFor()

    await page.evaluate(() => {
      window.fixture.gateway.lan = { status: 'no_reply' }
    })
    await page.clock.runFor(11_000)
    await lane(page, 'Ethernet').getByText('ไม่ตอบ ping').waitFor()
    assert.match(await loss('Ethernet').innerText(), /^[1-9][\d.]*%$/)
    assert.equal(await loss('Wi-Fi').innerText(), '0%')
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'home: losing the Agent leaves no lane connected or passing'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await page.clock.runFor(3000)
    await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
    await summaryTitle(page, 'ตัวตรวจเครือข่ายไม่พร้อม').waitFor()
    for (const title of ['Wi-Fi', 'Ethernet']) {
      await lane(page, title).getByText('ไม่ทราบสถานะ').waitFor()
      assert.equal(await lane(page, title).locator('[data-tone=ok]').count(), 0)
      assert.equal(await lane(page, title).getByRole('img').count(), 0)
    }
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'home: "nothing selected" appears only when that is known'() {
    const text = 'ยังไม่มีการ์ดที่เลือกติดตาม'
    const empty = await open(app.url, { overrides: { selection: [] } })
    await empty.page.getByText(text).waitFor()
    await button(empty.page, 'ไปเลือกในตั้งค่า').click()
    await heading(empty.page, 'ตั้งค่า').waitFor()
    await empty.context.close()

    const lost = await open(app.url, { overrides: { backendStatus: 'unavailable' } })
    await summaryTitle(lost.page, 'ตัวตรวจเครือข่ายไม่พร้อม').waitFor()
    assert.equal(await lost.page.getByText(text).count(), 0)
    assert.equal(await lost.page.getByText(/การ์ดอื่น|สเกลสูงสุด/).count(), 0)
    assert.equal(await lost.page.getByText('อ่านข้อมูลการ์ดไม่ได้').count(), 2)
    assert.equal(await button(lost.page, 'เลือกการ์ด Wi-Fi').count(), 0)
    await lost.context.close()

    const loading = await open(app.url, { hold: 'getNetworkInterfaces' })
    await loading.page.getByText('กำลังอ่านข้อมูลการ์ด').first().waitFor()
    assert.equal(await loading.page.getByText(text).count(), 0)
    await loading.context.close()
  },

  async 'home: a missing lane stays in place and links to settings without starting anything'() {
    const { page, errors, context } = await open(app.url, {
      preferences: { wifiId: null, ethernetId: 'removed' }
    })
    await lane(page, 'Wi-Fi').getByText('ยังไม่ได้เลือกการ์ด').waitFor()
    await lane(page, 'Ethernet').getByText('ไม่พบการ์ดที่เลือก').waitFor()
    await button(page, 'เลือกการ์ด Wi-Fi').click()
    await heading(page, 'ตั้งค่า').waitFor()
    assert.equal(await count(page, 'startMonitoring'), 0)
    assert.equal(await count(page, 'saveSelection'), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'the recovery notice is on every page and only links to the routing page'() {
    const { page, errors, context } = await open(app.url)
    const notice = page.getByRole('alert').filter({ hasText: 'มีค่าเส้นทางเดิมที่ต้องตรวจสอบ' })
    const setRoute = async (pending, autoPending, phase) => {
      await page.evaluate(
        ([nextPending, nextAuto, nextPhase]) => {
          Object.assign(window.fixture.route, { pending: nextPending, autoPending: nextAuto })
          window.fixture.auto.phase = nextPhase
        },
        [pending, autoPending, phase]
      )
      const reads = await count(page, 'getRouteStatus')
      await page.clock.runFor(15_000)
      assert.ok((await count(page, 'getRouteStatus')) > reads)
    }
    const saved = { present: true, valid: true }
    // A finished manual switch and a running Auto session also keep saved values.
    await setRoute({ ...saved, differsFromCurrent: true, target: 'lan' }, { present: false }, 'off')
    assert.equal(await notice.count(), 0)
    await setRoute({ present: false }, saved, 'preferred')
    assert.equal(await notice.count(), 0)
    await setRoute({ present: false }, saved, 'recovery')
    for (const name of SECTIONS) {
      await button(page, name).click()
      const restore = button(page, 'กู้ค่าเดิมของสลับอัตโนมัติ')
      await (name === 'สลับเส้นทาง' ? restore : notice).waitFor()
      // The link and the command never appear together.
      assert.equal(await notice.count(), name === 'สลับเส้นทาง' ? 0 : 1)
      assert.equal(await restore.count(), name === 'สลับเส้นทาง' ? 1 : 0)
    }
    await notice.getByRole('button', { name: 'ไปกู้ค่าเดิม' }).click()
    await heading(page, 'สลับเส้นทาง').waitFor()
    await button(page, 'หน้าหลัก').click()
    await setRoute({ present: true, valid: false }, { present: false }, 'off')
    await notice.getByText(/จะไม่เดาค่าที่ต้องคืน/).waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'routing: cancel, switch, then restore from the only restore button'() {
    const { page, errors, context } = await openRouting()
    const review = button(page, 'ตรวจสอบก่อนสลับ')
    const dialog = page.getByRole('alertdialog')
    await choice(page, 'wifi').getByText('Windows ใช้อยู่').waitFor()
    assert.equal(await review.isDisabled(), true)
    assert.equal(await page.getByRole('radio', { name: 'ใช้ Wi-Fi' }).isDisabled(), true)
    await page.getByRole('radio', { name: 'ใช้ Ethernet' }).check()
    await review.click()
    await dialog.waitFor()
    const text = await dialog.innerText()
    for (const effect of [
      /ตอนนี้: Wi-Fi/,
      /Metric/,
      /UAC/,
      /Connection ที่เปิดอยู่แล้ว/,
      /คืนค่าเดิมให้อัตโนมัติ/
    ])
      assert.match(text, effect)
    await focused(page, 'สลับไปใช้ Ethernet')
    await assertAccessible(page, 'route confirmation')
    await dialog.getByRole('button', { name: 'ยกเลิก' }).click()
    await dialog.waitFor({ state: 'detached' })
    await focused(page, 'ตรวจสอบก่อนสลับ')
    await review.click()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    assert.equal(await count(page, 'setPrimaryRoute'), 0, 'cancelling changes nothing')

    await review.click()
    await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
    await choice(page, 'lan').getByText('Windows ใช้อยู่').waitFor()
    await focused(page, 'สลับด้วยตัวเอง')
    assert.deepEqual(
      await page.evaluate(
        () => window.fixture.calls.find((c) => c.name === 'setPrimaryRoute').args
      ),
      ['lan']
    )
    await page.getByText(/^ตั้งเป็นเส้นหลักแล้ว/).waitFor()
    const status = page.getByRole('region', { name: 'สถานะตอนนี้' })
    assert.match(
      await status.innerText(),
      /ใช้ตอนนี้\s+Ethernet[\s\S]*TwinEther\s+Ethernet[\s\S]*ตรงกัน/
    )
    // Restorable values are normal after a switch, so this is not an alarm.
    const restore = page.getByRole('region', { name: 'คืนค่าเดิมได้' })
    await restore.getByText(/ขอสิทธิ์ Administrator \(UAC\)/).waitFor()
    await page.getByText('คืนค่าเดิมก่อน จึงสลับเส้นใหม่ได้', { exact: true }).waitFor()
    assert.equal(await page.getByRole('radio', { name: 'ใช้ Wi-Fi' }).isDisabled(), true)
    await assertAccessible(page, 'after a switch')

    await button(page, 'หน้าหลัก').click()
    await page.getByText(/คืนค่าเส้นทางเดิมได้ในหน้าสลับเส้นทาง/).waitFor()
    assert.equal(await button(page, 'คืนค่าเดิม').count(), 0)
    await button(page, 'สลับเส้นทาง').click()
    await button(page, 'คืนค่าเดิม').click()
    await choice(page, 'wifi').getByText('Windows ใช้อยู่').waitFor()
    await restore.waitFor({ state: 'detached' })
    assert.equal(await count(page, 'restoreRoute'), 1)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'routing: a refused, failed or unreadable switch is never shown as success'() {
    const unreadable = {
      available: false,
      reason: 'STATUS_FAILED',
      winnerId: null,
      interfaces: [],
      pending: { present: false },
      lastResult: null
    }
    for (const [routeCode, message, routeReadback] of [
      ['UAC_CANCELLED', /ยกเลิกการขอสิทธิ์ Administrator แล้ว/],
      ['UAC_TIMEOUT', /ไม่ได้ตอบหน้าต่าง UAC/],
      ['VERIFY_FAILED', /ระบบคืนค่าเดิมให้แล้ว/],
      ['READBACK_FAILED', /ยังตรวจยืนยันสถานะจาก Windows ไม่ได้/, unreadable],
      ['READBACK_FAILED', /ยังตรวจยืนยันสถานะจาก Windows ไม่ได้/, null]
    ]) {
      const { page, errors, context } = await openRouting({ routeCode, routeReadback })
      await switchToEthernet(page)
      await page.getByText(message).waitFor()
      assert.equal(await page.getByText(/^ตั้งเป็นเส้นหลักแล้ว/).count(), 0)
      const current = page.locator('[data-route-current]')
      if (routeReadback === undefined) {
        assert.equal(await choice(page, 'wifi').locator('[data-route-current]').count(), 1)
        assert.equal(await current.count(), 1)
      } else {
        assert.equal(await current.count(), 0, 'the old winner is not kept')
        assert.match(
          await page.getByRole('region', { name: 'สถานะตอนนี้' }).innerText(),
          /ใช้ตอนนี้\s+ยังไม่ทราบ/
        )
      }
      assert.deepEqual(errors, [])
      await context.close()
    }
  },

  async 'routing: old polls cannot replace a newer read or a command result'() {
    const { page, errors, context } = await openRouting()
    await page.evaluate(() => window.fixture.hold('getRouteStatus'))
    await page.clock.runFor(15_000)
    await page.evaluate(() => {
      window.fixture.route.winnerId = 'lan'
    })
    await page.clock.runFor(15_000)
    await choice(page, 'lan').getByText('Windows ใช้อยู่').waitFor()
    await page.evaluate(() => window.fixture.release('getRouteStatus'))
    await page.clock.runFor(100)
    assert.equal(await choice(page, 'lan').locator('[data-route-current]').count(), 1)

    await page.evaluate(() => {
      window.fixture.route.winnerId = 'wifi'
    })
    await page.clock.runFor(15_000)
    await choice(page, 'wifi').getByText('Windows ใช้อยู่').waitFor()
    await page.evaluate(() => window.fixture.hold('getRouteStatus'))
    await page.clock.runFor(15_000)
    await switchToEthernet(page)
    await choice(page, 'lan').getByText('Windows ใช้อยู่').waitFor()
    await page.evaluate(() => window.fixture.release('getRouteStatus'))
    await page.clock.runFor(100)
    assert.equal(await choice(page, 'lan').locator('[data-route-current]').count(), 1)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'routing: a confirmation follows new state and never survives losing the Agent'() {
    const { page, errors, context } = await openRouting()
    const dialog = page.getByRole('alertdialog')
    await page.getByRole('radio', { name: 'ใช้ Ethernet' }).check()
    await button(page, 'ตรวจสอบก่อนสลับ').click()
    await dialog.waitFor()
    await page.evaluate(() =>
      window.fixture.setRouting({
        route: { pending: { present: true, valid: true, differsFromCurrent: true, target: 'lan' } }
      })
    )
    await dialog.getByText('คืนค่าเดิมก่อน จึงสลับเส้นใหม่ได้').waitFor()
    assert.equal(await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).isDisabled(), true)
    await page.evaluate(() => window.fixture.setRouting({ route: { pending: { present: false } } }))
    await dialog.getByText('คืนค่าเดิมก่อน จึงสลับเส้นใหม่ได้').waitFor({ state: 'detached' })
    await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
    await dialog.waitFor({ state: 'detached' })
    await page.getByText('ตัวตรวจเครือข่ายไม่พร้อม จึงยังสลับเองไม่ได้').waitFor()
    await page.evaluate(() => window.fixture.setBackendStatus('ready'))
    await page
      .getByText('ตัวตรวจเครือข่ายไม่พร้อม จึงยังสลับเองไม่ได้')
      .waitFor({ state: 'detached' })
    assert.equal(await dialog.count(), 0, 'it does not reopen by itself')
    assert.equal(await count(page, 'setPrimaryRoute'), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'routing: saved values offer a restore only when they can be validated'() {
    for (const [pending, text, canRestore] of [
      [
        { present: true, valid: true, differsFromCurrent: true, target: 'lan' },
        /กลับไปใช้ค่าที่เก็บไว้/,
        true
      ],
      [
        { present: true, valid: true, differsFromCurrent: false, target: 'lan' },
        /เพื่อล้างข้อมูลนี้/,
        true
      ],
      [{ present: true, valid: false }, /จะไม่เดาค่าให้/, false]
    ]) {
      const { page, errors, context } = await openRouting({
        route: routeWith({ winnerId: 'lan', pending })
      })
      await page.getByText(text).waitFor()
      assert.equal(await button(page, 'คืนค่าเดิม').count(), canRestore ? 1 : 0)
      assert.equal(await page.getByRole('radio', { disabled: false }).count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }
    for (const [route, text] of [
      [routeWith({ autoPending: undefined }), 'ยังตรวจสถานะการกู้ค่าของสลับอัตโนมัติไม่ได้'],
      [
        routeWith({ available: false, reason: 'HELPER_UNVERIFIED', winnerId: null }),
        /ไม่ตรงกับตอน build/
      ]
    ]) {
      const { page, errors, context } = await openRouting({ route })
      await page.getByText(text).first().waitFor()
      assert.equal(await page.getByRole('radio', { disabled: false }).count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }
  },

  async 'auto: unreadable status locks manual switching and offers no command'() {
    const { page, errors, context } = await open(app.url, {
      fail: 'getAutoFailoverStatus',
      overrides: { route: routeWith({ autoPending: { present: true, valid: true } }) }
    })
    await button(page, 'สลับเส้นทาง').click()
    await page.getByText('อ่านสถานะสลับอัตโนมัติไม่ได้', { exact: true }).waitFor()
    await page.getByText('ยังอ่านสถานะสลับอัตโนมัติไม่ได้ จึงยังสลับเองไม่ได้').waitFor()
    await page.getByText(/รอตรวจอีกครั้งก่อนกู้ค่า/).waitFor()
    assert.match(
      await page.getByRole('region', { name: 'สถานะตอนนี้' }).innerText(),
      /TwinEther\s+ยังไม่ทราบ/
    )
    await autoPanel(page).getByRole('button', { name: 'ดูรายละเอียด' }).click()
    for (const name of ['เปิดสลับอัตโนมัติ', 'หยุดและคืนค่าเดิม', 'กู้ค่าเดิมของสลับอัตโนมัติ'])
      assert.equal(await button(page, name).count(), 0, name)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'auto: choose a pair, cancel, start, switch, pause and stop'() {
    const { page, errors, context } = await openRouting()
    const panel = autoPanel(page)
    const start = panel.getByRole('button', { name: 'เปิดสลับอัตโนมัติ' })
    const dialog = page.getByRole('alertdialog')
    // Opening the details only shows them.
    await panel.getByText('ปิดอยู่').waitFor()
    await choosePair(page)
    await panel.getByText('ปิดอยู่').waitFor()
    await panel.getByText('เริ่มติดตามการ์ดทั้งสองใบในหน้าหลักก่อน').waitFor()
    assert.equal(await start.isDisabled(), true)

    await button(page, 'หน้าหลัก').click()
    await startMonitoring(page)
    await button(page, 'สลับเส้นทาง').click()
    await choosePair(page)
    await page.evaluate(() => window.fixture.setRouting({ route: { winnerId: 'vpn' } }))
    await panel.getByText('Windows เลือกเส้นทางที่อยู่นอกคู่ที่เลือก').waitFor()
    assert.equal(await start.isDisabled(), true)
    await page.evaluate(() => window.fixture.setRouting({ route: { winnerId: 'wifi' } }))
    await start.click()
    await dialog.waitFor()
    const text = await dialog.innerText()
    for (const effect of [
      /Wi-Fi เป็นเส้นหลัก และ Ethernet เป็นเส้นสำรอง/,
      /UAC/,
      /Metric/,
      /Connection เดิมไม่ย้ายเส้น/,
      /อาจกลับไปเส้นที่ยังเสีย/
    ])
      assert.match(text, effect)
    await assertAccessible(page, 'Auto confirmation')
    await dialog.getByRole('button', { name: 'ยกเลิก' }).click()
    await focused(page, 'เปิดสลับอัตโนมัติ')
    assert.equal(await count(page, 'startAutoFailover'), 0)

    await start.click()
    await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
    await panel
      .getByText(/^รอสิทธิ์และผลตรวจทั้งสองเส้น · เส้นหลัก Wi-Fi · เส้นสำรอง Ethernet/)
      .waitFor()
    assert.deepEqual(
      await page.evaluate(
        () => window.fixture.calls.find((c) => c.name === 'startAutoFailover').args
      ),
      [{ preferredId: 'wifi', backupId: 'lan' }]
    )
    await page.getByText('สลับอัตโนมัติควบคุมเส้นทางอยู่ หยุดก่อนจึงสลับเองได้').waitFor()
    assert.equal(await page.getByRole('radio', { disabled: false }).count(), 0)
    // Saved values during a normal session are not a recovery problem.
    assert.equal(await page.getByRole('alert').count(), 0)

    await page.evaluate(() =>
      window.fixture.setRouting({
        auto: { phase: 'backup', reason: 'WATCHING', targetId: 'lan', cooldownRemainingMs: 4200 }
      })
    )
    await panel.getByText(/^กำลังใช้เส้นสำรอง/).waitFor()
    await panel.getByText('รอก่อนสลับอีกครั้ง 5 วินาที').waitFor()
    // Windows has not followed yet, so the three facts must differ.
    assert.match(
      await page.getByRole('region', { name: 'สถานะตอนนี้' }).innerText(),
      /ใช้ตอนนี้\s+Wi-Fi[\s\S]*TwinEther\s+Ethernet[\s\S]*ไม่ตรงกัน[\s\S]*ที่ตั้งไว้\s+Wi-Fi/
    )
    await page.evaluate(() =>
      window.fixture.setRouting({
        auto: { phase: 'paused', reason: 'EXTERNAL_CHANGE', cooldownRemainingMs: 0 }
      })
    )
    await panel.getByText(/Windows หรือผู้ใช้เปลี่ยน Metric/).waitFor()
    assert.equal(await panel.getByText(/รอก่อนสลับอีกครั้ง/).count(), 0)
    await assertAccessible(page, 'Auto paused')
    await panel.getByRole('button', { name: 'หยุดและคืนค่าเดิม' }).click()
    await panel.getByText('ปิดอยู่').waitFor()
    assert.equal(await count(page, 'stopAutoFailover'), 1)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'auto: a refused or late UAC answer is explained and leaves Auto off'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await button(page, 'สลับเส้นทาง').click()
    await choosePair(page)
    const panel = autoPanel(page)
    for (const [error, message] of [
      ['UAC_CANCELLED', 'ยกเลิกการขอสิทธิ์ Administrator แล้ว'],
      ['UAC_TIMEOUT', 'หมดเวลารอสิทธิ์ Administrator ตรวจสถานะก่อนลองใหม่']
    ]) {
      await page.evaluate((value) => {
        window.fixture.autoStartError = value
      }, error)
      await panel.getByRole('button', { name: 'เปิดสลับอัตโนมัติ' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await panel.getByRole('alert').getByText(message, { exact: true }).waitFor()
      await panel.getByText('ปิดอยู่').waitFor()
    }
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'auto: recovery never guesses, and stopping monitoring waits for it'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await button(page, 'สลับเส้นทาง').click()
    await choosePair(page)
    await autoPanel(page).getByRole('button', { name: 'เปิดสลับอัตโนมัติ' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
    await autoPanel(page)
      .getByText(/^รอสิทธิ์/)
      .waitFor()
    await page.evaluate(() => {
      window.fixture.failAutoStop = true
    })
    await button(page, 'หน้าหลัก').click()
    await button(page, 'หยุดติดตาม').click()
    await page.getByText(/ยังหยุดติดตามไม่ได้ เพราะ Auto คืนค่าไม่ครบ/).waitFor()
    assert.equal(await button(page, 'หยุดติดตาม').isVisible(), true)
    assert.notEqual(await page.evaluate(() => window.fixture.session), null)
    await button(page, 'ไปกู้ค่าเดิม').click()

    const recover = button(page, 'กู้ค่าเดิมของสลับอัตโนมัติ')
    for (const autoPending of [{ present: true, valid: false }, undefined]) {
      await page.evaluate(
        (value) => window.fixture.setRouting({ route: { autoPending: value } }),
        autoPending
      )
      await page
        .getByText(
          autoPending
            ? 'ข้อมูลค่าเดิมไม่สมบูรณ์ ระบบจะไม่เดาค่าที่ต้องคืน'
            : /ยังตรวจข้อมูลค่าเดิมไม่ได้/
        )
        .waitFor()
      assert.equal(await recover.count(), 0)
    }
    await page.evaluate(() =>
      window.fixture.setRouting({ route: { autoPending: { present: true, valid: true } } })
    )
    await recover.waitFor()
    await assertAccessible(page, 'Auto recovery')
    await recover.click()
    await autoPanel(page).getByText('ปิดอยู่').waitFor()
    await recover.waitFor({ state: 'detached' })
    assert.equal(await count(page, 'recoverAutoFailover'), 1)
    await button(page, 'หน้าหลัก').click()
    await button(page, 'หยุดติดตาม').click()
    await button(page, 'เริ่มติดตาม').waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'auto: it can be stopped and recovered without the Agent, before a restart'() {
    const { page, errors, context } = await openRouting({
      route: routeWith({ autoPending: { present: true, valid: true } }),
      auto: autoWith({ phase: 'preferred', preferredId: 'wifi', backupId: 'lan', targetId: 'wifi' })
    })
    await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
    const restart = pane(page).getByRole('button', { name: 'ลองเริ่มใหม่' })
    await restart.click()
    await page.getByText('เริ่มตัวตรวจเครือข่ายใหม่ไม่สำเร็จ ลองอีกครั้ง').waitFor()
    await button(page, 'หยุดและคืนค่าเดิม').click()
    await autoPanel(page).getByText('ปิดอยู่').waitFor()
    await page.evaluate(() =>
      window.fixture.setRouting({
        route: { autoPending: { present: true, valid: true } },
        auto: { phase: 'recovery', reason: 'RECOVERY_REQUIRED' }
      })
    )
    await button(page, 'กู้ค่าเดิมของสลับอัตโนมัติ').click()
    await autoPanel(page).getByText('ปิดอยู่').waitFor()
    await restart.click()
    await page.getByText('ตัวตรวจเครือข่าย: พร้อม').waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'journey: one session survives setup, a disconnect, Auto and a hosts move'() {
    const { page, errors, context } = await open(app.url, {
      preferences: null,
      overrides: hostsCandidate
    })
    await button(page, 'ถัดไป').click()
    await page.getByRole('combobox', { name: 'Wi-Fi บนหน้าหลัก' }).getByText('Wi-Fi').waitFor()
    await button(page, 'เริ่มใช้งาน').click()
    await startMonitoring(page)
    const session = await page.evaluate(() => window.fixture.session)
    await page.clock.runFor(2000)
    await page.evaluate(() => {
      window.fixture.offline = ['wifi']
    })
    await page.clock.runFor(2000)
    await summaryTitle(page, 'Wi-Fi ไม่ได้เชื่อมต่อ').waitFor()
    await button(page, 'ดูรายละเอียด Wi-Fi').click()
    const card = page.getByRole('region', { name: 'Wi-Fi', exact: true })
    await card.getByText('ไม่ได้เชื่อมต่อ', { exact: true }).first().waitFor()
    await page.evaluate(() => {
      window.fixture.offline = []
    })
    await page.clock.runFor(2000)
    await card.getByText('เชื่อมต่อแล้ว', { exact: true }).waitFor()

    await button(page, 'สลับเส้นทาง').click()
    await choosePair(page)
    await autoPanel(page).getByRole('button', { name: 'เปิดสลับอัตโนมัติ' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
    await autoPanel(page)
      .getByText(/^รอสิทธิ์/)
      .waitFor()
    await button(page, 'Wi-Fi ที่ต้องล็อกอิน').click()
    await button(page, 'ย้ายรายการนี้').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
    await button(page, 'ล็อกอินผ่านแล้ว ยืนยันการย้าย').waitFor()
    await button(page, 'หน้าหลัก').click()
    await page.getByText(/สลับอัตโนมัติกำลังรอผลตรวจ/).waitFor()
    await button(page, 'ประวัติ').click()
    await page.getByText('การ์ดกลับมาเชื่อมต่อ').waitFor()
    await button(page, 'Wi-Fi ที่ต้องล็อกอิน').click()
    await button(page, 'ล็อกอินผ่านแล้ว ยืนยันการย้าย').waitFor()
    assert.equal(await page.evaluate(() => window.fixture.session), session)
    for (const method of ['stopMonitoring', 'stopAutoFailover', 'rollbackPortalHostsMigration'])
      assert.equal(await count(page, method), 0, method)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'the steps used by the live scripts match the current UI'() {
    const { page, errors, context } = await open(app.url, {
      preferences: null,
      overrides: {
        selection: [],
        extraAdapters: [{ id: 'virtual', name: 'Virtual', isPhysical: false }]
      }
    })
    await live.skipSetup(page)
    await live.monitorPhysicalCards(page)
    assert.deepEqual(await page.evaluate(() => window.fixture.selection.toSorted()), [
      'lan',
      'wifi'
    ])
    await page.clock.runFor(60_000)
    const { passed, lanes } = await live.waitForLanes(page, live.allOnline, 2000)
    assert.ok(passed)
    assert.deepEqual(
      lanes.map(({ type, usage, dns }) => [type, usage, dns.tone]),
      [
        ['wifi', 'used', 'ok'],
        ['ethernet', 'other', 'ok']
      ]
    )
    const cards = await live.readDiagnostics(page)
    for (const card of Object.values(cards)) {
      assert.equal(card['หน้าล็อกอิน'].tone, 'ok')
      assert.match(card['หน้าล็อกอิน'].detail, /HTTP 200/)
      assert.equal(card['Packet loss ถึง Gateway'].text, '0%')
    }
    await live.openSection(page, 'สลับเส้นทาง')
    await live.waitForPrimary(page, 'Wi-Fi', 2000)
    await live.requestSwitch(page, 'Ethernet')
    await live.waitForPrimary(page, 'Ethernet', 2000)
    await live.restoreButton(page).click()
    await live.waitForPrimary(page, 'Wi-Fi', 2000)
    await live.stopMonitoring(page)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'a Windows contrast theme keeps the lane, menu and radio marks visible'() {
    const { page, errors, context } = await open(app.url)
    await page.emulateMedia({ forcedColors: 'active' })
    await startMonitoring(page)
    await page.clock.runFor(3000)
    // Compares the painted mark with the page background behind it.
    const visible = (locator, pseudo) =>
      locator.evaluate((element, part) => {
        const mark = getComputedStyle(element, part).backgroundColor
        return (
          mark !== getComputedStyle(document.body).backgroundColor && mark !== 'rgba(0, 0, 0, 0)'
        )
      }, pseudo)
    assert.ok(await visible(lane(page, 'Wi-Fi').locator('[data-lane-line]')), 'lane line')
    assert.ok(await visible(page.locator('[aria-current=page]'), '::before'), 'menu mark')
    await button(page, 'ตั้งค่า').click()
    assert.ok(
      await visible(page.getByRole('radio', { checked: true }).locator('span').first()),
      'radio mark'
    )
    assert.deepEqual(errors, [])
    await context.close()
  },

  'light theme passes axe without overflow on every page and width': () => checkEveryPage('light'),
  'dark theme passes axe without overflow on every page and width': () => checkEveryPage('dark'),

  async 'portal page: add, edit and delete networks with the current Wi-Fi only'() {
    const { page, errors, context } = await openPortal()
    const profiles = () => page.evaluate(() => window.fixture.portal.profiles)
    const save = button(page, 'บันทึกเครือข่าย')
    await page.getByText('ยังไม่มีเครือข่ายที่บันทึกไว้').waitFor()
    for (const [ssid, hostname] of [
      ['Dorm', 'portal.example'],
      ['Office', 'login.example']
    ]) {
      await setWifi(page, ssid)
      await chooseWifiCard(page)
      await page.getByText(`เครือข่าย: ${ssid}`).waitFor()
      if (ssid === 'Dorm') {
        const suggestion = page.getByRole('group', { name: 'ชื่อเว็บล็อกอินที่พบ' })
        await button(page, 'ตรวจการเชื่อมต่อ').click()
        await page.getByText('Wi-Fi นี้ต้องล็อกอิน', { exact: true }).waitFor()
        await suggestion.getByRole('button', { name: 'ไม่ใช้ชื่อที่เสนอ' }).click()
        await suggestion.waitFor({ state: 'detached' })
        await button(page, 'ตั้งค่า Wi-Fi นี้').click()
        assert.equal(await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).inputValue(), '')
        // A new check asks again; accepting only fills the form.
        await page.clock.runFor(1000)
        await button(page, 'ตรวจการเชื่อมต่อ').click()
        await suggestion.getByRole('button', { name: 'ใช้ชื่อที่เสนอ', exact: true }).click()
        assert.equal(
          await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).inputValue(),
          'suggestion.example'
        )
        assert.equal((await profiles()).length, 0)
      } else await button(page, 'ตั้งค่า Wi-Fi นี้').click()
      const name = page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true })
      await name.fill('https://bad')
      await page.getByText('กรอกเฉพาะชื่อเว็บ เช่น login.example.net').waitFor()
      assert.equal(await button(page, 'เพิ่มเครือข่าย').isDisabled(), true)
      await name.fill(hostname)
      // The only DNS server from DHCP is chosen automatically.
      await page
        .getByRole('combobox', { name: 'DNS ที่ Wi-Fi ให้มา' })
        .getByText('192.0.2.1')
        .waitFor()
      await button(page, 'เพิ่มเครือข่าย').click()
      await button(page, `แก้ไข ${ssid}`).waitFor()
      await focused(page, 'เครือข่ายที่บันทึกไว้')
    }

    await setWifi(page, 'Dorm')
    await button(page, 'แก้ไข Office').click()
    await page.getByText('Wi-Fi ปัจจุบันไม่ตรงกับเครือข่ายที่กำลังแก้ไข', { exact: true }).waitFor()
    assert.equal(await save.isDisabled(), true)
    await button(page, 'ยกเลิกแก้ไข').click()

    const editOffice = async (accessPoints) => {
      await setWifi(page, 'Office')
      await button(page, 'แก้ไข Office').click()
      await page.getByText('เครือข่าย: Office').waitFor()
      await button(page, 'จุดเชื่อมต่อที่อนุญาต').click()
      await page.getByLabel(/^AP ที่อนุญาต/).fill(accessPoints.join('\n'))
    }
    const office = async () => (await profiles()).find((item) => item.ssid === 'Office')
    const twoPoints = ['12:34:56:78:9a:bc', '12:34:56:78:9a:bd']
    await editOffice([twoPoints[0], twoPoints[0].toUpperCase()])
    await page.getByText(/^AP ต้องเป็น MAC address ที่ถูกต้อง/).waitFor()
    assert.equal(await save.isDisabled(), true)
    await page.getByLabel(/^AP ที่อนุญาต/).fill(twoPoints.join('\n'))
    await setWifi(page, 'Dorm')
    await save.click()
    await page.getByText(/^Wi-Fi หรือ DNS จาก DHCP เปลี่ยนก่อนบันทึก/).waitFor()
    assert.equal((await office()).accessPoints.length, 1)
    await button(page, 'ยกเลิกแก้ไข').click()

    await editOffice(twoPoints)
    await setCommandResult(page, 'UAC_CANCELLED')
    await save.click()
    await page.getByText('ยกเลิกการขอสิทธิ์แล้ว', { exact: true }).waitFor()
    assert.equal((await office()).accessPoints.length, 1)
    await setCommandResult(page, 'OK')
    await save.click()
    await page.getByText('พบกฎ DNS ของ TwinEther · 2 AP').waitFor()

    const dialog = page.getByRole('alertdialog')
    await button(page, 'ลบ Dorm').click()
    assert.match(await dialog.innerText(), /เครือข่ายอื่นที่บันทึกไว้ไม่เปลี่ยน[\s\S]*UAC/)
    await dialog.getByRole('button', { name: 'ยกเลิก' }).click()
    assert.equal(await count(page, 'deletePortalDns'), 0)
    await button(page, 'ลบ Dorm').click()
    await dialog.getByRole('button', { name: 'ลบและขอสิทธิ์' }).click()
    await button(page, 'แก้ไข Dorm').waitFor({ state: 'detached' })
    assert.deepEqual(
      (await profiles()).map((item) => item.ssid),
      ['Office']
    )
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'portal page: turn off, turn on, and report a failed recovery'() {
    const { page, errors, context } = await openPortal(hostsCandidate)
    await button(page, 'ปิด Portal DNS และคืนค่า').click()
    await portalStatus(page).getByText('ปิด', { exact: true }).waitFor()
    await button(page, 'เปิด Portal DNS ด้วยค่าเดิม').click()
    await portalStatus(page).getByText('พบกฎ DNS ของ TwinEther').waitFor()
    await page.evaluate(() => {
      window.fixture.commandResult = 'PORTAL_CHANGE_FAILED'
      Object.assign(window.fixture.portal, {
        phase: 'recovery-required',
        history: [{ ssid: 'Office', code: 'recovery-conflict', at: Date.now() }]
      })
    })
    await page.clock.runFor(10_000)
    await portalStatus(page)
      .getByRole('alert')
      .getByText(/อาจค้าง/)
      .waitFor()
    await assertAccessible(page, 'Portal recovery')
    await button(page, 'ลองกู้ Portal DNS').click()
    await page.getByText(/^เปลี่ยนการตั้งค่า Portal DNS ไม่สำเร็จ/).waitFor()
    await portalStatus(page)
      .getByText(/อาจค้าง/)
      .waitFor()
    await button(page, 'ประวัติปัญหา Portal DNS (1)').click()
    await page.getByText(/Office: กู้กฎ DNS ไม่ได้ เพราะยืนยันเจ้าของกฎไม่ได้/).waitFor()
    assert.equal(await count(page, 'recoverPortalDns'), 1)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'portal page: unreadable, undated or old results are not shown as current'() {
    const { page, errors, context } = await openPortal(hostsCandidate)
    await page.evaluate(() => window.fixture.fail.add('getPortalDnsStatus'))
    await button(page, 'ปิด Portal DNS และคืนค่า').click()
    await portalStatus(page).getByText('อ่านสถานะไม่ได้').waitFor()
    await page.getByText(/^ยังตรวจสถานะ Portal DNS หลังส่งคำสั่งไม่ได้/).waitFor()
    await page.evaluate(() => {
      window.fixture.fail.clear()
      Object.assign(window.fixture.portal, { enabled: true, phase: 'active' })
      window.fixture.portalCheckedAt = null
    })
    await page.clock.runFor(10_000)
    await portalStatus(page)
      .getByText(/ยังไม่ส่งสถานะล่าสุด อาจมีกฎค้าง/)
      .waitFor()
    await page.getByText('ยังยืนยันสถานะเครือข่ายหรือกฎ Portal DNS ไม่ได้').waitFor()
    assert.equal(await button(page, 'ย้ายรายการนี้').isDisabled(), true)
    assert.equal(await page.getByText(/^พบกฎ DNS ของ TwinEther/).count(), 0)

    await chooseWifiCard(page)
    await page.getByText('เครือข่าย: Dorm').waitFor()
    await button(page, 'ดูผลตรวจแบบละเอียด').click()
    const login = page.locator('[data-evidence=หน้าล็อกอิน] dd')
    await button(page, 'ตรวจการเชื่อมต่อ').click()
    await login.getByText('ตรวจพบสัญญาณว่าต้องล็อกอิน').waitFor()
    await page.evaluate(() => window.fixture.fail.add('getPortalDnsStatus'))
    await page.clock.runFor(70_000)
    await login.getByText('ยังยืนยันไม่ได้').waitFor()
    assert.equal(await page.getByRole('group', { name: 'ชื่อเว็บล็อกอินที่พบ' }).count(), 0)
    await page.evaluate(() => {
      window.fixture.evidenceOffsetMs = 3_600_000
    })
    await button(page, 'ตรวจการเชื่อมต่อ').click()
    await page.getByText('พร้อมตรวจ', { exact: true }).waitFor()
    assert.equal(await login.innerText(), 'ยังยืนยันไม่ได้')
    assert.equal(await page.getByRole('group', { name: 'ชื่อเว็บล็อกอินที่พบ' }).count(), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'portal page: losing the Agent clears the Wi-Fi but keeps recovery available'() {
    const { page, errors, context } = await openPortal({
      ...hostsCandidate,
      hosts: { state: 'awaiting-login' }
    })
    await chooseWifiCard(page)
    await page.getByText('เครือข่าย: Dorm').waitFor()
    await button(page, 'ตรวจการเชื่อมต่อ').click()
    await page.getByText('Wi-Fi นี้ต้องล็อกอิน', { exact: true }).waitFor()
    await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
    await page.getByText('ยังตรวจ Wi-Fi ไม่ได้', { exact: true }).waitFor()
    assert.equal(await page.getByText('เครือข่าย: Dorm').count(), 0)
    assert.equal(await button(page, 'ตรวจการเชื่อมต่อ').isDisabled(), true)
    assert.equal(await button(page, 'แก้ไข Office').isDisabled(), true)
    assert.equal(await button(page, 'ปิด Portal DNS และคืนค่า').isDisabled(), false)
    await button(page, 'คืนรายการ hosts').click()
    await page.getByText('คืนรายการ hosts ทดลองแล้ว').waitFor()
    await page.evaluate(() => window.fixture.setBackendStatus('ready'))
    await page.getByText('เลือก Wi-Fi ก่อน', { exact: true }).waitFor()
    assert.equal(await page.getByText('เครือข่าย: Dorm').count(), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'portal page: a hosts command locks the menu, links and restart until it finishes'() {
    const { page, errors, context } = await openPortal({
      ...hostsCandidate,
      route: routeWith({ autoPending: { present: true, valid: true } })
    })
    const dialog = page.getByRole('alertdialog')
    const start = button(page, 'ย้ายรายการนี้')
    await start.click()
    assert.match(await dialog.innerText(), /15 นาที[\s\S]*UAC[\s\S]*ออกจากหน้านี้ไม่ได้/)
    await dialog.getByRole('button', { name: 'ยกเลิก' }).click()
    assert.equal(await count(page, 'startPortalHostsMigration'), 0)
    await start.click()
    await page.evaluate(() => window.fixture.hold('startPortalHostsMigration'))
    await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
    await pane(page).getByText('รอคำสั่ง hosts ให้เสร็จก่อน').waitFor()
    await focused(page, 'ย้ายรายการ hosts ชั่วคราว')
    await assertAccessible(page, 'locked menu')
    await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
    assert.equal(await pane(page).getByRole('button', { name: 'ลองเริ่มใหม่' }).isDisabled(), true)
    const portalHeading = heading(page, 'Wi-Fi ที่ต้องล็อกอิน')
    for (const name of SECTIONS) {
      const item = pane(page).getByRole('button', { name, exact: true })
      assert.equal(await item.getAttribute('aria-disabled'), 'true', name)
      await item.focus()
      await page.keyboard.press('Enter')
      assert.equal(await portalHeading.count(), 1, name)
    }
    await button(page, 'ไปกู้ค่าเดิม').click()
    await page.clock.runFor(100)
    assert.equal(await portalHeading.count(), 1, 'page links are locked too')
    assert.equal(await button(page, 'ปิด Portal DNS และคืนค่า').isDisabled(), true)

    await page.evaluate(() => window.fixture.release('startPortalHostsMigration'))
    await button(page, 'ล็อกอินผ่านแล้ว ยืนยันการย้าย').waitFor()
    assert.equal(await page.locator('[aria-disabled=true]').count(), 0)
    // Waiting for the login does not lock the page, and leaving does not roll back.
    await button(page, 'หน้าหลัก').click()
    await heading(page, 'หน้าหลัก').waitFor()
    await button(page, 'Wi-Fi ที่ต้องล็อกอิน').click()
    await button(page, 'ล็อกอินผ่านแล้ว ยืนยันการย้าย').click()
    await page.getByText('ย้ายรายการ hosts และยืนยันการล็อกอินแล้ว').waitFor()
    assert.equal(await count(page, 'startPortalHostsMigration'), 1)
    assert.equal(await count(page, 'rollbackPortalHostsMigration'), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'portal page: every hosts result is explained, and unsafe states offer no move'() {
    const { page, errors, context } = await openPortal(hostsCandidate)
    const move = button(page, 'ย้ายรายการนี้')
    const attempt = async (result, message) => {
      await setCommandResult(page, result)
      await move.click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await page.getByText(message).waitFor()
    }
    await attempt('UAC_TIMEOUT', 'หมดเวลารอ UAC ตรวจสถานะล่าสุดก่อนทำต่อ')
    await attempt('PROTECTED_INSTALL_REQUIRED', 'ต้องเปิด TwinEther จากตัวติดตั้งใน Program Files')
    await attempt('UAC_CANCELLED', 'ยกเลิกการขอสิทธิ์แล้ว')
    await attempt('PORTAL_CHANGE_FAILED', 'ย้ายรายการไม่สำเร็จ ตรวจสถานะก่อนลองใหม่')
    assert.equal(await page.evaluate(() => window.fixture.hosts.state), 'candidate')

    const setHosts = async (hosts) => {
      await page.evaluate((value) => {
        window.fixture.hosts = value
      }, hosts)
      await page.clock.runFor(15_000)
    }
    const rollback = button(page, 'คืนรายการ hosts')
    for (const [state, text, canRollBack] of [
      ['preparing', /^กำลังเตรียมรายการ/, true],
      ['awaiting-login', /เมื่อ Helper ทำงานครั้งถัดไป/, true],
      ['rollback-failed', /^คืนรายการไม่ได้ ตรวจไฟล์ hosts/, true],
      ['conflict', /^รายการทดลองซ้ำหรือรูปแบบเปลี่ยน/, false],
      ['completed', /ยืนยันการล็อกอินแล้ว$/, false]
    ]) {
      await setHosts({ state })
      await page.getByText(text).waitFor()
      assert.equal(await move.count(), 0, state)
      assert.equal(await rollback.count(), canRollBack ? 1 : 0, state)
    }
    await setHosts({ state: 'rollback-failed' })
    await rollback.click()
    await page.getByText('ย้ายรายการไม่สำเร็จ ตรวจสถานะก่อนลองใหม่').waitFor()
    await page.getByText(/^คืนรายการไม่ได้ ตรวจไฟล์ hosts/).waitFor()

    await page.evaluate(() => window.fixture.fail.add('getPortalHostsStatus'))
    await rollback.click()
    await page.getByText(/^อ่านสถานะการย้ายไม่ได้/).waitFor()
    assert.equal((await move.count()) + (await rollback.count()), 0)
    await page.evaluate(() => window.fixture.fail.clear())
    await setHosts({ state: 'rolled-back', candidate: 'login.example' })
    await move.waitFor()
    await setHosts({ state: 'candidate', candidate: 'other.example' })
    await page.getByText('เปิด Portal DNS สำหรับชื่อนี้ให้กฎทำงานก่อน').waitFor()
    assert.equal(await move.isDisabled(), true)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'diagnostics: a lane opens its own checks, with results, times and card details'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await page.clock.runFor(3000)
    await button(page, 'ดูรายละเอียด Ethernet').click()
    await heading(page, 'ตรวจปัญหา').waitFor()
    await focused(page, 'Ethernet')
    assert.equal(
      await page.getByRole('tab', { name: 'Ethernet' }).getAttribute('aria-selected'),
      'true'
    )
    const rows = page.getByRole('list', { name: 'ผลตรวจของ Ethernet' }).locator('> li')
    assert.equal(await rows.count(), 5)
    assert.match(await rows.nth(0).innerText(), /Gateway\s+ผ่าน\s+ใช้เวลา 1 ms · ตรวจเมื่อ/)
    assert.match(await rows.nth(2).innerText(), /Internet\s+ผ่าน\s+ใช้เวลา 20 ms/)
    // Too few pings is unknown, never 0%.
    assert.match(await rows.nth(3).innerText(), /หน้าล็อกอิน\s+ไม่พบ\s+[^]*HTTP 200/)
    assert.match(await rows.nth(4).innerText(), /Packet loss ถึง Gateway\s+ยังไม่ทราบ/)
    await button(page, 'ข้อมูลการ์ด').click()
    await page.getByText('192.0.2.2', { exact: true }).waitFor()
    await assertAccessible(page, 'diagnostics')
    await page.evaluate(() => {
      window.fixture.gateway.lan = { status: 'no_reply' }
    })
    await page.clock.runFor(6000)
    await rows.nth(0).getByText('ไม่ตอบ ping').waitFor()
    assert.match(await rows.nth(0).innerText(), /ยังสรุปไม่ได้ว่าเน็ตเสีย/)
    await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
    await page.getByText('ไม่ทราบสถานะ', { exact: true }).waitFor()
    assert.equal(await page.locator('[data-tone=ok], [data-tone=problem]').count(), 0)
    assert.equal(await page.getByText('192.0.2.2', { exact: true }).count(), 0)
    // The menu opens the page from the start, not at the last lane.
    await button(page, 'หน้าหลัก').click()
    await button(page, 'ตรวจปัญหา').click()
    await focused(page, 'ตรวจปัญหา')
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'diagnostics: a Wi-Fi login is offered only while the evidence says so'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await button(page, 'ตรวจปัญหา').click()
    const login = button(page, 'ตรวจ Wi-Fi ที่ต้องล็อกอิน')
    const setPortal = async (sample) => {
      await page.evaluate((value) => {
        window.fixture.captivePortal.wifi = value
      }, sample)
      await page.clock.runFor(31_000)
    }
    await setPortal({ status: 'login_required', httpStatus: 302 })
    await login.waitFor()
    await page.getByRole('tab', { name: 'Ethernet' }).click()
    await login.waitFor({ state: 'detached' })
    await page.getByRole('tab', { name: 'Wi-Fi' }).click()
    await login.waitFor()
    await setPortal({ status: 'unknown', httpStatus: 503 })
    await login.waitFor({ state: 'detached' })
    await setPortal({ status: 'login_required', httpStatus: 302 })
    await login.click()
    await heading(page, 'Wi-Fi ที่ต้องล็อกอิน').waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'diagnostics: missing and unmonitored cards explain what to do'() {
    const { page, errors, context } = await open(app.url, {
      overrides: {
        selection: ['wifi'],
        extraAdapters: [
          { id: 'wifi2', name: 'Wi-Fi USB', type: 'wifi' },
          { id: 'virtual', name: 'Virtual', isPhysical: false }
        ]
      }
    })
    await button(page, 'ตรวจปัญหา').click()
    await page.getByText('ยังไม่ได้เริ่มติดตาม จึงยังไม่มีผลตรวจ').waitFor()
    await page.getByRole('combobox', { name: 'เลือกการ์ด' }).click()
    await page.getByRole('option', { name: 'Wi-Fi USB' }).click()
    await page.getByRole('heading', { name: 'Wi-Fi USB' }).waitFor()
    await page.getByText('การ์ดนี้ไม่อยู่ในรายการที่ติดตาม').waitFor()
    // Radix tabs follow the arrow keys.
    await page.getByRole('tab', { name: 'Wi-Fi' }).focus()
    await page.keyboard.press('ArrowRight')
    await focused(page, 'Ethernet')
    await page.keyboard.press('ArrowRight')
    await page.getByRole('heading', { name: 'Virtual' }).waitFor()
    await button(page, 'เลือกการ์ดที่ติดตาม').click()
    await heading(page, 'ตั้งค่า').waitFor()
    assert.deepEqual(errors, [])
    await context.close()

    const empty = await open(app.url)
    await button(empty.page, 'ตรวจปัญหา').click()
    await empty.page.getByRole('tab', { name: 'การ์ดอื่น' }).click()
    await empty.page.getByText('ไม่พบการ์ดประเภทนี้').waitFor()
    assert.equal(await empty.page.locator('[data-tone]').count(), 0)
    await empty.context.close()
  },

  async 'history: filters work, and stopping keeps the list'() {
    const { page, errors, context } = await open(app.url)
    await startMonitoring(page)
    await page.clock.runFor(3000)
    await page.evaluate(() => {
      window.fixture.internet.wifi = { status: 'timeout', classification: 'network_failure' }
      window.fixture.offline = ['lan']
    })
    await page.clock.runFor(16_000)
    await button(page, 'ประวัติ').click()
    const rows = page.getByRole('list', { name: 'เหตุการณ์' }).locator('> li')
    await rows.getByText('ตรวจ Internet ไม่ผ่าน เพราะหมดเวลา').waitFor()
    await rows.getByText('การ์ดขาดการเชื่อมต่อ').waitFor()
    const all = await rows.count()
    const filter = async (name) => {
      await page.getByRole('combobox', { name: 'ประเภท' }).click()
      await page.getByRole('option', { name }).click()
      return rows.evaluateAll((items) => [...new Set(items.map((item) => item.dataset.event))])
    }
    assert.deepEqual(await filter('การตรวจ'), ['probe'])
    assert.deepEqual(await filter('การเชื่อมต่อ'), ['connection'])
    await filter('ทั้งหมด')
    assert.equal(await rows.count(), all)
    await assertAccessible(page, 'history')
    await button(page, 'หน้าหลัก').click()
    await button(page, 'หยุดติดตาม').click()
    await button(page, 'เริ่มติดตาม').waitFor()
    await button(page, 'ประวัติ').click()
    assert.equal(await rows.count(), all)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'history: Auto events are separate, newest first, and survive stopping'() {
    const { page, errors, context } = await open(app.url, {
      overrides: {
        auto: autoWith({
          events: [
            { id: 1, time: 1766390000000, message: 'เหตุการณ์แรก' },
            { id: 2, time: 1766390060000, message: 'เหตุการณ์ล่าสุด' }
          ]
        })
      }
    })
    await button(page, 'ประวัติ').click()
    await page.getByText('ยังไม่มีเหตุการณ์ในรอบนี้').waitFor()
    await page.getByRole('tab', { name: 'สลับอัตโนมัติ' }).click()
    const rows = page.getByRole('list', { name: 'ประวัติสลับอัตโนมัติ' }).locator('> li p')
    await rows.first().waitFor()
    assert.deepEqual(await rows.allTextContents(), ['เหตุการณ์ล่าสุด', 'เหตุการณ์แรก'])
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'settings: the home pair and the monitored cards are separate choices'() {
    const { page, errors, context } = await open(app.url, {
      preferences: null,
      overrides: {
        extraAdapters: [
          { id: 'wifi2', name: 'Wi-Fi USB', type: 'wifi' },
          { id: 'virtual', name: 'Virtual', isPhysical: false }
        ]
      }
    })
    // Exactly what the previous UI saved must still load.
    await page.evaluate((key) => {
      localStorage.setItem(
        key,
        JSON.stringify({ completed: true, detail: 'detailed', wifiId: 'wifi', ethernetId: 'lan' })
      )
    }, PREFERENCES_KEY)
    await page.reload()
    await button(page, 'ตั้งค่า').click()
    assert.equal(await page.getByRole('radio', { name: 'แบบละเอียด' }).isChecked(), true)
    const wifi = page.getByRole('combobox', { name: 'Wi-Fi บนหน้าหลัก' })
    assert.equal(await wifi.getAttribute('data-value'), 'wifi')
    await wifi.click()
    await page.getByRole('option', { name: 'Wi-Fi USB' }).click()
    await page.getByText(/^Wi-Fi USB แสดงบนหน้าหลัก แต่ยังไม่อยู่ในการ์ดที่ติดตาม/).waitFor()
    await page.getByRole('radio', { name: 'แบบสรุป' }).check()
    // The mismatch is reported, not fixed for the user.
    for (const method of ['saveSelection', 'startMonitoring', 'setPrimaryRoute'])
      assert.equal(await count(page, method), 0, method)
    assert.deepEqual(await savedPreferences(page), {
      completed: true,
      detail: 'summary',
      wifiId: 'wifi2',
      ethernetId: 'lan'
    })

    const virtual = page.getByRole('checkbox', { name: 'ติดตาม Virtual' })
    const systemCards = page.getByRole('button', { name: /^การ์ดของระบบและการ์ดเสมือน \(1\)/ })
    assert.equal(await virtual.count(), 0, 'system cards start folded')
    await systemCards.click()
    await virtual.check()
    await page.waitForFunction(() => window.fixture.selection.length === 3)
    await systemCards.getByText(/เลือกไว้ 1$/).waitFor()
    assert.deepEqual(await page.evaluate(() => window.fixture.selection), [
      'lan',
      'wifi',
      'virtual'
    ])
    assert.equal((await savedPreferences(page)).wifiId, 'wifi2')
    await page.evaluate(() => window.fixture.fail.add('saveSelection'))
    await virtual.click()
    await page.getByText('บันทึกรายการไม่สำเร็จ ลองเลือกอีกครั้ง').waitFor()
    assert.equal(await virtual.isChecked(), true)
    await assertAccessible(page, 'settings')

    await button(page, 'หน้าหลัก').click()
    await startMonitoring(page)
    await lane(page, 'Wi-Fi').getByText('ไม่ได้ติดตาม Wi-Fi', { exact: true }).waitFor()
    await button(page, 'ตั้งค่า').click()
    await page.getByText('หยุดติดตามก่อน จึงเปลี่ยนรายการได้').waitFor()
    await systemCards.click()
    assert.equal(await virtual.isDisabled(), true)
    await page.evaluate(() =>
      window.fixture.setRouting({
        route: { autoPending: { present: true, valid: true } },
        auto: { phase: 'preferred' }
      })
    )
    await page.getByText('หยุดสลับอัตโนมัติและหยุดติดตามก่อน จึงเปลี่ยนรายการได้').waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'settings: theme stays in step with the menu, and storage failures are reported'() {
    const { page, errors, context } = await open(app.url, {
      theme: 'light',
      preferences: { wifiId: 'gone' }
    })
    await button(page, 'ตั้งค่า').click()
    await page
      .getByRole('combobox', { name: 'Wi-Fi บนหน้าหลัก' })
      .getByText('ไม่พบการ์ดที่เคยเลือก')
      .waitFor()
    const theme = page.getByRole('combobox', { name: 'ธีม' })
    const darkMode = page.getByRole('switch', { name: 'โหมดมืด' })
    await theme.click()
    await page.getByRole('option', { name: 'มืด' }).click()
    assert.equal(await darkMode.getAttribute('aria-checked'), 'true')
    assert.equal(await page.evaluate(() => localStorage.getItem('twinether.theme')), 'dark')
    await darkMode.click()
    await theme.getByText('สว่าง').waitFor()
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw Error('storage blocked')
      }
    })
    await page.getByRole('radio', { name: 'แบบละเอียด' }).check()
    await page
      .getByRole('alert')
      .getByText(/บันทึกการตั้งค่าไม่สำเร็จ/)
      .waitFor()
    assert.equal(await page.getByRole('radio', { name: 'แบบละเอียด' }).isChecked(), true)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'onboarding: two steps, suggestions, and no side effects'() {
    for (const width of [1280, 520]) {
      const { page, errors, context } = await open(app.url, { preferences: null })
      await page.setViewportSize({ width, height: 680 })
      const dialog = page.getByRole('dialog')
      await focused(page, 'อยากดูข้อมูลแบบไหน')
      assert.equal(await page.getByRole('radio', { name: 'แบบสรุป' }).isChecked(), true)
      await assertAccessible(page, 'onboarding step 1')
      await page.keyboard.press('Escape')
      assert.equal(await dialog.count(), 1)
      await page.getByRole('radio', { name: 'แบบละเอียด' }).check()
      await button(page, 'ถัดไป').click()
      await focused(page, 'เลือกคู่เครือข่าย')
      await assertAccessible(page, 'onboarding step 2')
      const wifi = dialog.getByRole('combobox', { name: 'Wi-Fi บนหน้าหลัก' })
      const ethernet = dialog.getByRole('combobox', { name: 'Ethernet บนหน้าหลัก' })
      const boxes = [await wifi.boundingBox(), await ethernet.boundingBox()]
      assert.equal(boxes[0].y === boxes[1].y, width === 1280, 'columns stack on a narrow window')
      assert.equal(await wifi.getAttribute('data-value'), 'wifi')
      await ethernet.click()
      await page.getByRole('option', { name: 'ยังไม่เลือก' }).click()
      await button(page, 'ย้อนกลับ').click()
      assert.equal(await page.getByRole('radio', { name: 'แบบละเอียด' }).isChecked(), true)
      await button(page, 'ถัดไป').click()
      await button(page, 'เริ่มใช้งาน').click()
      await focused(page, 'หน้าหลัก')
      await lane(page, 'Ethernet').getByText('ยังไม่ได้เลือกการ์ด').waitFor()
      assert.deepEqual(await savedPreferences(page), {
        completed: true,
        detail: 'detailed',
        wifiId: 'wifi',
        ethernetId: null
      })
      for (const method of ['startMonitoring', 'saveSelection', 'setPrimaryRoute'])
        assert.equal(await count(page, method), 0, method)
      await page.reload()
      await heading(page, 'หน้าหลัก').waitFor()
      assert.equal(await dialog.count(), 0)

      // Showing it again starts from the saved choices and keeps monitoring running.
      await startMonitoring(page)
      const session = await page.evaluate(() => window.fixture.session)
      await button(page, 'ตั้งค่า').click()
      await button(page, 'ดูขั้นตอนเริ่มต้นอีกครั้ง').click()
      assert.equal(await dialog.getByRole('radio', { name: 'แบบละเอียด' }).isChecked(), true)
      await button(page, 'ถัดไป').click()
      await dialog
        .getByRole('combobox', { name: 'Ethernet บนหน้าหลัก' })
        .getByText('ยังไม่เลือก')
        .waitFor()
      await button(page, 'ไว้ทีหลัง').click()
      await focused(page, 'ตั้งค่า')
      assert.equal((await savedPreferences(page)).ethernetId, null)
      assert.equal(await page.evaluate(() => window.fixture.session), session)
      assert.deepEqual(errors, [])
      await context.close()
    }
  },

  async 'onboarding: skipping, damaged settings, no Agent, and a waiting Portal page'() {
    const skipped = await open(app.url, { preferences: null })
    await button(skipped.page, 'ข้ามการตั้งค่า').click()
    await focused(skipped.page, 'หน้าหลัก')
    assert.deepEqual(await savedPreferences(skipped.page), {
      completed: true,
      detail: 'summary',
      wifiId: 'wifi',
      ethernetId: 'lan'
    })
    await skipped.context.close()

    const damaged = await open(app.url, { preferences: '{bad' })
    await damaged.page.getByRole('dialog').waitFor()
    await button(damaged.page, 'ข้ามการตั้งค่า').click()
    await focused(damaged.page, 'หน้าหลัก')
    assert.equal((await savedPreferences(damaged.page)).completed, true)
    await damaged.context.close()

    const offline = await open(app.url, {
      preferences: null,
      overrides: { backendStatus: 'unavailable' }
    })
    await button(offline.page, 'ถัดไป').click()
    await offline.page.getByText('ยังอ่านรายการการ์ดไม่ได้ เลือกภายหลังในตั้งค่าได้').waitFor()
    await button(offline.page, 'เริ่มใช้งาน').click()
    await summaryTitle(offline.page, 'ตัวตรวจเครือข่ายไม่พร้อม').waitFor()
    await offline.context.close()

    for (const direct of [true, false]) {
      const { page, errors, context } = await open(`${app.url}${direct ? '?view=portal' : ''}`, {
        preferences: null
      })
      await page.getByRole('dialog').waitFor()
      if (!direct) await page.evaluate(() => window.fixture.focusPortal())
      await page.clock.runFor(100)
      assert.equal(
        await page.evaluate(() =>
          document.querySelector('[role=dialog]').contains(document.activeElement)
        ),
        true
      )
      await button(page, 'ข้ามการตั้งค่า').click()
      await focused(page, 'Wi-Fi ที่ต้องล็อกอิน')
      assert.deepEqual(errors, [])
      await context.close()
    }
  },

  async 'Portal: overlapping reads keep the most recently requested result'() {
    const { page, errors, context, until } = await openHarness(hostsCandidate)
    await page.evaluate(() => {
      window.fixture.hold('getPortalDnsStatus')
      window.fixture.hold('getPortalHostsStatus')
    })
    await page.clock.runFor(15_000)
    await page.evaluate(() => {
      Object.assign(window.fixture.portal, { enabled: false, phase: 'off' })
      window.fixture.hosts = { state: 'conflict' }
    })
    await page.clock.runFor(15_000)
    await until(() => window.harness.portal.status.phase === 'off')
    await until(() => window.harness.hosts.info.state === 'conflict')
    await page.evaluate(() => {
      window.fixture.release('getPortalDnsStatus')
      window.fixture.release('getPortalHostsStatus')
    })
    await page.clock.runFor(100)
    assert.equal(await page.evaluate(() => window.harness.portal.status.phase), 'off')
    assert.equal(await page.evaluate(() => window.harness.hosts.info.state), 'conflict')
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Portal: a poll from before a command cannot replace its readback'() {
    const { page, errors, context } = await openHarness()
    await page.evaluate(() => window.fixture.hold('getPortalDnsStatus'))
    await page.clock.runFor(10_000)
    assert.equal(await page.evaluate(() => window.harness.portal.disable()), true)
    await page.evaluate(() => window.fixture.release('getPortalDnsStatus'))
    await page.clock.runFor(100)
    assert.equal(await page.evaluate(() => window.harness.portal.status.phase), 'off')
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Portal: an unreadable result is never shown as the old state or as success'() {
    const { page, errors, context } = await openHarness()
    await page.evaluate(() => window.fixture.fail.add('getPortalDnsStatus'))
    assert.equal(await page.evaluate(() => window.harness.portal.disable()), false)
    const portal = await page.evaluate(() => window.harness.portal)
    assert.equal(portal.status, undefined)
    assert.match(portal.message, /ยังตรวจสถานะ Portal DNS หลังส่งคำสั่งไม่ได้/)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Portal: a second command is ignored while one is running'() {
    const { page, errors, context, until } = await openHarness()
    await page.evaluate(() => {
      window.fixture.hold('disablePortalDns')
      window.first = window.harness.portal.disable()
    })
    await until(() => window.harness.portal.busy)
    assert.equal(await page.evaluate(() => window.harness.portal.recover()), false)
    assert.equal(await count(page, 'recoverPortalDns'), 0)
    await page.evaluate(() => window.fixture.release('disablePortalDns'))
    assert.equal(await page.evaluate(() => window.first), true)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Portal: saving, cancelling UAC, editing and deleting a network'() {
    const { page, errors, context, until, fillForm } = await openHarness()
    await fillForm()
    await page.evaluate(() => {
      window.fixture.commandResult = 'UAC_CANCELLED'
    })
    assert.equal(await page.evaluate(() => window.harness.portal.save()), false)
    await until(() => window.harness.portal.message === 'ยกเลิกการขอสิทธิ์แล้ว')
    assert.equal(await page.evaluate(() => window.harness.portal.hostname), 'login.example')
    await page.evaluate(() => {
      window.fixture.commandResult = 'OK'
    })
    assert.equal(await page.evaluate(() => window.harness.portal.save()), true)
    await until(() => window.harness.portal.status.profiles.length === 1)
    await until(() => window.harness.portal.interfaceId === '')
    await page.evaluate(() => {
      window.fixture.wifi.ssid = 'Office'
      const [profile] = window.harness.portal.status.profiles
      return window.harness.portal.choose(profile.interfaceId, profile)
    })
    await until(() => window.harness.portal.message.includes('ไม่ตรงกับเครือข่ายที่กำลังแก้ไข'))
    assert.equal(await page.evaluate(() => window.harness.portal.canSave), false)
    await page.evaluate(() =>
      window.harness.portal.remove(window.harness.portal.status.profiles[0])
    )
    await until(() => window.harness.portal.status.profiles.length === 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Portal: a Wi-Fi change before saving sends no command'() {
    const { page, errors, context, until, fillForm } = await openHarness()
    await fillForm()
    await page.evaluate(() => {
      window.fixture.wifi.ssid = 'Office'
    })
    assert.equal(await page.evaluate(() => window.harness.portal.save()), false)
    await until(() => !window.harness.portal.observation)
    assert.equal(await count(page, 'configurePortalDns'), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Portal: losing the Agent while saving sends no command, even after it returns'() {
    for (const returns of [false, true]) {
      const { page, errors, context, until, fillForm } = await openHarness()
      await fillForm()
      await page.evaluate(() => {
        window.fixture.hold('observePortalDns')
        window.saving = window.harness.portal.save()
      })
      await until(() => window.harness.portal.busy)
      await page.evaluate((back) => {
        window.fixture.setBackendStatus('unavailable')
        if (back) window.fixture.setBackendStatus('ready')
        window.fixture.release('observePortalDns')
      }, returns)
      assert.equal(await page.evaluate(() => window.saving), false)
      await until(() => !window.harness.portal.busy && !window.harness.portal.observation)
      assert.match(
        await page.evaluate(() => window.harness.portal.message),
        returns ? /ตัวตรวจเครือข่ายเปลี่ยนสถานะ/ : /ตัวตรวจเครือข่ายไม่พร้อม/
      )
      assert.equal(await count(page, 'configurePortalDns'), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }
  },

  async 'Portal: future-dated or old evidence is not current'() {
    const { page, errors, context, until, chooseWifi } = await openHarness()
    await chooseWifi()
    await page.evaluate(() => window.harness.portal.check())
    await until(() => window.harness.portal.evidence?.portal === 'login_required')
    // Evidence must also expire when later status reads fail.
    await page.evaluate(() => window.fixture.fail.add('getPortalDnsStatus'))
    await page.clock.runFor(70_000)
    await until(() => !window.harness.portal.evidence)
    await page.evaluate(async () => {
      window.fixture.evidenceOffsetMs = 3_600_000
      await window.harness.portal.check()
    })
    await until(() => !window.harness.portal.checking)
    assert.equal(await page.evaluate(() => window.harness.portal.evidence), undefined)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Hosts: a status without a timestamp cannot start the migration'() {
    const { page, errors, context } = await openHarness({
      ...hostsCandidate,
      portalCheckedAt: null
    })
    assert.equal(await page.evaluate(() => window.harness.portal.stale), true)
    await page.evaluate(() => window.harness.hosts.start())
    assert.equal(await count(page, 'startPortalHostsMigration'), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Hosts: navigation stays locked until the command and its readback finish'() {
    const { page, errors, context, until } = await openHarness(hostsCandidate)
    await page.evaluate(() => {
      window.fixture.hold('startPortalHostsMigration')
      void window.harness.hosts.start()
    })
    await until(() => window.harness.navigationLocked && window.harness.hosts.busy)
    await page.evaluate(() => {
      window.fixture.hold('getPortalHostsStatus')
      window.fixture.release('startPortalHostsMigration')
    })
    await page.waitForFunction(() => window.fixture.count('getPortalHostsStatus') === 2)
    assert.equal(await page.evaluate(() => window.harness.navigationLocked), true)
    await page.evaluate(() => window.fixture.release('getPortalHostsStatus'))
    await until(() => !window.harness.navigationLocked)
    assert.equal(await page.evaluate(() => window.harness.hosts.info.state), 'awaiting-login')
    // Leaving the page must not roll back; returning must read the state again.
    await page.evaluate(() => window.setPageMounted(false))
    await until(() => !window.harness)
    await page.evaluate(() => window.setPageMounted(true))
    await until(() => window.harness?.hosts.info?.state === 'awaiting-login')
    assert.equal(await count(page, 'rollbackPortalHostsMigration'), 0)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Hosts: an unreadable result leaves no state to act on'() {
    const { page, errors, context, until } = await openHarness(hostsCandidate)
    await page.evaluate(() => {
      window.fixture.fail.add('getPortalHostsStatus')
      return window.harness.hosts.start()
    })
    await until(() => window.harness.hosts.info.state === 'unavailable')
    assert.equal(await page.evaluate(() => window.harness.hosts.profile), undefined)
    assert.equal(await page.evaluate(() => window.harness.navigationLocked), false)
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'Hosts: rollback still works while the Agent is unavailable'() {
    const { page, errors, context, until } = await openHarness({
      backendStatus: 'unavailable',
      hosts: { state: 'rollback-failed' }
    })
    await page.evaluate(() => window.harness.hosts.rollback())
    await until(() => window.harness.hosts.info.state === 'rolled-back')
    assert.equal(await count(page, 'rollbackPortalHostsMigration'), 1)
    assert.deepEqual(errors, [])
    await context.close()
  }
}

// Pass text to run only the checks whose name contains it, for example "auto:".
const filter = process.argv[2] ?? ''
const selected = Object.entries(checks).filter(([name]) => name.includes(filter))
if (!selected.length) throw Error(`No UI check matches "${filter}"`)
let failed = 0
try {
  const queue = [...selected]
  // Every check has its own browser context, so a few can share the browser at once.
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, run] = next
      try {
        await run()
        console.log(`PASS ${name}`)
      } catch (error) {
        failed++
        console.error(`FAIL ${name}\n`, error)
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
} finally {
  await browser.close()
  app.close()
  harness.close()
}
console.log(`${selected.length - failed}/${selected.length} UI checks passed`)
if (failed) process.exitCode = 1
