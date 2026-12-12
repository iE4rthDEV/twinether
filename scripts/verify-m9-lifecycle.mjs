// Installed-app negative/lifecycle acceptance. Each run needs the user's explicit Metric approval.
import { _electron } from 'playwright'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { RouteControl } from '../src/main/route-control.ts'

const mode = process.argv.find((a) => a.startsWith('--case='))?.slice(7)
assert(
  ['cancel', 'late', 'late-native', 'sleep'].includes(mode),
  'Use --case=cancel|late|late-native|sleep'
)
assert(process.argv.includes('--apply-approved-round'), 'Individual user approval required')
const installed = 'C:/Program Files/TwinEther'
const wifi = '0664f5de-4572-4b23-81fa-76ad68c37634'
const ethernet = 'ca2d5470-bdbc-49b9-87fa-4f678c0d7c3d'
const helperPath = path.join(installed, 'resources/metric-helper.exe')
const routes = new RouteControl({ helperPath, hashPath: helperPath + '.sha256', requireHash: true })
const runId = randomUUID(),
  runDirectory = path.join(os.tmpdir(), `twinether-m9-lifecycle-${runId}`)
fs.mkdirSync(runDirectory)
const reportPath = fileURLToPath(
  new URL(`../docs/m9-lifecycle-${mode}.local.json`, import.meta.url)
)
const report = { mode, runDirectory, started: new Date().toISOString(), stages: [] }
function record(stage, data = {}) {
  const row = { stage, time: new Date().toISOString(), ...data }
  report.stages.push(row)
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(row))
}
async function waitFor(read, predicate, timeout, label) {
  const started = performance.now()
  while (performance.now() - started < timeout) {
    const value = await read()
    if (predicate(value)) return value
    await delay(500)
  }
  throw Error(`Timeout: ${label}`)
}
const before = await routes.status()
function baseline(status) {
  assert(status.available && !status.pending.present && !status.autoPending?.present)
  for (const original of before.interfaces) {
    const current = status.interfaces.find((i) => i.id === original.id)
    assert(current)
    assert.equal(current.metric, original.metric)
    assert.equal(current.automatic, original.automatic)
    assert.equal(current.routeMetric, original.routeMetric)
  }
  assert.equal(status.winnerId, before.winnerId)
}
baseline(before)
let app, api
try {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  app = await _electron.launch({
    executablePath: path.join(installed, 'TwinEther.exe'),
    args: [`--user-data-dir=${path.join(runDirectory, 'app-profile')}`],
    env
  })
  await app.firstWindow()
  app.on('close', () => record('installed-app-closed'))
  const windowId = await app.evaluate(
    ({ BrowserWindow, powerMonitor, app }, tracePath) => {
      for (const w of BrowserWindow.getAllWindows()) {
        w.webContents.setBackgroundThrottling(false)
        w.hide()
      }
      globalThis.__m9PowerEvents = []
      const fs = process.getBuiltinModule('fs')
      const trace = (name) => {
        const event = { name, time: Date.now() }
        globalThis.__m9PowerEvents.push(event)
        fs.appendFileSync(tracePath, JSON.stringify(event) + '\n')
      }
      for (const name of ['suspend', 'resume']) powerMonitor.on(name, () => trace(name))
      app.on('before-quit', () => trace('before-quit'))
      process.on('exit', () => trace('process-exit'))
      const window = BrowserWindow.getAllWindows()[0]
      window.on('closed', () => trace('window-closed'))
      window.webContents.on('destroyed', () => trace('webcontents-destroyed'))
      window.webContents.on('render-process-gone', (_event, details) =>
        trace(`renderer-gone:${details.reason}:${details.exitCode}`)
      )
      return window.id
    },
    path.join(runDirectory, 'power-events.jsonl')
  )
  api = (method, ...args) =>
    app.evaluate(
      async ({ BrowserWindow }, request) => {
        const window = BrowserWindow.fromId(request.windowId)
        if (!window || window.isDestroyed() || window.webContents.isDestroyed())
          throw new Error('Test window or webContents was destroyed')
        const expression = `window.backend[${JSON.stringify(request.method)}](...${JSON.stringify(request.args)})`
        return window.webContents.executeJavaScript(expression)
      },
      { windowId, method, args }
    )
  await waitFor(
    () => api('getBackendStatus'),
    (s) => s === 'ready',
    6000,
    'Agent readiness'
  )
  await api('startMonitoring', randomUUID(), [wifi, ethernet])
  if (mode === 'late-native') {
    record('native-bridge-leave-uac-open-135-seconds-then-press-yes')
    const started = performance.now()
    const bridge = spawn(helperPath, ['auto-bridge', randomUUID(), wifi, ethernet], {
      windowsHide: true
    })
    let stdout = ''
    let buffered = ''
    const responses = []
    bridge.stdout.on('data', (bytes) => {
      stdout += String(bytes)
      buffered += String(bytes)
      while (buffered.includes('\n')) {
        const end = buffered.indexOf('\n')
        const line = buffered.slice(0, end)
        buffered = buffered.slice(end + 1)
        const value = JSON.parse(line)
        const response = { elapsedMs: Math.round(performance.now() - started), value }
        responses.push(response)
        record('native-uac-response', response)
        // Early approval is not this test. Close immediately without ever sending commit;
        // do not add the server's 15s watchdog to the measured consent delay.
        if (value.event === 'connected') bridge.stdin.end()
      }
    })
    bridge.stderr.resume()
    const exited = new Promise((resolve, reject) => {
      bridge.once('error', reject)
      bridge.once('close', resolve)
    })
    const deadline = setTimeout(() => bridge.kill(), 180000)
    let code
    try {
      code = await exited
    } finally {
      clearTimeout(deadline)
    }
    const elapsedMs = Math.round(performance.now() - started)
    record('native-late-result', { code, elapsedMs, stdout })
    const timedOut = responses.find((r) => r.value.error === 'UAC_TIMEOUT')
    assert(
      timedOut && timedOut.elapsedMs > 120000 && timedOut.elapsedMs < 180000,
      'actual late approval response must arrive after the native deadline'
    )
    assert(stdout.includes('UAC_TIMEOUT'), 'native bridge rejects approval before handshake/commit')
    assert.notEqual(code, 0)
    // A late elevated server may briefly wait for its already-dead owner; it must never commit.
    for (let n = 0; n < 15; n++) {
      baseline(await routes.status())
      await delay(1000)
    }
    const status = await api('getAutoFailoverStatus')
    assert.equal(status.phase, 'off')
    record('native-late-grace-ended', { status, route: await routes.status() })
  } else if (mode === 'cancel' || mode === 'late') {
    record(mode === 'cancel' ? 'press-no-on-this-uac' : 'leave-uac-open-135-seconds-then-press-yes')
    const started = performance.now()
    let error = null
    try {
      await api('startAutoFailover', { preferredId: wifi, backupId: ethernet })
    } catch (e) {
      error = String(e)
    }
    const elapsedMs = Math.round(performance.now() - started)
    const status = await api('getAutoFailoverStatus')
    record('uac-result', { elapsedMs, error, status, route: await routes.status() })
    assert(
      error?.includes(mode === 'cancel' ? 'UAC_CANCELLED' : 'UAC_TIMEOUT'),
      'expected the requested UAC outcome'
    )
    assert.equal(status.phase, 'off', 'cancel/timeout must release Auto ownership')
    baseline(await routes.status())
    if (mode === 'late') {
      assert(elapsedMs >= 115000 && elapsedMs <= 130000, 'real production 120s timeout')
      while (performance.now() - started < 155000) {
        baseline(await routes.status())
        await delay(1000)
      }
      const final = await api('getAutoFailoverStatus')
      assert.equal(final.phase, 'off')
      record('late-approval-grace-ended', {
        elapsedMs: Math.round(performance.now() - started),
        status: final
      })
    }
  } else {
    // Start with a preferred interface different from the initial Windows winner, so Sleep
    // tests a genuinely modified configuration without adding any Firewall rule.
    record('sleep-session-requesting-uac')
    await api('startAutoFailover', { preferredId: ethernet, backupId: wifi })
    await waitFor(
      () => api('getAutoFailoverStatus'),
      (s) => s.phase === 'preferred',
      150000,
      'Ethernet Auto ready'
    )
    const active = await routes.status()
    assert.equal(active.winnerId, ethernet)
    assert.equal(active.autoPending?.present, true)
    const ownerAppPid = await app.evaluate(() => process.pid)
    record('sleep-ready', { ownerAppPid, route: active })
    // A separate narrow native fixture performs real S3 + wake timer. The file is an explicit
    // rendezvous so an operator can inspect the active configuration before triggering sleep.
    fs.writeFileSync(
      path.join(runDirectory, 'sleep-ready.json'),
      JSON.stringify({ ownerAppPid, runId, runDirectory })
    )
    await waitFor(
      () =>
        fs.existsSync(path.join(runDirectory, 'resumed.json')) ||
        fs.existsSync(path.join(runDirectory, 'cancel')),
      Boolean,
      600000,
      'native Sleep/Resume fixture'
    )
    assert(
      !fs.existsSync(path.join(runDirectory, 'cancel')),
      'Sleep case cancelled before suspension'
    )
    const resumed = JSON.parse(fs.readFileSync(path.join(runDirectory, 'resumed.json'), 'utf8'))
    assert.equal(resumed.ok, true, JSON.stringify(resumed))
    record('native-resume-observed', {
      fixture: resumed,
      events: await app.evaluate(() => globalThis.__m9PowerEvents)
    })
    const events = await waitFor(
      () => app.evaluate(() => globalThis.__m9PowerEvents),
      (events) =>
        events.some((e) => e.name === 'suspend') && events.some((e) => e.name === 'resume'),
      20000,
      'powerMonitor suspend/resume delivery'
    )
    record('power-events-delivered', { events })
    assert(
      events.some((e) => e.name === 'suspend') && events.some((e) => e.name === 'resume'),
      'real powerMonitor suspend/resume events'
    )
    const state = await api('getAutoFailoverStatus')
    assert.equal(state.phase, 'paused', 'resuming must not silently restart Auto')
    const switchingEvents = state.events.filter((e) => e.message.startsWith('กำลังสลับ')).length
    await delay(10000)
    const held = await api('getAutoFailoverStatus')
    assert.equal(held.phase, 'paused')
    assert.equal(
      held.events.filter((e) => e.message.startsWith('กำลังสลับ')).length,
      switchingEvents
    )
    record('sleep-resume-paused', { events, state, held, fixture: resumed })
    const stopped = await api('stopAutoFailover')
    assert.equal(stopped.phase, 'off')
    await waitFor(
      () => routes.status(),
      (s) => {
        try {
          baseline(s)
          return true
        } catch {
          return false
        }
      },
      30000,
      'network interfaces and baseline after resume'
    )
    fs.writeFileSync(path.join(runDirectory, 'finish'), 'done')
  }
  await api('stopMonitoring')
  report.ok = true
} catch (e) {
  report.ok = false
  report.error = String(e)
  console.error(e)
} finally {
  if (api) {
    try {
      await api('stopAutoFailover')
    } catch (e) {
      record('stop-error', { error: String(e) })
    }
  }
  if (app) {
    try {
      // The Playwright window connection can be lost across S3 while Electron's main
      // process remains responsive. Ask that exact process to quit and bound its grace
      // period; its helper still has owner-loss recovery if graceful shutdown stalls.
      await app.evaluate(({ app }) => {
        setTimeout(() => app.exit(0), 5000).unref()
        setImmediate(() => app.quit())
      })
      await Promise.race([
        app.close(),
        delay(10000, undefined, { ref: false }).then(() => {
          throw new Error('Electron cleanup timed out')
        })
      ])
      record('installed-app-cleanup-complete')
    } catch (e) {
      report.ok = false
      report.error = `${report.error ? report.error + '; ' : ''}cleanup: ${String(e)}`
      record('installed-app-cleanup-error', { error: String(e) })
    }
  }
  await waitFor(
    () => routes.status(),
    (s) => s.available && !s.autoPending?.present,
    25000,
    'cleanup'
  )
  const final = await waitFor(
    () => routes.status(),
    (s) => {
      try {
        baseline(s)
        return true
      } catch {
        return false
      }
    },
    30000,
    'final baseline after network warmup'
  )
  record('final-baseline-restored', { route: final })
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  if (!report.ok) process.exitCode = 1
}
