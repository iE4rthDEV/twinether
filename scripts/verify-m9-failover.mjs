// REAL FIREWALL + METRIC CHANGES. Requires explicit approval for this acceptance round.
// Installed production main/controller/Agent/Helper; no fake clocks or Health responses.
import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { Agent } from '../src/main/agent.ts'
import { AutoHelper } from '../src/main/auto-helper.ts'
import { RouteControl } from '../src/main/route-control.ts'

assert(
  process.argv.includes('--apply-approved-round'),
  'This test requires individual user approval'
)
const calibrationOnly = process.argv.includes('--calibrate-only')
const installed = 'C:/Program Files/TwinEther'
const preferred = '0664f5de-4572-4b23-81fa-76ad68c37634'
const backup = 'ca2d5470-bdbc-49b9-87fa-4f678c0d7c3d'
const runId = randomUUID(),
  runDirectory = path.join(os.tmpdir(), `twinether-m9-${runId}`)
fs.mkdirSync(runDirectory)
const reportPath = fileURLToPath(new URL('../docs/m9-failover-result.local.json', import.meta.url))
const report = { started: new Date().toISOString(), runDirectory, stages: [] }
const record = (stage, data = {}) => {
  const entry = { stage, time: new Date().toISOString(), ...data }
  report.stages.push(entry)
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(entry))
}
const helperPath = path.join(installed, 'resources/metric-helper.exe')
const routes = new RouteControl({ helperPath, hashPath: helperPath + '.sha256', requireHash: true })
const agent = new Agent(path.join(installed, 'resources/network-agent.exe'))
const monitoringSession = randomUUID()
let heartbeat,
  app,
  autoHelper,
  broker,
  brokerExit,
  brokerReady = false,
  requestId = 0,
  before
