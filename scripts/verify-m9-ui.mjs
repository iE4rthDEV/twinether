import { chooseSelectOption, waitForSelectValue } from './ui-select.mjs'
// Read-only renderer fixture. No UAC, Metric or Firewall changes.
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
    if (!file.startsWith(root)) {
      res.writeHead(403).end()
      return
    }
    res.setHeader(
      'Content-Type',
      {
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.html': 'text/html',
        '.woff2': 'font/woff2'
      }[path.extname(file)] ?? 'application/octet-stream'
    )
    res.end(fs.readFileSync(file))
  } catch {
    res.writeHead(404).end()
  }
})
function fixture(statusReadFails = false) {
  const ids = ['lan', 'wifi']
  const listeners = new Set()
  const backendListeners = new Set()
  let trafficListener
  let elapsed = 0
  const status = {
    phase: 'off',
    reason: '',
    preferredId: null,
    backupId: null,
    targetId: null,
    winnerId: 'wifi',
    cooldownRemainingMs: 0,
    events: []
  }
  const route = {
    available: true,
    winnerId: 'wifi',
    pending: { present: false },
    autoPending: { present: false },
    interfaces: ids.map((id, index) => ({
      id,
      index,
      metric: 10,
      automatic: false,
      routeMetric: 10,
      effective: 20
    })),
    lastResult: null
  }
  window.fixture = {
    status,
    route,
    calls: [],
    cancel: false,
    startError: '',
    statusReadFails,
    failStop: false,
    monitoringStops: 0,
    monitoringSession: null,
    hostsState: 'candidate',
    hostsRollbacks: 0
  }
  const change = (phase, reason = '') => {
    Object.assign(status, { phase, reason })
    for (const listener of listeners) listener(structuredClone(status))
  }
  window.autoChange = change
  window.emitAgentStatus = (state) => {
    for (const listener of backendListeners) listener(state)
  }
  window.emitTraffic = (wifiState) => {
    elapsed += 1000
    trafficListener?.({
      sessionId: window.fixture.monitoringSession,
      elapsedMs: elapsed,
      samples: ids.map((interfaceId) => ({
        interfaceId,
        state: interfaceId === 'wifi' ? wifiState : 'live',
        downloadMbps: wifiState === 'offline' && interfaceId === 'wifi' ? null : 1,
        uploadMbps: wifiState === 'offline' && interfaceId === 'wifi' ? null : 1
      }))
    })
  }
  window.backend = {
    getBackendStatus: async () => 'ready',
    onBackendStatusChanged: (fn) => {
      backendListeners.add(fn)
      return () => backendListeners.delete(fn)
    },
    restartBackend: async () => {
      if (status.phase !== 'off') throw Error('AUTO_SESSION_ACTIVE')
      window.emitAgentStatus('starting')
      window.emitAgentStatus('ready')
    },
    getSavedSelection: async () => ids,
    saveSelection: async () => {},
    getNetworkInterfaces: async () =>
      ids.map((id) => ({
        id,
        name: id === 'lan' ? 'Ethernet' : 'Wi-Fi',
        description: 'Fixture',
        type: id === 'lan' ? 'ethernet' : 'wifi',
        isPhysical: true,
        status: 'connected',
        ipv4: '192.0.2.2',
        gateway: '192.0.2.1',
        dns: ['192.0.2.1']
      })),
    getRouteStatus: async () => structuredClone(route),
    startMonitoring: async (session) => {
      window.fixture.monitoringSession = session
    },
    stopMonitoring: async () => {
      if (window.fixture.failStop) {
        route.autoPending = { present: true, valid: true }
        change('recovery', 'RECOVERY_REQUIRED')
        throw Error('RECOVERY_REQUIRED')
      }
      if (status.phase !== 'off') change('off')
      window.fixture.monitoringStops++
    },
    onMonitoringUpdate: (fn) => {
      trafficListener = fn
      return () => {
        trafficListener = undefined
      }
    },
    onInternetRouteChanged: () => () => {},
    getGatewayHealth: async (interfaceId) => ({
      interfaceId,
      status: 'unknown',
      checkedAt: Date.now()
    }),
    getDnsHealth: async (interfaceId) => ({
      interfaceId,
      status: 'unknown',
      checkedAt: Date.now()
    }),
    getInternetHealth: async (sessionId, interfaceId) => ({
      sessionId,
      scope: 'per_interface',
      routeEpoch: 1,
      endpoint: 'fixture',
      samples: [{ interfaceId, status: 'unknown', checkedAt: Date.now() }]
    }),
    getCaptivePortal: async (sessionId, interfaceId) => ({
      sessionId,
      scope: 'per_interface',
      routeEpoch: 1,
      endpoint: 'fixture',
      samples: [{ interfaceId, status: 'unknown', checkedAt: Date.now() }]
    }),
    getPortalDnsStatus: async () => ({
      enabled: true,
      phase: 'active',
      checkedAt: Date.now(),
      profiles: [
        {
          interfaceId: 'wifi',
          ssid: 'Office',
          hostname: 'login.example',
          dnsServer: '192.0.2.1',
          accessPoints: ['12:34:56:78:9a:bc'],
          phase: 'active'
        }
      ]
    }),
    getPortalHostsStatus: async () => ({
      state: window.fixture.hostsState,
      candidate: 'login.example'
    }),
    startPortalHostsMigration: async () => {
      window.fixture.hostsState = 'awaiting-login'
      return 'OK'
    },
    rollbackPortalHostsMigration: async () => {
      window.fixture.hostsRollbacks++
      window.fixture.hostsState = 'rolled-back'
      return 'OK'
    },
    getAutoFailoverStatus: async () => {
      if (window.fixture.statusReadFails) throw Error('status unavailable')
      return structuredClone(status)
    },
    onAutoFailoverChanged: (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    startAutoFailover: async (pair) => {
      window.fixture.calls.push(pair)
      if (window.fixture.cancel) throw Error('UAC_CANCELLED')
      if (window.fixture.startError) throw Error(window.fixture.startError)
      Object.assign(status, pair)
      route.autoPending.present = true
      change('arming', 'AWAITING_HEALTH')
      return structuredClone(status)
    },
    stopAutoFailover: async () => {
      route.autoPending.present = false
      change('off')
      return structuredClone(status)
    },
    recoverAutoFailover: async () => {
      route.autoPending.present = false
      change('off')
      return { ok: true, code: 'RESTORED', status: structuredClone(route) }
    }
  }
}
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  {
    const unavailable = await browser.newContext()
    const page = await unavailable.newPage()
    await page.addInitScript(fixture, true)
    await page.addInitScript(() =>
      localStorage.setItem(
        'twinether.ui-preferences.v1',
        JSON.stringify({ completed: true, detail: 'summary', wifiId: 'wifi', ethernetId: 'lan' })
      )
    )
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    const unavailableSummary = page.getByRole('region', { name: 'เส้นทางและการสลับ' })
    await unavailableSummary.getByText('อ่านสถานะไม่ได้', { exact: true }).waitFor()
    const unavailableTarget = unavailableSummary
      .locator('.prototype-line')
      .filter({ hasText: 'เป้าหมาย TwinEther' })
    assert.match(await unavailableTarget.innerText(), /ยังไม่ทราบ/)
    assert.doesNotMatch(await unavailableTarget.innerText(), /ยังไม่มีเป้าหมาย/)
    await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
    await page
      .getByText('อ่านสถานะ Auto Failover ไม่ได้', { exact: true })
      .waitFor({ timeout: 2000 })
    assert.equal(await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).isDisabled(), true)
    assert.equal(
      await page.getByRole('button', { name: 'เปิด Auto Failover', exact: true }).count(),
      0
    )
    await unavailable.close()
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce'
  })
  const page = await context.newPage(),
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(fixture)
  await page.addInitScript(() =>
    localStorage.setItem(
      'twinether.ui-preferences.v1',
      JSON.stringify({ completed: true, detail: 'detailed', wifiId: 'wifi', ethernetId: 'lan' })
    )
  )
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  await page.getByText('ยังไม่มีเป้าหมาย', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
  const panel = page.locator('article[aria-labelledby=auto-heading]')
  await panel.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
  assert.equal(
    await page.getByRole('dialog', { name: 'Auto failover และ recovery' }).isVisible(),
    true
  )
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'auto-preview')
  await panel.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
  await chooseSelectOption(page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByLabel('เส้นหลักที่ต้องการ'), 'wifi')
  await chooseSelectOption(page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByLabel('เส้นสำรอง'), 'lan')
  assert(
    await page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
      .isDisabled()
  )
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
  await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
  await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
  await panel.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
  await chooseSelectOption(page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByLabel('เส้นหลักที่ต้องการ'), 'wifi')
  await chooseSelectOption(page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByLabel('เส้นสำรอง'), 'lan')
  await page.evaluate(() => {
    window.fixture.route.winnerId = 'vpn'
    window.autoChange('off')
  })
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByText('Windows เลือกเส้นทางที่อยู่นอกคู่ที่เลือก', { exact: true })
    .waitFor({ timeout: 2000 })
  assert.equal(
    await page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
      .isDisabled(),
    true
  )
  await page.evaluate(() => {
    window.fixture.route.winnerId = 'wifi'
    window.autoChange('off')
  })
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByText('Windows เลือกเส้นทางที่อยู่นอกคู่ที่เลือก', { exact: true })
    .waitFor({ state: 'detached', timeout: 2000 })
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
    .click()
  assert.match(
    await page.getByRole('dialog', { name: 'Auto failover และ recovery' }).innerText(),
    /Connection เดิมไม่ย้ายเส้น/
  )
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'ยกเลิก', exact: true })
    .click()
  assert.deepEqual(await page.evaluate(() => window.fixture.calls), [])
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
    .click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' })
    .click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('status')
    .getByText(/รอสิทธิ์และผลตรวจทั้งสองเส้น/)
    .waitFor()
  assert.equal(
    await page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByRole('button', { name: 'หยุด Auto และคืนค่าเดิม' })
      .isVisible(),
    true
  )
  await page.keyboard.press('Escape')
  await panel.getByRole('button', { name: 'หยุด Auto และคืนค่าเดิม' }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.fixture.calls), [
    { preferredId: 'wifi', backupId: 'lan' }
  ])
  assert.equal(
    await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).isDisabled(),
    true
  )
  await page.evaluate(() => window.autoChange('switching', 'VERIFYING_ROUTE'))
  await panel
    .getByRole('status')
    .getByText(/กำลังสลับและตรวจ Internet/)
    .waitFor()
  await panel.getByText(/กำลังตรวจเส้นทางจริง/).waitFor()
  assert.equal(
    await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).isDisabled(),
    true
  )
  await page.evaluate(() => {
    window.fixture.status.targetId = 'lan'
    window.autoChange('backup', 'WATCHING')
  })
  await panel
    .getByRole('status')
    .getByText(/กำลังใช้เส้นสำรอง/)
    .waitFor()
  await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
  const routeSummary = page.getByRole('region', { name: 'เส้นทางและการสลับ' })
  await routeSummary.getByText('ไม่ตรงกัน', { exact: true }).waitFor({ timeout: 2000 })
  assert.match(await routeSummary.innerText(), /Default route ของ Windows[\s\S]*Wi-Fi/)
  assert.match(await routeSummary.innerText(), /เป้าหมาย TwinEther[\s\S]*Ethernet/)
  await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
  await page.evaluate(() => window.autoChange('paused', 'EXTERNAL_CHANGE'))
  await panel.getByText(/Windows หรือผู้ใช้เปลี่ยน Metric/).waitFor()
  await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
  await page
    .getByRole('region', { name: 'เส้นทางและการสลับ' })
    .getByText(/Windows หรือผู้ใช้เปลี่ยน Metric/)
    .waitFor({ timeout: 2000 })
  await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
  for (const theme of ['light', 'dark']) {
    await page.evaluate(
      (theme) => document.documentElement.setAttribute('data-theme', theme),
      theme
    )
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    assert.deepEqual(
      axe.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
      [],
      theme
    )
    const screenshot = fileURLToPath(
      new URL(`../docs/screenshots/m9-auto-${theme}.png`, import.meta.url)
    )
    fs.mkdirSync(path.dirname(screenshot), { recursive: true })
    await page.screenshot({ path: screenshot, fullPage: true })
  }
  await panel.getByRole('button', { name: 'หยุด Auto และคืนค่าเดิม' }).click()
  await panel.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
    .waitFor()
  await chooseSelectOption(page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByLabel('เส้นหลักที่ต้องการ'), 'wifi')
  await chooseSelectOption(page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByLabel('เส้นสำรอง'), 'lan')
  await page.evaluate(() => {
    window.fixture.cancel = true
  })
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
    .click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' })
    .click()
  await page.keyboard.press('Escape')
  await panel.getByText('ยกเลิกการขอสิทธิ์ Administrator แล้ว', { exact: true }).waitFor()
  await page.evaluate(() => {
    window.fixture.cancel = false
    window.fixture.startError = 'UAC_TIMEOUT'
  })
  await panel.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
    .click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' })
    .click()
  await page.keyboard.press('Escape')
  await panel
    .getByText('หมดเวลารอสิทธิ์ Administrator ตรวจสถานะก่อนลองใหม่', { exact: true })
    .waitFor({ timeout: 2000 })
  await page.evaluate(() => {
    window.fixture.startError = ''
  })
  await page.evaluate(() => {
    window.fixture.route.autoPending = { present: true, valid: false }
    window.autoChange('recovery', 'RECOVERY_REQUIRED')
  })
  await panel
    .getByText('ข้อมูล recovery ไม่สมบูรณ์ ระบบจะไม่เดาค่าที่ต้องคืน', { exact: true })
    .waitFor()
  assert.equal(await panel.getByRole('button', { name: 'กู้ค่าเดิมของ Auto (UAC)' }).count(), 0)
  await panel.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
  const recoveryDialog = page.getByRole('dialog', { name: 'Auto failover และ recovery' })
  await recoveryDialog
    .getByText('ข้อมูล recovery ไม่สมบูรณ์ ระบบจะไม่เดาค่าที่ต้องคืน', { exact: true })
    .waitFor()
  assert.equal(
    await recoveryDialog.getByRole('button', { name: 'กู้ค่าเดิมของ Auto (UAC)' }).count(),
    0
  )
  await page.evaluate(() => {
    window.fixture.route.autoPending = { present: true, valid: true }
    window.autoChange('recovery', 'RECOVERY_REQUIRED')
  })
  await recoveryDialog.getByRole('button', { name: 'กู้ค่าเดิมของ Auto (UAC)' }).click()
  await recoveryDialog.getByText('ปิดอยู่', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await panel.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
    .waitFor()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
    .click()
  await page
    .getByRole('dialog', { name: 'Auto failover และ recovery' })
    .getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' })
    .click()
  await page.keyboard.press('Escape')
  await panel.getByRole('button', { name: 'หยุด Auto และคืนค่าเดิม' }).waitFor()
  await page.evaluate(() => {
    window.fixture.failStop = true
  })
  await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
  await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).click()
  await page
    .getByText('ยังหยุดติดตามไม่ได้ เพราะ Auto คืนค่าไม่ครบ กรุณาไปกู้ค่าเดิมในหน้าเส้นทาง', {
      exact: true
    })
    .waitFor({ timeout: 2000 })
  assert.equal(
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).isVisible(),
    true
  )
  assert.equal(await page.evaluate(() => window.fixture.monitoringStops), 0)
  await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
  await panel.getByRole('button', { name: 'กู้ค่าเดิมของ Auto (UAC)' }).click()
  await page.evaluate(() => {
    window.fixture.failStop = false
  })
  await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
  await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).click()
  await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.fixture.monitoringStops), 1)
  assert.deepEqual(errors, [])
  console.log(
    'M9 UI: pair/readiness/confirmation/cancel/start/manual lock/pause/stop/recovery/Light-Dark/axe passed'
  )
  await context.close()

  // One continuous first-run journey exercises state across every main surface.
  {
    const journey = await browser.newContext({ reducedMotion: 'reduce' })
    const page = await journey.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(fixture)
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await waitForSelectValue(page
      .getByLabel('Wi-Fi บนหน้าภาพรวม'), 'wifi')
    await page.getByRole('button', { name: 'เริ่มใช้งาน', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    const session = await page.evaluate(() => window.fixture.monitoringSession)
    await page.evaluate(() => window.emitTraffic('offline'))
    const wifiCard = page
      .locator('.traffic-card')
      .filter({ has: page.getByRole('heading', { name: 'Wi-Fi', exact: true }) })
    await wifiCard.getByText('ไม่ได้เชื่อมต่อ', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'ดูรายละเอียด Wi-Fi', exact: true }).click()
    const wifiDetails = page
      .locator('#adapter-detail-wifi')
      .filter({ has: page.getByRole('heading', { name: 'Wi-Fi', exact: true }) })
    await wifiDetails.getByText('ไม่ได้เชื่อมต่อ', { exact: true }).waitFor({ timeout: 2000 })
    await page.evaluate(() => window.emitTraffic('live'))
    await wifiDetails.getByText('เชื่อมต่อแล้ว', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
    const auto = page.locator('article[aria-labelledby=auto-heading]')
    await auto.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
    await chooseSelectOption(page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByLabel('เส้นหลักที่ต้องการ'), 'wifi')
    await chooseSelectOption(page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByLabel('เส้นสำรอง'), 'lan')
    await page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
      .click()
    await page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' })
      .click()
    await page.keyboard.press('Escape')
    await auto
      .getByRole('status')
      .getByText(/รอสิทธิ์และผลตรวจทั้งสองเส้น/)
      .waitFor()
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
    await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
    await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
    await page.getByRole('button', { name: 'ล็อกอินผ่านและยืนยัน (UAC)' }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page
      .getByRole('region', { name: 'เส้นทางและการสลับ' })
      .getByText('รอผลตรวจ', { exact: true })
      .waitFor()
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
    await page.getByRole('button', { name: 'ล็อกอินผ่านและยืนยัน (UAC)' }).waitFor()
    assert.equal(await page.evaluate(() => window.fixture.monitoringSession), session)
    assert.equal(await page.evaluate(() => window.fixture.hostsRollbacks), 0)
    assert.deepEqual(errors, [])
    await journey.close()
    console.log(
      'Cross-page journey: onboarding/monitor/disconnect/diagnostics/Auto/hosts/session passed'
    )
  }
  {
    const unavailable = await browser.newContext()
    const page = await unavailable.newPage()
    await page.addInitScript(fixture)
    await page.addInitScript(() =>
      localStorage.setItem(
        'twinether.ui-preferences.v1',
        JSON.stringify({ completed: true, detail: 'summary', wifiId: 'wifi', ethernetId: 'lan' })
      )
    )
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
    const auto = page.locator('article[aria-labelledby=auto-heading]')
    await auto.getByRole('button', { name: 'ดูขั้นตอนตั้งค่าและ recovery' }).click()
    await chooseSelectOption(page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByLabel('เส้นหลักที่ต้องการ'), 'wifi')
    await chooseSelectOption(page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByLabel('เส้นสำรอง'), 'lan')
    await page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByRole('button', { name: 'เปิด Auto Failover', exact: true })
      .click()
    await page
      .getByRole('dialog', { name: 'Auto failover และ recovery' })
      .getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' })
      .click()
    await page.keyboard.press('Escape')
    await auto.getByRole('button', { name: 'หยุด Auto และคืนค่าเดิม' }).waitFor()
    await page.evaluate(() => {
      window.autoChange('paused', 'AGENT_UNAVAILABLE')
      window.emitAgentStatus('unavailable')
    })
    await page.getByRole('button', { name: 'เส้นทาง', exact: true }).waitFor({ timeout: 2000 })
    for (const choice of await page.locator('[data-route-choice]').all()) {
      assert.match(await choice.innerText(), /ไม่ทราบสถานะ/)
      assert.equal(await choice.getByRole('radio').isDisabled(), true)
    }
    await auto.getByRole('button', { name: 'หยุด Auto และคืนค่าเดิม' }).click()
    await page.evaluate(() => {
      window.fixture.hostsState = 'awaiting-login'
    })
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click({ timeout: 2000 })
    const unavailableDiagnostics = page.getByRole('tabpanel')
    await unavailableDiagnostics.getByText('ไม่ทราบสถานะ', { exact: true }).waitFor()
    assert.equal(
      await unavailableDiagnostics.getByText('เชื่อมต่อแล้ว', { exact: true }).count(),
      0
    )
    const ipv4Row = page
      .locator('dl > div')
      .filter({ has: page.getByText('IPv4', { exact: true }) })
    assert.equal(await ipv4Row.locator('dd').innerText(), '—')
    assert.equal(await page.getByRole('checkbox', { name: 'ติดตาม Wi-Fi' }).isDisabled(), true)
    await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
    await page.getByRole('button', { name: 'คืนรายการ hosts (UAC)' }).waitFor({ timeout: 2000 })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'เริ่ม Network agent ใหม่' }).click()
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByText('Agent: พร้อม', { exact: false }).waitFor()
    await unavailable.close()
    console.log('Agent unavailable: Auto remains stoppable before restart')
  }
} finally {
  await browser.close()
  server.close()
}
