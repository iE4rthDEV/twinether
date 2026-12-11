import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(scriptDir, '../out/renderer')
const screenshots = path.join(scriptDir, '../docs/screenshots')
const server = http.createServer((req, res) => {
  const file = path.join(
    root,
    decodeURIComponent(req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0])
  )
  const types = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff'
  }
  try {
    const data = fs.readFileSync(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
;(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: 'reduce'
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() => {
      const ids = ['lan', 'wifi']
      window.fixture = {
        portal: 'not_detected',
        portalHttp: 200,
        offline: [],
        gateway: 'reachable',
        internet: 'ok',
        failStart: false,
        session: null,
        elapsed: 0
      }
      const adapters = () =>
        ids.map((id) => ({
          id,
          name: id === 'lan' ? 'Ethernet' : 'Wi-Fi',
          description: 'Fixture adapter',
          type: id === 'lan' ? 'ethernet' : 'wifi',
          isPhysical: true,
          status: window.fixture.offline.includes(id) ? 'disconnected' : 'connected',
          ipv4: '192.0.2.2',
          gateway: '192.0.2.1',
          dns: ['192.0.2.1']
        }))
      let listener, timer
      const emit = () =>
        listener?.({
          sessionId: window.fixture.session,
          elapsedMs: (window.fixture.elapsed += 1000),
          samples: ids.map((interfaceId) => ({
            interfaceId,
            downloadMbps: 4,
            uploadMbps: 1,
            state: window.fixture.offline.includes(interfaceId) ? 'offline' : 'live'
          }))
        })
      window.backend = {
        getBackendStatus: async () => 'ready',
        onBackendStatusChanged: () => () => {},
        restartBackend: async () => {},
        getSavedSelection: async () => ids,
        saveSelection: async () => {},
        getNetworkInterfaces: async () => adapters(),
        onMonitoringUpdate: (fn) => {
          listener = fn
          return () => {
            listener = undefined
          }
        },
        startMonitoring: async (session) => {
          if (window.fixture.failStart) throw Error('fixture failed start')
          window.fixture.session = session
          window.fixture.elapsed = 0
          timer = setInterval(emit, 1000)
        },
        stopMonitoring: async () => clearInterval(timer),
        onInternetRouteChanged: () => () => {},
        getGatewayHealth: async (interfaceId) => ({
          interfaceId,
          sourceIp: '192.0.2.2',
          gateway: '192.0.2.1',
          status: interfaceId === 'lan' ? window.fixture.gateway : 'reachable',
          latencyMs: 1,
          checkedAt: Date.now(),
          errorCode: null
        }),
        getDnsHealth: async (interfaceId) => ({
          interfaceId,
          sourceIp: '192.0.2.2',
          server: '192.0.2.1',
          probeName: 'example.com',
          status: 'reachable',
          latencyMs: 1,
          checkedAt: Date.now(),
          responseCode: 0
        }),
        getCaptivePortal: async (sessionId, interfaceId) => ({
          sessionId,
          scope: 'per_interface',
          endpoint: 'http://www.msftconnecttest.com/connecttest.txt',
          routeEpoch: 1,
          samples: [
            {
              interfaceId,
              status: interfaceId === 'wifi' ? window.fixture.portal : 'not_detected',
              reason: 'fixture',
              httpStatus: window.fixture.portalHttp,
              checkedAt: Date.now()
            }
          ]
        }),
        getInternetHealth: async (sessionId, interfaceId) => ({
          sessionId,
          scope: 'per_interface',
          endpoint: 'https://api.ipify.org/',
          routeEpoch: 1,
          samples: [
            {
              interfaceId,
              status: interfaceId === 'lan' ? window.fixture.internet : 'ok',
              reason: 'interface_bound',
              httpsLatencyMs: 20,
              checkedAt: Date.now()
            }
          ]
        })
      }
    })
    await page.clock.install()
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    await page.clock.runFor(46000)
    const loss = page.locator('.packet-loss-health')
    const portal = page.locator('.captive-portal-health')
    assert.equal(await loss.count(), 2)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.packet-loss-health')].every((e) =>
        e.textContent.includes('0%')
      )
    )
    await page.evaluate(() => {
      window.fixture.portal = 'login_required'
      window.fixture.portalHttp = 302
    })
    await page.clock.runFor(30000)
    await page.waitForFunction(() =>
      document.querySelectorAll('.captive-portal-health')[1].textContent.includes('Login Required')
    )
    assert.match(await portal.nth(0).innerText(), /ไม่พบ Portal/)
    assert.doesNotMatch(await portal.nth(1).innerText(), /Adapter Offline/)
    await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()))
    fs.mkdirSync(screenshots, { recursive: true })
    await page.screenshot({
      path: path.join(screenshots, 'm6-diagnostics-login-required.png'),
      fullPage: true
    })
    assert.equal(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
        .violations.length,
      0
    )
    await page.evaluate(() => {
      window.fixture.portal = 'unknown'
      window.fixture.portalHttp = 503
    })
    await page.clock.runFor(30000)
    await page.waitForFunction(() =>
      document.querySelectorAll('.captive-portal-health')[1].textContent.includes('Unknown')
    )
    await page.evaluate(() => {
      window.fixture.portal = 'not_detected'
      window.fixture.portalHttp = 200
    })
    await page.clock.runFor(30000)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.captive-portal-health')].every((e) =>
        e.textContent.includes('ไม่พบ Portal')
      )
    )
    // Discovery intentionally still says Connected until its 15s refresh. An
    // authoritative 1s offline sample must invalidate the warmed loss window.
    await page.evaluate(() => {
      window.fixture.offline = ['lan']
    })
    await page.clock.runFor(1100)
    await page.waitForFunction(() =>
      document.querySelectorAll('.packet-loss-health')[0].textContent.includes('Unknown')
    )
    assert.match(await loss.nth(1).innerText(), /0%/)
    await page.evaluate(() => {
      window.fixture.offline = []
    })
    await page.clock.runFor(1100)
    assert.match(await loss.nth(0).innerText(), /Unknown/)
    await page.clock.runFor(50000)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.packet-loss-health')].every((e) =>
        e.textContent.includes('0%')
      )
    )
    await page.evaluate(() => {
      window.fixture.gateway = 'no_reply'
    })
    await page.clock.runFor(11000)
    assert.doesNotMatch(await loss.nth(0).locator('strong').innerText(), /^(0%|Unknown)$/)
    assert.match(await loss.nth(1).innerText(), /0%/)
    await page.evaluate(() => {
      window.fixture.gateway = 'reachable'
    })
    await page.clock.runFor(6000)
    // Session changes reset Packet Loss, including when the previous session
    // had enough data; theme/section changes do not reset it.
    const before = await loss.nth(0).innerText()
    await page.getByRole('button', { name: 'เหตุการณ์', exact: true }).click()
    assert.ok((await page.locator('.event-log-row').count()) >= 2)
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    assert.equal(await loss.nth(0).innerText(), before)
    await page.clock.runFor(1000)
    await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()))
    assert.ok(
      await page.evaluate(
        () => Number(getComputedStyle(document.querySelector('.traffic-section')).opacity) > 0.99
      )
    )
    fs.mkdirSync(screenshots, { recursive: true })
    const checks = []
    for (const theme of ['light', 'dark']) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme
      }, theme)
      for (const width of [1440, 1024, 768]) {
        await page.setViewportSize({ width, height: 1000 })
        const result = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze()
        checks.push({
          theme,
          width,
          violations: result.violations.map((v) => ({
            id: v.id,
            nodes: v.nodes.map((n) => n.target)
          }))
        })
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false
        )
        await page.screenshot({
          path: `${screenshots}/m6-diagnostics-${theme}-${width}.png`,
          fullPage: true
        })
      }
    }
    console.log(JSON.stringify({ accessibility: checks }))
    assert.ok(checks.every((c) => c.violations.length === 0))
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).click()
    assert.ok((await loss.nth(0).innerText()).includes('เริ่มติดตาม'))
    assert.ok(!(await portal.nth(1).innerText()).includes('Login Required'))
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    await page.clock.runFor(1500)
    assert.match(await loss.nth(0).innerText(), /Unknown/)
    await page.getByRole('button', { name: 'เหตุการณ์', exact: true }).click()
    await page.getByText('ยังไม่มีเหตุการณ์ในรอบนี้').waitFor()
    assert.deepEqual(errors, [])
    console.log(
      'PASS: packet loss warmup/loss/reconnect reset, portal login/unknown/recovery per interface, navigation/session continuity, no page errors'
    )
  } finally {
    await browser.close()
  }
})()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => server.close())
