// M8 UI check against a mocked backend: confirmation step, UAC cancel, pending recovery,
// unavailable Helper. No Windows setting is changed; it runs the built renderer in Edge.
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
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0]
  try {
    const file = path.join(root, decodeURIComponent(url === '/' ? '/index.html' : url))
    const data = fs.readFileSync(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
})

function installBackend(initial) {
  const ids = ['lan', 'wifi']
  const status = (winnerId, pending = { present: false }) => ({
    available: true,
    winnerId,
    interfaces: ids.map((id, index) => ({
      id,
      index,
      metric: 10,
      automatic: false,
      routeMetric: 10,
      effective: 20
    })),
    pending,
    lastResult: null
  })
  window.calls = { set: [], restore: 0 }
  window.fixture = { current: initial.status ?? status('wifi'), next: null }
  window.portalFixture = {
    ssid: 'Dorm',
    profiles: [],
    cancelled: false,
    phase: 'active',
    history: [],
    recoveryCalls: 0
  }
  window.makeStatus = status
  window.backend = {
    getBackendStatus: async () => 'ready',
    onBackendStatusChanged: () => () => {},
    restartBackend: async () => {},
    getSavedSelection: async () => [],
    saveSelection: async () => {},
    getNetworkInterfaces: async () =>
      ids.map((id) => ({
        id,
        name: id === 'lan' ? 'Ethernet' : 'Wi-Fi',
        description: id,
        type: id === 'lan' ? 'ethernet' : 'wifi',
        isPhysical: true,
        status: 'connected',
        ipv4: '192.0.2.2',
        gateway: '192.0.2.1',
        dns: ['192.0.2.1']
      })),
    onMonitoringUpdate: () => () => {},
    onInternetRouteChanged: () => () => {},
    getRouteStatus: async () => window.fixture.current,
    getPortalDnsStatus: async () => ({
      enabled: true,
      phase: window.portalFixture.phase,
      profiles: window.portalFixture.profiles,
      history: window.portalFixture.history,
      checkedAt: Date.now()
    }),
    getPortalHostsStatus: async () => window.portalFixture.hosts ?? { state: 'missing' },
    startPortalHostsMigration: async (profile) => {
      if (profile.ssid !== 'Office') throw Error('Wrong profile for migration')
      window.portalFixture.hosts = { state: 'awaiting-login' }
      return 'OK'
    },
    rollbackPortalHostsMigration: async () => {
      window.portalFixture.hosts = { state: 'rolled-back', candidate: 'login.example' }
      return 'OK'
    },
    observePortalDns: async () => ({
      ssid: window.portalFixture.ssid,
      accessPoint: '12:34:56:78:9a:bc',
      dhcpDnsServers: ['192.0.2.1']
    }),
    inspectPortalDns: async () => ({
      ssid: window.portalFixture.ssid,
      accessPoint: '12:34:56:78:9a:bc',
      suggestedHostname: 'suggestion.example',
      portal: 'login_required',
      dns: 'unknown',
      checkedHostname: null,
      checkedAt: Date.now()
    }),
    configurePortalDns: async (profile) => {
      if (window.portalFixture.cancelled) return 'UAC_CANCELLED'
      const others = window.portalFixture.profiles.filter(
        (entry) => entry.interfaceId !== profile.interfaceId || entry.ssid !== profile.ssid
      )
      window.portalFixture.profiles = [...others, { ...profile, phase: 'active' }]
      return 'OK'
    },
    deletePortalDns: async (profile) => {
      window.portalFixture.profiles = window.portalFixture.profiles.filter(
        (entry) => entry.interfaceId !== profile.interfaceId || entry.ssid !== profile.ssid
      )
      return 'OK'
    },
    recoverPortalDns: async () => {
      window.portalFixture.recoveryCalls++
      return 'PORTAL_CHANGE_FAILED'
    },
    setPrimaryRoute: async (id) => {
      window.calls.set.push(id)
      const result = window.fixture.next
      if (result.status) window.fixture.current = result.status
      return result
    },
    restoreRoute: async () => {
      window.calls.restore += 1
      const result = window.fixture.next
      if (result.status) window.fixture.current = result.status
      return result
    }
  }
}

async function open(browser, initial) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce'
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(installBackend, initial)
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  await page.getByRole('button', { name: 'การ์ดเครือข่าย', exact: true }).click()
  await page.locator('.adapter-card').first().waitFor()
  return { page, errors, context }
}

