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
        pauseTraffic: false,
        healthTimestamp: null,
        omitHealthTimestamp: false,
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
      const backendListeners = new Set()
      window.fixture.emitBackendStatus = (status) => {
        for (const callback of backendListeners) callback(status)
      }
      const emit = () =>
        !window.fixture.pauseTraffic &&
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
        onBackendStatusChanged: (fn) => {
          backendListeners.add(fn)
          return () => backendListeners.delete(fn)
        },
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
          checkedAt: window.fixture.omitHealthTimestamp
            ? undefined
            : (window.fixture.healthTimestamp ?? Date.now()),
          errorCode: null
        }),
        getDnsHealth: async (interfaceId) => ({
          interfaceId,
          sourceIp: '192.0.2.2',
          server: '192.0.2.1',
          probeName: 'example.com',
          status: 'reachable',
          latencyMs: 1,
          checkedAt: window.fixture.omitHealthTimestamp
            ? undefined
            : (window.fixture.healthTimestamp ?? Date.now()),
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
              checkedAt: window.fixture.omitHealthTimestamp
                ? undefined
                : (window.fixture.healthTimestamp ?? Date.now())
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
              checkedAt: window.fixture.omitHealthTimestamp
                ? undefined
                : (window.fixture.healthTimestamp ?? Date.now())
            }
          ]
        })
      }
    })
    await page.clock.install()
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    await page.getByRole('heading', { name: 'เลือกรูปแบบการแสดงผล' }).waitFor()
    await page.getByLabel('แบบละเอียด').check()
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await page.getByRole('heading', { name: 'เลือกคู่เครือข่าย' }).waitFor()
    await page.getByRole('button', { name: 'ย้อนกลับ', exact: true }).click()
    assert.equal(await page.getByLabel('แบบละเอียด').isChecked(), true)
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await page.getByRole('button', { name: 'เริ่มใช้งาน', exact: true }).click()
    assert.equal(await page.evaluate(() => window.fixture.session), null)
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    assert.deepEqual(await page.locator('.traffic-card h3').allTextContents(), [
      'Wi-Fi',
      'Ethernet'
    ])
    const sessionBeforeSettings = await page.evaluate(() => window.fixture.session)
    await page.getByRole('button', { name: 'เส้นทาง', exact: true }).click()
    await page.getByRole('heading', { name: 'เส้นทางเครือข่าย', exact: true }).waitFor()
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    await page.getByRole('heading', { name: 'วินิจฉัยเครือข่าย', exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.fixture.session), sessionBeforeSettings)
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    await page.getByRole('heading', { name: 'ตั้งค่า', exact: true }).waitFor()
    await page.getByRole('switch', { name: 'โหมดมืดในตั้งค่า' }).click()
    assert.equal(await page.evaluate(() => window.fixture.session), sessionBeforeSettings)
    await page.getByLabel('แบบสรุป').check()
    await page.getByLabel('Wi-Fi บนหน้าภาพรวม').selectOption('')
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByText('ยังไม่ได้เลือก Wi-Fi', { exact: true }).waitFor()
    assert.equal(await page.locator('.traffic-card').count(), 1)
    assert.equal(await page.locator('.packet-loss-health').count(), 0)
    assert.equal(await page.evaluate(() => window.fixture.session), sessionBeforeSettings)
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    await page.getByLabel('แบบละเอียด').check()
    await page.getByLabel('Wi-Fi บนหน้าภาพรวม').selectOption('wifi')
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.fixture.session), sessionBeforeSettings)
    await page.clock.runFor(46000)
    const loss = page.locator('.packet-loss-health')
    const wifiCard = page
      .locator('.traffic-card')
      .filter({ has: page.getByRole('heading', { name: 'Wi-Fi', exact: true }) })
    const lanCard = page
      .locator('.traffic-card')
      .filter({ has: page.getByRole('heading', { name: 'Ethernet', exact: true }) })
    const wifiLoss = wifiCard.locator('.packet-loss-health')
    const lanLoss = lanCard.locator('.packet-loss-health')
    const wifiPortal = wifiCard.locator('.captive-portal-health')
    const lanPortal = lanCard.locator('.captive-portal-health')
    assert.equal(await loss.count(), 2)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.packet-loss-health')].every((e) =>
        e.textContent.includes('0%')
      )
    )
    const wallBeforeRewind = await page.evaluate(() => Date.now())
    await page.clock.setSystemTime(wallBeforeRewind - 3600000)
    await page.evaluate(() => {
      window.fixture.pauseTraffic = true
    })
    await page.clock.runFor(7000)
    await lanCard.getByText('ข้อมูล traffic เก่า', { exact: true }).waitFor({ timeout: 2000 })
    assert.match(await lanCard.locator('[data-rate=download]').innerText(), /—/)
    await page.clock.setSystemTime(wallBeforeRewind + 7000)
    await page.evaluate(() => {
      window.fixture.pauseTraffic = false
    })
    await page.clock.runFor(1100)
    await lanCard.getByText('กำลังรับข้อมูล', { exact: true }).waitFor()
    await page.evaluate(() => {
      window.fixture.portal = 'login_required'
      window.fixture.portalHttp = 302
    })
    await page.clock.runFor(30000)
    await wifiPortal.getByText('Login Required', { exact: false }).waitFor()
    assert.match(await lanPortal.innerText(), /ไม่พบ Portal/)
    assert.doesNotMatch(await wifiPortal.innerText(), /Adapter Offline/)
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
    await wifiPortal.getByText('Unknown', { exact: false }).waitFor()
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
    await lanLoss.getByText('Unknown', { exact: false }).waitFor()
    await lanCard.getByText('ไม่ได้เชื่อมต่อ', { exact: true }).waitFor({ timeout: 2000 })
    assert.match(await wifiLoss.innerText(), /0%/)
    await page.evaluate(() => {
      window.fixture.offline = []
    })
    await page.clock.runFor(1100)
    assert.match(await lanLoss.innerText(), /Unknown/)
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
    assert.doesNotMatch(await lanLoss.locator('strong').innerText(), /^(0%|Unknown)$/)
    assert.match(await wifiLoss.innerText(), /0%/)
    await page.evaluate(() => {
      window.fixture.gateway = 'reachable'
    })
    await page.clock.runFor(6000)
    // Session changes reset Packet Loss, including when the previous session
    // had enough data; theme/section changes do not reset it.
    const recentEvents = page.getByRole('region', { name: 'เหตุการณ์ล่าสุด' })
    assert.ok((await recentEvents.locator('li').count()) >= 2)
    assert.ok((await recentEvents.locator('li').count()) <= 3)
    const before = await lanLoss.innerText()
    await page.getByRole('button', { name: 'เหตุการณ์', exact: true }).click()
    assert.ok((await page.locator('.event-log-row').count()) >= 2)
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    assert.equal(await lanLoss.innerText(), before)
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
    await page.evaluate(() => {
      window.fixture.healthTimestamp = Date.now()
    })
    await page.clock.runFor(70000)
    for (const selector of [
      '.gateway-health:not(.dns-health):not(.internet-health):not(.packet-loss-health):not(.captive-portal-health)',
      '.dns-health',
      '.internet-health',
      '.packet-loss-health',
      '.captive-portal-health'
    ]) {
      assert.match(await lanCard.locator(selector).first().innerText(), /ข้อมูลเก่า/)
    }
    await page.evaluate(() => {
      window.fixture.omitHealthTimestamp = true
      window.fixture.healthTimestamp = null
    })
    await page.clock.runFor(70000)
    assert.match(await lanCard.locator('.dns-health').innerText(), /ข้อมูลเก่า/)
    assert.match(await lanCard.locator('.internet-health').innerText(), /ข้อมูลเก่า/)
    assert.match(await lanCard.locator('.captive-portal-health').innerText(), /ข้อมูลเก่า/)
    await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
    const lanDetails = page
      .locator('.adapter-card')
      .filter({ has: page.getByRole('heading', { name: 'Ethernet', exact: true }) })
    for (const selector of [
      '.dns-health',
      '.internet-health',
      '.packet-loss-health',
      '.captive-portal-health'
    ]) {
      assert.match(await lanDetails.locator(selector).innerText(), /ข้อมูลเก่า/)
    }
    await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
    await page.evaluate(() => {
      window.fixture.healthTimestamp = null
      window.fixture.omitHealthTimestamp = false
    })
    const recentBeforeStop = await recentEvents.locator('li').allTextContents()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).click()
    assert.deepEqual(await recentEvents.locator('li').allTextContents(), recentBeforeStop)
    assert.ok((await lanLoss.innerText()).includes('เริ่มติดตาม'))
    assert.match(await lanCard.locator('[data-rate=download]').innerText(), /—/)
    assert.ok(!(await wifiPortal.innerText()).includes('Login Required'))
    await page.evaluate(() => {
      window.fixture.failStart = true
    })
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByText('เริ่มติดตามไม่สำเร็จ ลองอีกครั้ง').waitFor()
    assert.deepEqual(await recentEvents.locator('li').allTextContents(), recentBeforeStop)
    await page.evaluate(() => {
      window.fixture.failStart = false
    })
    await page.getByRole('button', { name: 'เริ่มติดตาม', exact: true }).click()
    await page.getByRole('button', { name: 'หยุดติดตาม', exact: true }).waitFor()
    await page.clock.runFor(1500)
    assert.equal(await recentEvents.locator('li').count(), 0)
    assert.match(await lanLoss.innerText(), /Unknown/)
    await page.getByRole('button', { name: 'เหตุการณ์', exact: true }).click()
    await page.getByText('ยังไม่มีเหตุการณ์ในรอบนี้').waitFor()
    await page.evaluate(() => window.fixture.emitBackendStatus('unavailable'))
    await page.getByRole('heading', { name: 'ยังเชื่อมต่อ Agent ไม่ได้' }).waitFor()
    await page.getByRole('button', { name: 'ตั้งค่า', exact: true }).click()
    assert.equal(
      await page.getByRole('heading', { name: 'ตั้งค่า', exact: true }).isVisible(),
      true
    )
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