function quotePS(text) {
  return "'" + text.replaceAll("'", "''") + "'"
}
function readJson(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(runDirectory, name), 'utf8'))
  } catch {
    return null
  }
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
async function firewall(command) {
  const id = ++requestId
  const temp = path.join(runDirectory, 'request.tmp')
  fs.writeFileSync(temp, JSON.stringify({ id, command }))
  fs.renameSync(temp, path.join(runDirectory, 'request.json'))
  const result = await waitFor(
    () => readJson('response.json'),
    (r) => r?.id === id,
    15000,
    `Firewall ${command}`
  )
  assert.equal(result.ok, true)
  record(`firewall-${command}`, { blocked: result.blocked ?? false })
}
async function freshHealth(id) {
  for (let n = 0; n < 3; n++) {
    const update = await agent.request('get_internet_health', 24000, {
      sessionId: monitoringSession,
      interfaceIds: [id]
    })
    const sample = update.samples.find((s) => s.interfaceId === id)
    if (sample?.reason !== 'route_changed' && sample?.reason !== 'session_changed') return sample
    await delay(300)
  }
  throw Error('Network topology never stabilized')
}
function baseline(status) {
  assert(
    status.available && !status.pending.present && !status.autoPending?.present,
    'no pending state'
  )
  for (const original of before.interfaces) {
    const current = status.interfaces.find((i) => i.id === original.id)
    assert(current)
    assert.equal(current.metric, original.metric)
    assert.equal(current.automatic, original.automatic)
    assert.equal(current.routeMetric, original.routeMetric)
  }
  assert.equal(status.winnerId, before.winnerId)
}
async function watchdog(kind) {
  baseline(await routes.status())
  autoHelper = new AutoHelper(helperPath)
  autoHelper.onLost = (reason) => record(`watchdog-${kind}-transport-ended`, { reason })
  record(`watchdog-${kind}-requesting-uac`)
  await autoHelper.start(preferred, backup)
  await autoHelper.request('activate', 'backup')
  assert.equal((await routes.status()).winnerId, backup)
  assert.equal((await freshHealth(backup)).classification, 'success')
  await autoHelper.request('confirm')
  const started = performance.now()
  if (kind === 'heartbeat') {
    // Test instrumentation touches only the Node caller's timer, never Helper production code.
    clearInterval(autoHelper.heartbeat)
    record('watchdog-heartbeat-stopped', {
      ownerStillAlive: !!autoHelper.child && !autoHelper.child.killed
    })
  } else {
    const ownerPid = autoHelper.child?.pid
    assert(ownerPid)
    autoHelper.child.kill()
    record('watchdog-owner-killed', { ownerPid })
  }
  const restored = await waitFor(
    () => routes.status(),
    (s) => s.available && !s.autoPending?.present,
    25000,
    `${kind} watchdog cleanup`
  )
  const elapsedMs = Math.round(performance.now() - started)
  baseline(restored)
  if (kind === 'heartbeat')
    assert(elapsedMs >= 11000 && elapsedMs <= 22000, '15s heartbeat watchdog must actually expire')
  else assert(elapsedMs <= 5000, 'dead owner must be detected promptly')
  record(`watchdog-${kind}-passed`, { elapsedMs, explicitRestoreSent: false })
  autoHelper.close()
  autoHelper = undefined
}
try {
  await routes.verifyHelper()
  before = await routes.status()
  baseline(before)
  assert.equal(before.winnerId, preferred)
  fs.writeFileSync(path.join(runDirectory, 'heartbeat'), 'alive')
  heartbeat = setInterval(
    () => fs.writeFileSync(path.join(runDirectory, 'heartbeat'), 'alive'),
    2000
  )
  const fixture = fileURLToPath(new URL('./verify-m9-firewall.ps1', import.meta.url))
  const argumentsText = `-NoProfile -ExecutionPolicy Bypass -File "${fixture}" -RunDirectory "${runDirectory}" -OwnerPid ${process.pid} -RunId ${runId}`
  const launch = `$ProgressPreference='SilentlyContinue'; $i=New-Object System.Diagnostics.ProcessStartInfo; $i.FileName='powershell.exe'; $i.Arguments=${quotePS(argumentsText)}; $i.UseShellExecute=$true; $i.Verb='runas'; $i.WindowStyle='Hidden'; try {$p=[System.Diagnostics.Process]::Start($i); $p.WaitForExit(); exit $p.ExitCode} catch {Write-Error $_; exit 1}`
  record('requesting-firewall-fixture-uac')
  broker = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(launch, 'utf16le').toString('base64')
    ],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  broker.stdout.resume()
  broker.stderr.on('data', (b) => process.stderr.write(b))
  brokerExit = new Promise((resolve) => broker.once('exit', (code) => resolve(code)))
  const ready = await waitFor(
    () => readJson('ready.json') ?? readJson('finished.json'),
    (r) => !!r,
    125000,
    'Firewall fixture UAC'
  )
  assert.equal(ready.ok, true, JSON.stringify(ready))
  brokerReady = true
  record('fixture-ready', {
    interfaceAlias: ready.interfaceAlias,
    ruleName: ready.ruleName,
    firewallRules: ready.firewall.count
  })
  agent.start()
  await waitFor(
    () => agent.status,
    (s) => s === 'ready',
    6000,
    'Agent ready'
  )
  await agent.request('start_monitoring', undefined, {
    sessionId: monitoringSession,
    interfaceIds: [preferred, backup]
  })
  assert.equal((await freshHealth(preferred)).classification, 'success')
  assert.equal((await freshHealth(backup)).classification, 'success')
  await firewall('block')
  const failed = await freshHealth(preferred),
    healthy = await freshHealth(backup)
  record('real-firewall-calibration', { preferred: failed, backup: healthy })
  await firewall('unblock')
  assert.equal(
    failed.classification,
    'network_failure',
    'blocked preferred must provide actionable real network evidence'
  )
  assert.equal(healthy.classification, 'success', 'backup remains isolated and healthy')
  assert.equal((await freshHealth(preferred)).classification, 'success')
  if (!calibrationOnly) {
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    app = await _electron.launch({
      executablePath: path.join(installed, 'TwinEther.exe'),
      args: [`--user-data-dir=${path.join(runDirectory, 'app-profile')}`],
      env
    })
    const page = await app.firstWindow()
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        w.webContents.setBackgroundThrottling(false)
        w.hide()
      }
    })
    const api = (method, ...args) =>
      page.evaluate(async ({ method, args }) => window.backend[method](...args), { method, args })
    await waitFor(
      () => api('getBackendStatus'),
      (s) => s === 'ready',
      6000,
      'installed app Agent'
    )
    const session = randomUUID()
    await api('startMonitoring', session, [preferred, backup])
    record('automatic-session-requesting-uac')
    await api('startAutoFailover', { preferredId: preferred, backupId: backup })
    let lastPhase = ''
    const state = async () => {
      const s = await api('getAutoFailoverStatus')
      if (`${s.phase}:${s.reason}` !== lastPhase) {
        lastPhase = `${s.phase}:${s.reason}`
        record('automatic-state', s)
      }
      if (['paused', 'recovery'].includes(s.phase)) throw Error(`Auto paused: ${s.reason}`)
      return s
    }
    await waitFor(state, (s) => s.phase === 'preferred', 150000, 'Auto ready on preferred')
    await firewall('block')
    const failedAt = performance.now()
    await waitFor(state, (s) => s.phase === 'backup', 150000, 'automatic failover')
    const backupStatus = await api('getRouteStatus')
    assert.equal(backupStatus.winnerId, backup)
    record('automatic-failover-passed', {
      elapsedMs: Math.round(performance.now() - failedAt),
      route: backupStatus
    })
    await firewall('unblock')
    const recoveredAt = performance.now()
    await waitFor(
      state,
      (s) => s.phase === 'preferred',
      210000,
      'automatic failback after sustained recovery'
    )
    const preferredStatus = await api('getRouteStatus')
    assert.equal(preferredStatus.winnerId, preferred)
    record('automatic-failback-passed', {
      elapsedMs: Math.round(performance.now() - recoveredAt),
      route: preferredStatus
    })
    const stopped = await api('stopAutoFailover')
    assert.equal(stopped.phase, 'off')
    await api('stopMonitoring')
    baseline(await routes.status())
    await app.close()
    app = undefined
    await watchdog('heartbeat')
    await watchdog('owner')
  }
  report.ok = true
} catch (e) {
  report.ok = false
  report.error = String(e)
  console.error(e)
} finally {
  autoHelper?.close()
  if (app) {
    try {
      await app.close()
    } catch {
      /* broker finally also verifies/recovers */
    }
  }
  await agent.stop()
  if (brokerReady) {
    try {
      await firewall('finish')
    } catch (e) {
      record('fixture-finish-error', { error: String(e) })
    }
  }
  if (broker) {
    const final = await waitFor(
      () => readJson('finished.json'),
      (r) => !!r,
      50000,
      'final Firewall and Metric cleanup'
    )
    record('final-safety-verification', final)
    assert.equal(final.metricsRestored, true, 'all Metric values restored')
    assert.equal(final.firewallRestored, true, 'Firewall rules and profile settings unchanged')
    await brokerExit
  }
  clearInterval(heartbeat)
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
  if (!report.ok) process.exitCode = 1
}
