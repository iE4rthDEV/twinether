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
function fixture() {
  const ids = ['lan', 'wifi']
  const listeners = new Set()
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
  window.fixture = { status, route, calls: [], cancel: false }
  const change = (phase, reason = '') => {
    Object.assign(status, { phase, reason })
    for (const listener of listeners) listener(structuredClone(status))
  }
  window.autoChange = change
  window.backend = {
    getBackendStatus: async () => 'ready',
    onBackendStatusChanged: () => () => {},
    restartBackend: async () => {},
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
    startMonitoring: async () => {},
    stopMonitoring: async () => {},
    onMonitoringUpdate: () => () => {},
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
    getAutoFailoverStatus: async () => structuredClone(status),
    onAutoFailoverChanged: (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    startAutoFailover: async (pair) => {
      window.fixture.calls.push(pair)
      if (window.fixture.cancel) throw Error('UAC_CANCELLED')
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
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce'
  })
  const page = await context.newPage(),
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(fixture)
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  await page.getByRole('button', { name: 'การ์ดเครือข่าย', exact: true }).click()
  const panel = page.locator('.auto-panel')
  await panel.getByLabel('เส้นหลักที่ต้องการ').selectOption('wifi')
  await panel.getByLabel('เส้นสำรอง').selectOption('lan')
  assert(await panel.getByRole('button', { name: 'เปิด Auto Failover', exact: true }).isDisabled())
  await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
  await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
  await page.getByRole('button', { name: 'การ์ดเครือข่าย', exact: true }).click()
  await panel.getByLabel('เส้นหลักที่ต้องการ').selectOption('wifi')
  await panel.getByLabel('เส้นสำรอง').selectOption('lan')
  await panel.getByRole('button', { name: 'เปิด Auto Failover', exact: true }).click()
  assert.match(await panel.innerText(), /Connection เดิมไม่ย้ายเส้น/)
  await panel.getByRole('button', { name: 'ยกเลิก', exact: true }).click()
  assert.deepEqual(await page.evaluate(() => window.fixture.calls), [])
  await panel.getByRole('button', { name: 'เปิด Auto Failover', exact: true }).click()
  await panel.getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' }).click()
  await panel.getByRole('button', { name: 'หยุด Auto และคืนค่าเดิม' }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.fixture.calls), [
    { preferredId: 'wifi', backupId: 'lan' }
  ])
  assert.equal(await page.getByRole('button', { name: 'ตั้ง Ethernet เป็นเส้นหลัก' }).count(), 0)
  await page.evaluate(() => window.autoChange('backup', 'WATCHING'))
  await panel.getByText(/กำลังใช้เส้นสำรอง/).waitFor()
  await page.evaluate(() => window.autoChange('paused', 'EXTERNAL_CHANGE'))
  await panel.getByText(/Windows หรือผู้ใช้เปลี่ยน Metric/).waitFor()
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
  await panel.getByRole('button', { name: 'เปิด Auto Failover', exact: true }).waitFor()
  await page.evaluate(() => {
    window.fixture.cancel = true
  })
  await panel.getByRole('button', { name: 'เปิด Auto Failover', exact: true }).click()
  await panel.getByRole('button', { name: 'ยืนยันเปิด Auto และขอสิทธิ์' }).click()
  await panel.getByText('ยกเลิกการขอสิทธิ์ Administrator แล้ว', { exact: true }).waitFor()
  await page.evaluate(() => {
    window.fixture.cancel = false
  })
  await page.evaluate(() => {
    window.fixture.route.autoPending = { present: true, valid: true }
    window.autoChange('recovery', 'RECOVERY_REQUIRED')
  })
  await panel.getByRole('button', { name: 'กู้ค่าเดิมของ Auto (UAC)' }).click()
  await panel.getByRole('button', { name: 'เปิด Auto Failover', exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'M9 UI: pair/readiness/confirmation/cancel/start/manual lock/pause/stop/recovery/Light-Dark/axe passed'
  )
  await context.close()
} finally {
  await browser.close()
  server.close()
}