;(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    {
      const { page, errors, context } = await open(browser, {})
      for (const [ssid, hostname] of [
        ['Dorm', 'portal.example'],
        ['Office', 'login.example']
      ]) {
        await page.evaluate((name) => {
          window.portalFixture.ssid = name
        }, ssid)
        await page.getByLabel(/^Wi-Fi/).selectOption('wifi')
        await page.getByText(`SSID ${ssid} · AP`, { exact: false }).waitFor()
        if (ssid === 'Dorm') {
          const check = page.getByRole('button', { name: 'ตรวจ DNS และหน้า Portal' })
          await check.click()
          await page.getByRole('button', { name: 'ไม่ใช้ชื่อที่เสนอ' }).click()
          assert.equal(await page.getByLabel('ชื่อ Portal', { exact: true }).inputValue(), '')
          await page.getByText('ตรวจพบสัญญาณว่าต้องล็อกอิน', { exact: true }).waitFor()
          await page.getByText(/ยังยืนยันไม่ได้ · ต้องบันทึกชื่อ Portal/).waitFor()
          await check.click()
          await page.getByRole('button', { name: 'ใช้ชื่อที่เสนอ', exact: true }).click()
          assert.equal(
            await page.getByLabel('ชื่อ Portal', { exact: true }).inputValue(),
            'suggestion.example'
          )
          assert.equal(await page.evaluate(() => window.portalFixture.profiles.length), 0)
        }
        await page.getByLabel('ชื่อ Portal', { exact: true }).fill(hostname)
        await page.getByLabel(/^DNS จาก DHCP/).selectOption('192.0.2.1')
        await page.getByRole('button', { name: 'เพิ่มเครือข่าย (UAC)' }).click()
        await page.getByRole('button', { name: `แก้ไข ${ssid}`, exact: true }).waitFor()
      }
      await page.getByRole('button', { name: 'แก้ไข Office', exact: true }).click()
      const allowlist = page.getByLabel('AP ที่อนุญาต', { exact: false })
      await allowlist.fill('12:34:56:78:9a:bc\n12:34:56:78:9a:bd')
      await page.evaluate(() => {
        window.portalFixture.cancelled = true
      })
      await page.getByRole('button', { name: 'บันทึกเครือข่าย (UAC)' }).click()
      await page.getByText('ยกเลิกการขอสิทธิ์แล้ว').waitFor()
      assert.equal(
        await page.evaluate(
          () => window.portalFixture.profiles.find((p) => p.ssid === 'Office').accessPoints.length
        ),
        1
      )
      await page.evaluate(() => {
        window.portalFixture.cancelled = false
      })
      await page.getByRole('button', { name: 'บันทึกเครือข่าย (UAC)' }).click()
      await page.getByText('พบกฎ DNS ของ TwinEther · 2 AP', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'ลบ Dorm', exact: true }).click()
      await page.getByRole('button', { name: 'ลบเครือข่าย (UAC)' }).click()
      await page
        .getByRole('button', { name: 'แก้ไข Dorm', exact: true })
        .waitFor({ state: 'detached' })
      await page.getByRole('button', { name: 'แก้ไข Office', exact: true }).waitFor()
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'candidate', candidate: 'login.example' }
      })
      await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
      assert.equal(await page.evaluate(() => window.portalFixture.hosts.state), 'candidate')
      await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
      await page.getByRole('button', { name: 'ล็อกอินผ่านและยืนยัน (UAC)' }).waitFor()
      await page.getByRole('button', { name: 'คืนรายการ hosts (UAC)' }).click()
      await page.getByText('คืนรายการ hosts ทดลองแล้ว', { exact: true }).waitFor()
      await page.evaluate(() => {
        window.portalFixture.phase = 'recovery-required'
        window.portalFixture.history = [
          { ssid: 'Office', code: 'recovery-conflict', at: Date.now() }
        ]
      })
      await page.getByRole('button', { name: 'ลองกู้ Portal DNS (UAC)' }).click()
      await page.getByText('เปลี่ยนการตั้งค่า Portal DNS ไม่สำเร็จ ตรวจสถานะด้านบน').waitFor()
      await page.getByText('ประวัติปัญหา Portal DNS').click()
      await page.getByText('Office: กู้กฎ DNS ไม่ได้ เพราะยืนยันเจ้าของกฎไม่ได้').waitFor()
      assert.equal(await page.evaluate(() => window.portalFixture.recoveryCalls), 1)
      assert.deepEqual(errors, [])
      await context.close()
    }
    // 1. Normal flow: cancel the confirmation, then confirm, then restore.
    {
      const { page, errors, context } = await open(browser, {})
      const card = (name) => page.locator('.adapter-card', { hasText: name })
      await card('Wi-Fi').locator('.route-badge').waitFor()
      assert.equal(await card('Ethernet').locator('.route-badge').count(), 0)
      await page.getByRole('button', { name: 'ตั้ง Ethernet เป็นเส้นหลัก' }).click()
      const dialog = page.getByRole('alertdialog')
      await dialog.waitFor()
      const text = await dialog.innerText()
      assert.match(text, /เส้นหลักตอนนี้: Wi-Fi/)
      assert.match(text, /UAC/)
      assert.match(text, /Connection ที่เปิดอยู่แล้ว/)
      assert.match(text, /คืนค่าเดิมให้อัตโนมัติ/)
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        'route-confirm-title',
        'focus moves into the confirmation'
      )
      assert.equal(
        (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
          .violations.length,
        0
      )
      await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()))
      fs.mkdirSync(screenshots, { recursive: true })
      await page.screenshot({
        path: path.join(screenshots, 'm8-route-confirm.png'),
        fullPage: true
      })
      await dialog.getByRole('button', { name: 'ยกเลิก' }).click()
      assert.equal(await dialog.count(), 0)
      assert.equal(await page.evaluate(() => window.calls.set.length), 0, 'cancel changes nothing')

      await page.evaluate(() => {
        window.fixture.next = {
          ok: true,
          code: 'SWITCHED',
          status: window.makeStatus('lan', {
            present: true,
            valid: true,
            differsFromCurrent: true,
            target: 'lan'
          })
        }
      })
      await page.getByRole('button', { name: 'ตั้ง Ethernet เป็นเส้นหลัก' }).click()
      await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await card('Ethernet').locator('.route-badge').waitFor()
      assert.deepEqual(await page.evaluate(() => window.calls.set), ['lan'])
      assert.match(await page.locator('.info-banner').first().innerText(), /ตั้งเป็นเส้นหลักแล้ว/)
      assert.match(await page.getByRole('alert').first().innerText(), /ค้างอยู่/)
      assert.equal(await card('Wi-Fi').getByRole('button', { name: /ตั้ง/ }).count(), 0)
      assert.match(await card('Wi-Fi').innerText(), /คืนค่าเดิมก่อน/)
      await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()))
      await page.screenshot({
        path: path.join(screenshots, 'm8-route-switched.png'),
        fullPage: true
      })
      assert.equal(
        (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
          .violations.length,
        0
      )

      await page.evaluate(() => {
        window.fixture.next = { ok: true, code: 'RESTORED', status: window.makeStatus('wifi') }
      })
      await page.getByRole('button', { name: /คืนค่า Metric เดิม/ }).click()
      await card('Wi-Fi').locator('.route-badge').waitFor()
      assert.equal(await page.evaluate(() => window.calls.restore), 1)
      assert.equal(await page.locator('.route-pending').count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // 2. Declining UAC leaves everything as it was and says so.
    {
      const { page, errors, context } = await open(browser, {})
      await page.evaluate(() => {
        window.fixture.next = {
          ok: false,
          code: 'UAC_CANCELLED',
          status: window.makeStatus('wifi')
        }
      })
      await page.getByRole('button', { name: 'ตั้ง Ethernet เป็นเส้นหลัก' }).click()
      await page.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await page.getByText('ยกเลิกการขอสิทธิ์ Administrator').waitFor()
      assert.equal(
        await page.locator('.adapter-card', { hasText: 'Wi-Fi' }).locator('.route-badge').count(),
        1
      )
      assert.equal(await page.locator('.route-pending').count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // 3. A failed verification is shown as an error and the old primary stays.
    {
      const { page, errors, context } = await open(browser, {})
      await page.evaluate(() => {
        window.fixture.next = {
          ok: false,
          code: 'VERIFY_FAILED',
          status: window.makeStatus('wifi')
        }
      })
      await page.getByRole('button', { name: 'ตั้ง Ethernet เป็นเส้นหลัก' }).click()
      await page.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      assert.match(await page.getByRole('alert').first().innerText(), /คืนค่าเดิมให้แล้ว/)
      assert.equal(
        await page.locator('.adapter-card', { hasText: 'Wi-Fi' }).locator('.route-badge').count(),
        1
      )
      assert.deepEqual(errors, [])
      await context.close()
    }

    // 4. A pending state found at startup offers recovery; an unreadable one does not guess.
    for (const [pending, canRestore] of [
      [{ present: true, valid: true, differsFromCurrent: true, target: 'lan' }, true],
      [{ present: true, valid: true, differsFromCurrent: false, target: 'lan' }, true],
      [{ present: true, valid: false }, false]
    ]) {
      const { page, errors, context } = await open(browser, {
        status: {
          available: true,
          winnerId: 'lan',
          interfaces: [],
          pending,
          lastResult: null
        }
      })
      await page.locator('.route-pending').waitFor()
      assert.equal(
        await page.getByRole('button', { name: /คืนค่า Metric เดิม/ }).count(),
        canRestore ? 1 : 0
      )
      assert.equal(await page.getByRole('button', { name: /ตั้ง .* เป็นเส้นหลัก/ }).count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // 5. Helper missing/unverified: no switch buttons, a plain explanation.
    {
      const { page, errors, context } = await open(browser, {
        status: {
          available: false,
          reason: 'HELPER_UNVERIFIED',
          winnerId: null,
          interfaces: [],
          pending: { present: false },
          lastResult: null
        }
      })
      await page.getByText('ไม่ตรงกับตอน build').waitFor()
      assert.equal(await page.locator('.route-row').count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }
    console.log(JSON.stringify({ m8Ui: 'PASS' }))
  } finally {
    await browser.close()
    server.close()
  }
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
