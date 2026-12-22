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

async function open(url, { overrides, theme, preferences, hold } = {}) {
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
  if (preferences)
    await page.addInitScript(
      (value) => localStorage.setItem('twinether.ui-preferences.v1', JSON.stringify(value)),
      { completed: true, detail: 'summary', wifiId: 'wifi', ethernetId: 'lan', ...preferences }
    )
  if (hold) await page.addInitScript((name) => window.fixture.hold(name), hold)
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
    // The mock has no route command, so any attempt to switch would also be a page error.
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
      await notice.waitFor()
      const links = await notice.getByRole('button').allTextContents()
      assert.deepEqual(links, name === 'สลับเส้นทาง' ? [] : ['ไปกู้ค่าเดิม'])
    }
    await notice.getByRole('button', { name: 'ไปกู้ค่าเดิม' }).click()
    await heading(page, 'สลับเส้นทาง').waitFor()
    await setRoute({ present: true, valid: false }, { present: false }, 'off')
    await notice.getByText(/จะไม่เดาค่าที่ต้องคืน/).waitFor()
    assert.deepEqual(errors, [])
    await context.close()
  },

  async 'every section passes axe without overflow in both themes and pane sizes'() {
    const setup = { route: { available: true, winnerId: null, interfaces: [], lastResult: null } }
    setup.route.pending = { present: true, valid: false }
    setup.route.autoPending = { present: false }
    for (const theme of ['light', 'dark']) {
      const { page, errors, context } = await open(app.url, { theme, overrides: setup })
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme)
      await page.evaluate(() => window.fixture.setBackendStatus('unavailable'))
      await page.getByRole('alert').waitFor()
      for (const width of [520, 1280]) {
        await page.setViewportSize({ width, height: 680 })
        for (const name of SECTIONS) {
          await button(page, name).click()
          await heading(page, name).waitFor()
          const { violations } = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .analyze()
          const label = `${theme} ${width} ${name}`
          assert.deepEqual(
            violations.map((item) => item.id),
            [],
            label
          )
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            `${label} overflows`
          )
        }
      }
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
        returns ? /Agent เปลี่ยนสถานะ/ : /Agent ไม่พร้อม/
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

let failed = 0
try {
  const queue = Object.entries(checks)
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
console.log(`${Object.keys(checks).length - failed}/${Object.keys(checks).length} UI checks passed`)
if (failed) process.exitCode = 1
