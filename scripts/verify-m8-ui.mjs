import { chooseSelectOption } from './ui-select.mjs'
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
  const autoListeners = new Set()
  const backendListeners = new Set()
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
    autoPending: { present: false },
    lastResult: null
  })
  window.calls = { set: [], restore: 0 }
  window.fixture = {
    current: initial.status ?? status('wifi'),
    next: null,
    deferNextRouteRead: false,
    backendStatus: 'ready'
  }
  window.portalFixture = {
    ssid: 'Dorm',
    profiles: [],
    cancelled: false,
    phase: 'active',
    history: [],
    recoveryCalls: 0,
    hostsStartCalls: 0,
    hostsRollbackCalls: 0,
    hostsStartResult: 'OK',
    hostsRollbackResult: 'OK',
    failStatus: false,
    failStatusOnDisable: true,
    deferNextStatus: false,
    omitStatusTime: false,
    futureEvidence: false,
    failHostsStatus: false,
    deferNextObservation: false,
    configureCalls: 0,
    deferNextHostsStatus: false
  }
  window.makeStatus = status
  window.emitAgentStatus = (state) => {
    window.fixture.backendStatus = state
    for (const listener of backendListeners) listener(state)
  }
  window.triggerAutoRefresh = () => {
    for (const listener of autoListeners)
      listener({
        phase: 'off',
        reason: '',
        preferredId: null,
        backupId: null,
        targetId: null,
        winnerId: null,
        cooldownRemainingMs: 0,
        events: []
      })
  }
  window.backend = {
    getBackendStatus: async () => window.fixture.backendStatus,
    onBackendStatusChanged: (fn) => {
      backendListeners.add(fn)
      return () => backendListeners.delete(fn)
    },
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
    getRouteStatus: async () => {
      const snapshot = structuredClone(window.fixture.current)
      if (window.fixture.deferNextRouteRead) {
        window.fixture.deferNextRouteRead = false
        return new Promise((resolve) => {
          window.resolveOldRouteStatus = () => resolve(snapshot)
        })
      }
      return snapshot
    },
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
    onAutoFailoverChanged: (fn) => {
      autoListeners.add(fn)
      return () => autoListeners.delete(fn)
    },
    getPortalDnsStatus: async () => {
      if (window.portalFixture.failStatus) throw Error('status unavailable')
      const snapshot = {
        enabled: window.portalFixture.phase !== 'off',
        phase: window.portalFixture.phase,
        profiles: structuredClone(window.portalFixture.profiles),
        history: structuredClone(window.portalFixture.history),
        checkedAt: window.portalFixture.omitStatusTime ? undefined : Date.now()
      }
      if (window.portalFixture.deferNextStatus) {
        window.portalFixture.deferNextStatus = false
        return new Promise((resolve) => {
          window.resolveOldPortalStatus = () => resolve(snapshot)
        })
      }
      return snapshot
    },
    getPortalHostsStatus: async () => {
      if (window.portalFixture.failHostsStatus) throw Error('hosts status unavailable')
      const snapshot = structuredClone(window.portalFixture.hosts ?? { state: 'missing' })
      if (window.portalFixture.deferNextHostsStatus) {
        window.portalFixture.deferNextHostsStatus = false
        return new Promise((resolve) => {
          window.resolveOldHostsStatus = () => resolve(snapshot)
        })
      }
      return snapshot
    },
    startPortalHostsMigration: async (profile) => {
      if (profile.ssid !== 'Office') throw Error('Wrong profile for migration')
      window.portalFixture.hostsStartCalls++
      if (window.portalFixture.hostsStartResult === 'VERIFY_FAILURE') {
        window.portalFixture.hosts = { state: 'rolled-back', candidate: 'login.example' }
        return 'PORTAL_CHANGE_FAILED'
      }
      if (window.portalFixture.hostsStartResult !== 'OK')
        return window.portalFixture.hostsStartResult
      window.portalFixture.hosts = { state: 'awaiting-login' }
      return 'OK'
    },
    confirmPortalHostsMigration: async () => {
      window.portalFixture.hosts = { state: 'completed' }
      return 'OK'
    },
    rollbackPortalHostsMigration: async () => {
      window.portalFixture.hostsRollbackCalls++
      if (window.portalFixture.hostsRollbackResult !== 'OK')
        return window.portalFixture.hostsRollbackResult
      window.portalFixture.hosts = { state: 'rolled-back', candidate: 'login.example' }
      return 'OK'
    },
    observePortalDns: async () => {
      const snapshot = {
        ssid: window.portalFixture.ssid,
        accessPoint: '12:34:56:78:9a:bc',
        dhcpDnsServers: ['192.0.2.1']
      }
      if (window.portalFixture.deferNextObservation) {
        window.portalFixture.deferNextObservation = false
        return new Promise((resolve) => {
          window.resolveOldObservation = () => resolve(snapshot)
        })
      }
      return snapshot
    },
    inspectPortalDns: async () => ({
      ssid: window.portalFixture.ssid,
      accessPoint: '12:34:56:78:9a:bc',
      suggestedHostname: 'suggestion.example',
      portal: 'login_required',
      dns: 'unknown',
      checkedHostname: null,
      checkedAt: Date.now() + (window.portalFixture.futureEvidence ? 3600000 : 0)
    }),
    configurePortalDns: async (profile) => {
      window.portalFixture.configureCalls++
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
    disablePortalDns: async () => {
      window.portalFixture.phase = 'off'
      window.portalFixture.failStatus = window.portalFixture.failStatusOnDisable
      return 'OK'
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

async function open(browser, initial, section = 'เส้นทาง', clock = false) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce'
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(installBackend, initial)
  await page.addInitScript(() =>
    localStorage.setItem(
      'twinether.ui-preferences.v1',
      JSON.stringify({ completed: true, detail: 'detailed', wifiId: 'wifi', ethernetId: 'lan' })
    )
  )
  if (clock) await page.clock.install()
  await page.goto(`http://127.0.0.1:${server.address().port}`)
  await page.getByRole('button', { name: section, exact: true }).click()
  if (section === 'วินิจฉัย') {
    await page.getByRole('tabpanel').waitFor()
    await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
  } else {
    await page.locator('[data-route-choice]').first().waitFor()
  }
  return { page, errors, context }
}

async function expandPortalSection(page, name) {
  const button = page.getByRole('button', { name, exact: true })
  await button.waitFor()
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
}

;(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      assert.equal(await page.getByRole('dialog', { name: 'Portal DNS' }).isVisible(), true)
      await page.keyboard.press('Escape')
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'portal-preview')
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      assert.equal(await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).count(), 0)
      assert.equal(await page.getByLabel('ผลตรวจ Portal DNS').locator('dl').count(), 0)
      for (const [ssid, hostname] of [
        ['Dorm', 'portal.example'],
        ['Office', 'login.example']
      ]) {
        await page.evaluate((name) => {
          window.portalFixture.ssid = name
        }, ssid)
        await chooseSelectOption(page.getByRole('combobox', { name: /^Wi-Fi/ }), 'wifi')
        await page.getByText(`เครือข่าย: ${ssid}`, { exact: false }).waitFor()
        if (ssid === 'Dorm') {
          const check = page.getByRole('button', { name: 'ตรวจการเชื่อมต่อ' })
          await check.click()
          await page.getByRole('button', { name: 'ไม่ใช้ชื่อที่เสนอ' }).click()
          await expandPortalSection(page, 'ตั้งค่า Wi-Fi นี้')
          await expandPortalSection(page, 'ดูผลตรวจแบบละเอียด')
          assert.equal(await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).inputValue(), '')
          await page.getByText('Wi-Fi นี้ต้องล็อกอิน', { exact: true }).waitFor()
      await expandPortalSection(page, 'ดูผลตรวจแบบละเอียด')
          await page.getByText('บันทึกชื่อเว็บล็อกอินก่อนตรวจ', { exact: true }).waitFor()
          await check.click()
          await page.getByRole('button', { name: 'ใช้ชื่อที่เสนอ', exact: true }).click()
          assert.equal(
            await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).inputValue(),
            'suggestion.example'
          )
          assert.equal(await page.evaluate(() => window.portalFixture.profiles.length), 0)
        }
        await expandPortalSection(page, 'ตั้งค่า Wi-Fi นี้')
        await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).fill(hostname)
        assert.equal(
          await page.getByLabel(/^DNS ที่ Wi-Fi ให้มา/).getAttribute('data-value'),
          '192.0.2.1'
        )
        await page.getByRole('button', { name: 'เพิ่มเครือข่าย (UAC)' }).click()
        await page.getByRole('button', { name: `แก้ไข ${ssid}`, exact: true }).waitFor()
      }
      await page.evaluate(() => {
        window.portalFixture.ssid = 'Dorm'
      })
      await page.getByRole('button', { name: 'แก้ไข Office', exact: true }).click()
      await page
        .getByText('Wi-Fi ปัจจุบันไม่ตรงกับเครือข่ายที่กำลังแก้ไข', { exact: true })
        .waitFor({ timeout: 2000 })
      assert.equal(
        await page.getByRole('button', { name: 'บันทึกเครือข่าย (UAC)' }).isDisabled(),
        true
      )
      await page.getByRole('button', { name: 'ยกเลิกแก้ไข' }).click()
      await page.evaluate(() => {
        window.portalFixture.ssid = 'Office'
      })
      await page.getByRole('button', { name: 'แก้ไข Office', exact: true }).click()
      const allowlist = page.getByLabel('AP ที่อนุญาต', { exact: false })
      await expandPortalSection(page, 'จุดเชื่อมต่อที่อนุญาต')
      await allowlist.fill('12:34:56:78:9a:bc\n12:34:56:78:9a:bc')
      await page
        .getByText('AP ต้องเป็น MAC address ที่ถูกต้อง ไม่ซ้ำ และมีไม่เกิน 16 รายการ', {
          exact: true
        })
        .waitFor({ timeout: 2000 })
      assert.equal(
        await page.getByRole('button', { name: 'บันทึกเครือข่าย (UAC)' }).isDisabled(),
        true
      )
      await expandPortalSection(page, 'จุดเชื่อมต่อที่อนุญาต')
      await allowlist.fill('12:34:56:78:9a:bc\n12:34:56:78:9a:bd')
      await page.evaluate(() => {
        window.portalFixture.ssid = 'Dorm'
      })
      await page.getByRole('button', { name: 'บันทึกเครือข่าย (UAC)' }).click()
      await page
        .getByText('Wi-Fi หรือ DNS จาก DHCP เปลี่ยนก่อนบันทึก กรุณาเลือกเครือข่ายอีกครั้ง', {
          exact: true
        })
        .waitFor({ timeout: 2000 })
      assert.equal(
        await page.evaluate(
          () => window.portalFixture.profiles.find((p) => p.ssid === 'Office').accessPoints.length
        ),
        1
      )
      await page.getByRole('button', { name: 'ยกเลิกแก้ไข' }).click()
      await page.evaluate(() => {
        window.portalFixture.ssid = 'Office'
      })
      await page.getByRole('button', { name: 'แก้ไข Office', exact: true }).click()
      await expandPortalSection(page, 'จุดเชื่อมต่อที่อนุญาต')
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
          `Portal ${theme}`
        )
      }
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'candidate', candidate: 'login.example' }
      })
      await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
      assert.equal(await page.evaluate(() => window.portalFixture.hosts.state), 'candidate')
      await page.evaluate(() => {
        window.originalHostsStart = window.backend.startPortalHostsMigration
        window.backend.startPortalHostsMigration = () => {
          window.portalFixture.hostsStartCalls++
          return new Promise((resolve) => {
            window.resolveHostsStart = resolve
          })
        }
      })
      await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
      await page.waitForFunction(() => typeof window.resolveHostsStart === 'function')
      await page.keyboard.press('Escape')
      assert.equal(await page.getByRole('dialog', { name: 'Portal DNS' }).isVisible(), true)
      assert.equal(await page.getByRole('button', { name: 'ปิด', exact: true }).count(), 0)
      await page.evaluate(() => {
        window.backend.startPortalHostsMigration = window.originalHostsStart
        window.resolveHostsStart('UAC_TIMEOUT')
      })
      await page.getByText('หมดเวลารอ UAC ตรวจสถานะล่าสุดก่อนทำต่อ', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => window.portalFixture.hosts.state), 'candidate')
      await page.evaluate(() => {
        window.portalFixture.hostsStartResult = 'PROTECTED_INSTALL_REQUIRED'
      })
      await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
      await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
      await page
        .getByText('ต้องเปิด TwinEther จากตัวติดตั้งใน Program Files', { exact: true })
        .waitFor({ timeout: 2000 })
      await page.evaluate(() => {
        window.portalFixture.hostsStartResult = 'UAC_CANCELLED'
      })
      await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
      await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
      await page.getByText('ยกเลิกการขอสิทธิ์แล้ว', { exact: true }).waitFor()
      await page.evaluate(() => {
        window.portalFixture.hostsStartResult = 'VERIFY_FAILURE'
      })
      await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
      await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
      await page.getByText('ย้ายรายการไม่สำเร็จ ตรวจสถานะก่อนลองใหม่').waitFor()
      await page.getByText('คืนรายการ hosts ทดลองแล้ว', { exact: true }).waitFor()
      await page.evaluate(() => {
        window.portalFixture.hostsStartResult = 'OK'
      })
      await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
      await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
      await page.getByRole('button', { name: 'ล็อกอินผ่านและยืนยัน (UAC)' }).waitFor()
      await page.getByText(/เมื่อ Helper ทำงานครั้งถัดไป/).waitFor({ timeout: 2000 })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByRole('button', { name: 'ล็อกอินผ่านและยืนยัน (UAC)' }).waitFor()
      assert.equal(await page.evaluate(() => window.portalFixture.hostsStartCalls), 5)
      assert.equal(await page.evaluate(() => window.portalFixture.hostsRollbackCalls), 0)
      await page.getByRole('button', { name: 'ล็อกอินผ่านและยืนยัน (UAC)' }).click()
      await page.getByText('ย้ายรายการ hosts และยืนยันการล็อกอินแล้ว', { exact: true }).waitFor()
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'awaiting-login' }
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByRole('button', { name: 'คืนรายการ hosts (UAC)' }).click()
      await page.getByText('คืนรายการ hosts ทดลองแล้ว', { exact: true }).waitFor()
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'conflict' }
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByText(/รายการทดลองซ้ำหรือรูปแบบเปลี่ยน/).waitFor()
      assert.equal(await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).count(), 0)
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'rollback-failed' }
        window.portalFixture.hostsRollbackResult = 'PORTAL_CHANGE_FAILED'
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByText('คืนรายการไม่ได้ ตรวจไฟล์ hosts ก่อนใช้ Portal ต่อ').waitFor()
      await page.getByRole('button', { name: 'คืนรายการ hosts (UAC)' }).click()
      await page.getByText('ย้ายรายการไม่สำเร็จ ตรวจสถานะก่อนลองใหม่').waitFor()
      await page.getByText('คืนรายการไม่ได้ ตรวจไฟล์ hosts ก่อนใช้ Portal ต่อ').waitFor()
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
    // A status with no trustworthy timestamp cannot establish an active DNS rule.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await page.evaluate(() => {
        window.portalFixture.omitStatusTime = true
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByText(/ตัวจัดการยังไม่ส่งสถานะล่าสุด อาจมีกฎค้าง/).waitFor({ timeout: 2000 })
      assert.deepEqual(errors, [])
      await context.close()
    }

    // An untrusted timestamp cannot authorize a new hosts migration.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await page.evaluate(() => {
        window.portalFixture.omitStatusTime = true
        window.portalFixture.hosts = { state: 'candidate', candidate: 'login.example' }
        window.portalFixture.profiles = [
          {
            interfaceId: 'wifi',
            ssid: 'Office',
            hostname: 'login.example',
            dnsServer: '192.0.2.1',
            accessPoints: ['12:34:56:78:9a:bc'],
            phase: 'active'
          }
        ]
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page
        .getByText('ยังยืนยันสถานะเครือข่ายหรือกฎ Portal DNS ไม่ได้', { exact: true })
        .waitFor({ timeout: 2000 })
      assert.equal(await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // A route poll started before a command cannot replace its authoritative readback.
    {
      const { page, errors, context } = await open(browser, {}, 'เส้นทาง', true)
      await page
        .locator('[data-route-choice]', { hasText: 'Wi-Fi' })
        .locator('[data-route-current]')
        .waitFor()
      await page.evaluate(() => {
        window.fixture.deferNextRouteRead = true
      })
      await page.clock.runFor(15000)
      await page.waitForFunction(() => typeof window.resolveOldRouteStatus === 'function')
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
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      await page.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await page
        .locator('[data-route-choice]', { hasText: 'Ethernet' })
        .locator('[data-route-current]')
        .waitFor()
      await page.evaluate(() => window.resolveOldRouteStatus())
      await page.clock.runFor(100)
      assert.equal(
        await page
          .locator('[data-route-choice]', { hasText: 'Ethernet' })
          .locator('[data-route-current]')
          .count(),
        1
      )
      assert.equal(
        await page
          .locator('[data-route-choice]', { hasText: 'Wi-Fi' })
          .locator('[data-route-current]')
          .count(),
        0
      )
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Overlapping background reads cannot replace a newer route snapshot.
    {
      const { page, errors, context } = await open(browser, {}, 'เส้นทาง', true)
      await page
        .locator('[data-route-choice]', { hasText: 'Wi-Fi' })
        .locator('[data-route-current]')
        .waitFor()
      await page.evaluate(() => {
        window.fixture.deferNextRouteRead = true
      })
      await page.clock.runFor(15000)
      await page.waitForFunction(() => typeof window.resolveOldRouteStatus === 'function')
      await page.evaluate(() => {
        window.fixture.current = window.makeStatus('lan')
        window.triggerAutoRefresh()
      })
      await page
        .locator('[data-route-choice]', { hasText: 'Ethernet' })
        .locator('[data-route-current]')
        .waitFor()
      await page.evaluate(() => window.resolveOldRouteStatus())
      await page.clock.runFor(100)
      assert.equal(
        await page
          .locator('[data-route-choice]', { hasText: 'Ethernet' })
          .locator('[data-route-current]')
          .count(),
        1
      )
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Overlapping Portal and hosts reads keep the most recently requested result.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย', true)
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'candidate', candidate: 'login.example' }
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByText(/พบรายการทดลองสำหรับ login.example/).waitFor()
      await page.evaluate(() => {
        window.portalFixture.deferNextStatus = true
        window.portalFixture.deferNextHostsStatus = true
      })
      await page.clock.runFor(15000)
      await page.waitForFunction(
        () =>
          typeof window.resolveOldPortalStatus === 'function' &&
          typeof window.resolveOldHostsStatus === 'function'
      )
      await page.evaluate(() => {
        window.portalFixture.phase = 'off'
        window.portalFixture.hosts = { state: 'conflict' }
      })
      await page.clock.runFor(15000)
      await page.getByText('กฎ DNS: ปิด', { exact: true }).waitFor()
      await page.getByText(/รายการทดลองซ้ำหรือรูปแบบเปลี่ยน/).waitFor()
      await page.evaluate(() => {
        window.resolveOldPortalStatus()
        window.resolveOldHostsStatus()
      })
      await page.clock.runFor(100)
      await page.getByText('กฎ DNS: ปิด', { exact: true }).waitFor()
      await page.getByText(/รายการทดลองซ้ำหรือรูปแบบเปลี่ยน/).waitFor()
      assert.equal(await page.getByText(/พบรายการทดลองสำหรับ login.example/).count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Do not keep claiming the old Portal rule state when the command readback fails.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await page.getByText('กฎ DNS: พบกฎ DNS ของ TwinEther', { exact: true }).waitFor()
      await expandPortalSection(page, 'จัดการเครือข่ายที่บันทึกไว้')
      await page.getByRole('button', { name: 'ปิดและขอสิทธิ์คืนค่า' }).click()
      await page.getByText('กฎ DNS: อ่านสถานะไม่ได้', { exact: true }).waitFor({ timeout: 2000 })
      await page
        .getByText('ยังตรวจสถานะ Portal DNS หลังส่งคำสั่งไม่ได้ กรุณาตรวจอีกครั้ง', { exact: true })
        .waitFor()
      assert.deepEqual(errors, [])
      await context.close()
    }

    // A delayed pre-command poll cannot replace the fresh post-command result.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย', true)
      await page.getByText('กฎ DNS: พบกฎ DNS ของ TwinEther', { exact: true }).waitFor()
      await page.evaluate(() => {
        window.portalFixture.deferNextStatus = true
        window.portalFixture.failStatusOnDisable = false
      })
      await page.clock.runFor(10000)
      await page.waitForFunction(() => typeof window.resolveOldPortalStatus === 'function')
      await expandPortalSection(page, 'จัดการเครือข่ายที่บันทึกไว้')
      await page.getByRole('button', { name: 'ปิดและขอสิทธิ์คืนค่า' }).click()
      await page.getByText('กฎ DNS: ปิด', { exact: true }).waitFor()
      await page.evaluate(() => window.resolveOldPortalStatus())
      await page.clock.runFor(100)
      await page.getByText('กฎ DNS: ปิด', { exact: true }).waitFor()
      assert.equal(
        await page.getByText('กฎ DNS: พบกฎ DNS ของ TwinEther', { exact: true }).count(),
        0
      )
      assert.deepEqual(errors, [])
      await context.close()
    }

    // A command with unavailable readback must not retain an actionable old hosts state.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'candidate', candidate: 'login.example' }
        window.portalFixture.profiles = [
          {
            interfaceId: 'wifi',
            ssid: 'Office',
            hostname: 'login.example',
            dnsServer: '192.0.2.1',
            accessPoints: ['12:34:56:78:9a:bc'],
            phase: 'active'
          }
        ]
      })
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).click()
      await page.evaluate(() => {
        window.portalFixture.failHostsStatus = true
      })
      await page.getByRole('button', { name: 'ยืนยันย้ายรายการ (UAC)' }).click()
      await page
        .getByText('อ่านสถานะการย้ายไม่ได้ ตรวจสถานะอีกครั้งก่อนดำเนินการ', { exact: true })
        .waitFor({ timeout: 2000 })
      assert.equal(await page.getByRole('button', { name: 'เตรียมย้ายรายการ' }).count(), 0)
      assert.equal(
        await page.getByRole('button', { name: 'ล็อกอินผ่านและยืนยัน (UAC)' }).count(),
        0
      )
      assert.deepEqual(errors, [])
      await context.close()
    }

    // When the Agent disappears, old Wi-Fi observations are not current; hosts recovery remains available.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await chooseSelectOption(page.getByRole('combobox', { name: /^Wi-Fi/ }), 'wifi')
      await page.getByText('เครือข่าย: Dorm', { exact: false }).waitFor()
      await page.getByRole('button', { name: 'ตรวจการเชื่อมต่อ' }).click()
      await page.getByText('Wi-Fi นี้ต้องล็อกอิน', { exact: true }).waitFor()
      await expandPortalSection(page, 'ดูผลตรวจแบบละเอียด')
      await page.evaluate(() => {
        window.portalFixture.hosts = { state: 'awaiting-login' }
        window.emitAgentStatus('unavailable')
      })
      await page.getByText(/Agent ไม่พร้อม จึงยังตรวจการ์ดไม่ได้/).waitFor()
      assert.equal(await page.getByText('เครือข่าย: Dorm', { exact: false }).count(), 0)
      assert.match(
        await page.getByLabel('ผลตรวจ Portal DNS').locator('dd').nth(2).innerText(),
        /ยังยืนยันไม่ได้/
      )
      await page.evaluate(() => window.emitAgentStatus('ready'))
      await page.getByText(/Agent ไม่พร้อม จึงยังตรวจการ์ดไม่ได้/).waitFor({ state: 'detached' })
      assert.equal(await page.getByText('เครือข่าย: Dorm', { exact: false }).count(), 0)
      assert.match(
        await page.getByLabel('ผลตรวจ Portal DNS').locator('dd').nth(2).innerText(),
        /ยังยืนยันไม่ได้/
      )
      await page.evaluate(() => window.emitAgentStatus('unavailable'))
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'ภาพรวม', exact: true }).click()
      await page.getByRole('button', { name: 'วินิจฉัย', exact: true }).click()
      await page.getByRole('button', { name: 'ดูรายละเอียด →' }).click()
      await page.getByRole('button', { name: 'คืนรายการ hosts (UAC)' }).waitFor()
      assert.deepEqual(errors, [])
      await context.close()
    }

    // An observation resolving after Agent loss cannot trigger a configuration command.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await chooseSelectOption(page.getByRole('combobox', { name: /^Wi-Fi/ }), 'wifi')
      await page.getByText('เครือข่าย: Dorm', { exact: false }).waitFor()
      await expandPortalSection(page, 'ตั้งค่า Wi-Fi นี้')
      await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).fill('portal.example')
      await chooseSelectOption(page.getByLabel(/^DNS ที่ Wi-Fi ให้มา/), '192.0.2.1')
      await page.evaluate(() => {
        window.portalFixture.deferNextObservation = true
      })
      await page.getByRole('button', { name: 'เพิ่มเครือข่าย (UAC)' }).click()
      await page.waitForFunction(() => typeof window.resolveOldObservation === 'function')
      await page.evaluate(() => window.emitAgentStatus('unavailable'))
      await page.getByText(/Agent ไม่พร้อม จึงยังตรวจการ์ดไม่ได้/).waitFor()
      await page.evaluate(() => window.resolveOldObservation())
      await page
        .getByText('Agent ไม่พร้อม กรุณาตรวจ Wi-Fi อีกครั้งก่อนบันทึก', { exact: true })
        .waitFor({ timeout: 2000 })
      assert.equal(await page.evaluate(() => window.portalFixture.configureCalls), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Reconnecting the Agent does not validate an observation from its previous generation.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await chooseSelectOption(page.getByRole('combobox', { name: /^Wi-Fi/ }), 'wifi')
      await page.getByText('เครือข่าย: Dorm', { exact: false }).waitFor()
      await expandPortalSection(page, 'ตั้งค่า Wi-Fi นี้')
      await page.getByLabel('ชื่อเว็บล็อกอิน', { exact: true }).fill('portal.example')
      await chooseSelectOption(page.getByLabel(/^DNS ที่ Wi-Fi ให้มา/), '192.0.2.1')
      await page.evaluate(() => {
        window.portalFixture.deferNextObservation = true
      })
      await page.getByRole('button', { name: 'เพิ่มเครือข่าย (UAC)' }).click()
      await page.waitForFunction(() => typeof window.resolveOldObservation === 'function')
      await page.evaluate(() => window.emitAgentStatus('unavailable'))
      await page.getByText(/Agent ไม่พร้อม จึงยังตรวจการ์ดไม่ได้/).waitFor()
      await page.evaluate(() => window.emitAgentStatus('ready'))
      await page.getByText(/Agent ไม่พร้อม จึงยังตรวจการ์ดไม่ได้/).waitFor({ state: 'detached' })
      await page.evaluate(() => window.resolveOldObservation())
      await page
        .getByText('Agent เปลี่ยนสถานะ กรุณาตรวจ Wi-Fi อีกครั้งก่อนบันทึก', { exact: true })
        .waitFor({ timeout: 2000 })
      assert.equal(await page.evaluate(() => window.portalFixture.configureCalls), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Future-dated Portal evidence cannot be presented as a current observation.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย')
      await page.evaluate(() => {
        window.portalFixture.futureEvidence = true
      })
      await chooseSelectOption(page.getByRole('combobox', { name: /^Wi-Fi/ }), 'wifi')
      await page.getByText('เครือข่าย: Dorm', { exact: false }).waitFor()
      await page.getByRole('button', { name: 'ตรวจการเชื่อมต่อ' }).click()
      await page.getByRole('button', { name: 'ตรวจการเชื่อมต่อ' }).waitFor()
      await expandPortalSection(page, 'ดูผลตรวจแบบละเอียด')
      const result = page.getByLabel('ผลตรวจ Portal DNS').locator('dd').nth(2)
      assert.match(await result.innerText(), /ยังยืนยันไม่ได้/)
      assert.equal(await page.getByRole('button', { name: 'ใช้ชื่อที่เสนอ' }).count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Old Portal evidence expires even when subsequent status reads fail.
    {
      const { page, errors, context } = await open(browser, {}, 'วินิจฉัย', true)
      await chooseSelectOption(page.getByRole('combobox', { name: /^Wi-Fi/ }), 'wifi')
      await page.getByText('เครือข่าย: Dorm', { exact: false }).waitFor()
      await page.getByRole('button', { name: 'ตรวจการเชื่อมต่อ' }).click()
      await expandPortalSection(page, 'ดูผลตรวจแบบละเอียด')
      const portalResult = page.getByLabel('ผลตรวจ Portal DNS').locator('dd').nth(2)
      await portalResult.getByText('ตรวจพบสัญญาณว่าต้องล็อกอิน').waitFor()
      await page.evaluate(() => {
        window.portalFixture.failStatus = true
      })
      await page.clock.runFor(70000)
      assert.match(await portalResult.innerText(), /ยังยืนยันไม่ได้/)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // 1. Normal flow: cancel the confirmation, then confirm, then restore.
    {
      const { page, errors, context } = await open(browser, {})
      const card = (name) => page.locator('[data-route-choice]', { hasText: name })
      await card('Wi-Fi').locator('[data-route-current]').waitFor()
      assert.equal(await card('Ethernet').locator('[data-route-current]').count(), 0)
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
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
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'route-preview')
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
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await card('Ethernet').locator('[data-route-current]').waitFor()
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
      await card('Wi-Fi').locator('[data-route-current]').waitFor()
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
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      await page.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await page.getByText('ยกเลิกการขอสิทธิ์ Administrator').waitFor()
      assert.equal(
        await page
          .locator('[data-route-choice]', { hasText: 'Wi-Fi' })
          .locator('[data-route-current]')
          .count(),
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
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      await page.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      assert.match(await page.getByRole('alert').first().innerText(), /คืนค่าเดิมให้แล้ว/)
      assert.equal(
        await page
          .locator('[data-route-choice]', { hasText: 'Wi-Fi' })
          .locator('[data-route-current]')
          .count(),
        1
      )
      assert.deepEqual(errors, [])
      await context.close()
    }

    // A command can finish while authoritative status readback is unavailable.
    {
      const { page, errors, context } = await open(browser, {})
      await page.evaluate(() => {
        window.fixture.next = {
          ok: false,
          code: 'READBACK_FAILED',
          status: {
            available: false,
            reason: 'STATUS_FAILED',
            winnerId: null,
            interfaces: [],
            pending: { present: false },
            lastResult: null
          }
        }
      })
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      await page.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await page.getByText(/ยังตรวจยืนยันสถานะจาก Windows ไม่ได้/).waitFor()
      assert.equal(await page.getByText(/ตั้งเป็นเส้นหลักแล้ว/).count(), 0)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // A newly observed pending route invalidates an already open confirmation.
    {
      const { page, errors, context } = await open(browser, {})
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      const dialog = page.getByRole('alertdialog')
      await dialog.waitFor()
      await page.evaluate(() => {
        window.fixture.current = window.makeStatus('wifi', {
          present: true,
          valid: true,
          differsFromCurrent: true,
          target: 'lan'
        })
        window.triggerAutoRefresh()
      })
      await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).waitFor()
      await page.waitForFunction(
        () => document.querySelector('[role=alertdialog] button:last-child')?.disabled === true
      )
      assert.equal(
        await dialog.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).isDisabled(),
        true
      )
      assert.deepEqual(await page.evaluate(() => window.calls.set), [])
      await dialog.getByRole('button', { name: 'ยกเลิก' }).click()
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Agent loss while confirming must close the dialog without sending a route command.
    {
      const { page, errors, context } = await open(browser, {})
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      await page.getByRole('alertdialog').waitFor()
      await page.evaluate(() => window.emitAgentStatus('unavailable'))
      await page.getByRole('alertdialog').waitFor({ state: 'detached' })
      assert.deepEqual(await page.evaluate(() => window.calls.set), [])
      assert.equal(await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).isDisabled(), true)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // No readback must invalidate the previous winner instead of preserving it as current.
    {
      const { page, errors, context } = await open(browser, {})
      await page.evaluate(() => {
        window.fixture.next = { ok: false, code: 'READBACK_FAILED', status: null }
      })
      await page.getByRole('radio', { name: 'เลือก Ethernet เป็นเส้นหลัก' }).check()
      await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).click()
      await page.getByRole('button', { name: 'ยืนยันและขอสิทธิ์' }).click()
      await page.getByText(/ยังตรวจยืนยันสถานะจาก Windows ไม่ได้/).waitFor()
      assert.equal(await page.locator('[data-route-current]').count(), 0)
      assert.match(
        await page.getByRole('region', { name: 'สถานะเส้นทาง' }).innerText(),
        /Default route ของ Windows[\s\S]*ยังไม่ทราบ/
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
      assert.equal(await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).isDisabled(), true)
      assert.deepEqual(errors, [])
      await context.close()
    }

    // Missing Auto recovery data must never be interpreted as a clear journal.
    {
      const { page, errors, context } = await open(browser, {
        status: {
          available: true,
          winnerId: 'wifi',
          interfaces: [
            { id: 'wifi', index: 1, metric: 10, automatic: false, routeMetric: 10, effective: 20 },
            { id: 'lan', index: 2, metric: 20, automatic: false, routeMetric: 10, effective: 30 }
          ],
          pending: { present: false },
          lastResult: null
        }
      })
      await page
        .getByText('ยังตรวจสถานะ Auto recovery ไม่ได้', { exact: true })
        .first()
        .waitFor({ timeout: 2000 })
      assert.equal(await page.getByRole('button', { name: 'ตรวจสอบก่อนสลับ →' }).isDisabled(), true)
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
