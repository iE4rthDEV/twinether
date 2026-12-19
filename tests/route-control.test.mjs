import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import {
  CLASSIFY_LAUNCH_FAILURE,
  RouteControl,
  elevationScript,
  parseStatus
} from '../src/main/route-control.ts'

const WIFI = '0664f5de-4572-4b23-81fa-76ad68c37634'
const ETH = 'ca2d5470-bdbc-49b9-87fa-4f678c0d7c3d'
const binary = Buffer.from('fake-helper-binary')
const digest = createHash('sha256').update(binary).digest('hex')

function statusJson(overrides = {}) {
  return JSON.stringify({
    command: 'status',
    ok: true,
    code: 'STATUS',
    exitCode: 0,
    pending: { present: false },
    autoPending: { present: false },
    winnerGuid: WIFI,
    lastResult: null,
    interfaces: [
      { guid: WIFI, index: 2, metric: 10, automatic: false, routeMetric: 10, effective: 20 },
      { guid: ETH, index: 15, metric: 50, automatic: false, routeMetric: 50, effective: 100 }
    ],
    ...overrides
  })
}

function files(extra = {}) {
  const table = { 'helper.exe': binary, 'helper.exe.sha256': Buffer.from(digest + '\n'), ...extra }
  return async (path) => {
    if (!(path in table)) throw new Error('ENOENT')
    return table[path]
  }
}

function control(overrides = {}) {
  const calls = { run: [], elevated: [] }
  const instance = new RouteControl({
    helperPath: 'helper.exe',
    hashPath: 'helper.exe.sha256',
    requireHash: true,
    readFile: files(),
    run: async (file, args) => {
      calls.run.push(args)
      return { code: 0, stdout: statusJson() }
    },
    runElevated: async (file, args) => {
      calls.elevated.push(args)
      return { code: 0, cancelled: false }
    },
    ...overrides
  })
  return { instance, calls }
}

test('parseStatus keeps only well-formed Helper output', () => {
  const status = parseStatus(statusJson())
  assert.equal(status.available, true)
  assert.equal(status.winnerId, WIFI)
  assert.deepEqual(status.interfaces[1], {
    id: ETH,
    index: 15,
    metric: 50,
    automatic: false,
    routeMetric: 50,
    effective: 100
  })
  assert.deepEqual(status.pending, { present: false })
  assert.equal(status.lastResult, null)
})

test('parseStatus rejects malformed or untrusted shapes instead of guessing', () => {
  const good = JSON.parse(statusJson())
  const bad = [
    '',
    '{',
    JSON.stringify({ ...good, command: 'restore' }),
    JSON.stringify({ ...good, ok: false }),
    JSON.stringify({ ...good, pending: undefined }),
    JSON.stringify({ ...good, pending: { present: 'false' } }),
    JSON.stringify({ ...good, autoPending: { present: 'false' } }),
    JSON.stringify({ ...good, autoPending: {} }),
    JSON.stringify({ ...good, interfaces: [{ ...good.interfaces[0], guid: '..\\..\\x' }] }),
    JSON.stringify({ ...good, interfaces: [{ ...good.interfaces[0], metric: '10' }] }),
    JSON.stringify({ ...good, interfaces: [{ ...good.interfaces[0], automatic: 1 }] }),
    JSON.stringify({
      ...good,
      pending: { present: true, valid: true, target: 'not-a-guid', differsFromCurrent: true }
    })
  ]
  for (const text of bad) assert.equal(parseStatus(text), null, text.slice(0, 60))
})

test('parseStatus reports a pending state and ignores unvalidated pending details', () => {
  const pending = parseStatus(
    statusJson({
      pending: { present: true, valid: true, target: ETH.toUpperCase(), differsFromCurrent: true }
    })
  )
  assert.deepEqual(pending.pending, {
    present: true,
    valid: true,
    differsFromCurrent: true,
    target: ETH
  })
  const invalid = parseStatus(
    statusJson({ pending: { present: true, valid: false, target: 'ignored' } })
  )
  assert.deepEqual(invalid.pending, { present: true, valid: false })
})

test('status asks the Helper without elevation and exposes the live winner', async () => {
  const { instance, calls } = control()
  const status = await instance.status()
  assert.equal(status.winnerId, WIFI)
  assert.deepEqual(calls.run, [['status']])
  assert.deepEqual(calls.elevated, [])
})

test('status is unavailable (not an error) when the Helper is missing, unverified or broken', async () => {
  const missing = control({ readFile: async () => Promise.reject(new Error('ENOENT')) })
  assert.equal((await missing.instance.status()).reason, 'HELPER_MISSING')
  const swapped = control({ readFile: files({ 'helper.exe': Buffer.from('tampered') }) })
  assert.equal((await swapped.instance.status()).reason, 'HELPER_UNVERIFIED')
  assert.deepEqual(swapped.calls.run, [], 'an unverified Helper must not even be started')
  const noHash = control({ hashPath: undefined })
  assert.equal((await noHash.instance.status()).reason, 'HELPER_UNVERIFIED')
  const broken = control({ run: async () => ({ code: 14, stdout: 'garbage' }) })
  const status = await broken.instance.status()
  assert.equal(status.available, false)
  assert.equal(status.reason, 'STATUS_FAILED')
})

test('development builds may run an unhashed Helper but never a mismatching one', async () => {
  const dev = control({ requireHash: false, hashPath: undefined })
  assert.equal((await dev.instance.status()).available, true)
  const mismatch = control({
    requireHash: false,
    readFile: files({ 'helper.exe': Buffer.from('tampered') })
  })
  assert.equal((await mismatch.instance.status()).reason, 'HELPER_UNVERIFIED')
})

test('setPrimary validates the GUID before starting any process', () => {
  const { instance, calls } = control()
  for (const bad of ['', 'x', '..\\..\\Windows', `${WIFI}; calc`, `{${ETH}}`, null, 7, {}]) {
    assert.throws(() => instance.setPrimary(bad), /Invalid interface ID/, String(bad))
  }
  assert.deepEqual(calls.elevated, [])
  assert.deepEqual(calls.run, [])
})

test('setPrimary elevates exactly one set-primary command and reports the verified result', async () => {
  const { instance, calls } = control({
    run: async () => ({
      code: 0,
      stdout: statusJson({
        winnerGuid: ETH,
        pending: { present: true, valid: true, differsFromCurrent: true, target: ETH },
        lastResult: { command: 'set-primary', code: 'SWITCHED', ok: true, time: 1 }
      })
    })
  })
  const result = await instance.setPrimary(ETH.toUpperCase())
  assert.deepEqual(calls.elevated, [['set-primary', ETH]])
  assert.equal(result.ok, true)
  assert.equal(result.code, 'SWITCHED')
  assert.equal(result.status.winnerId, ETH)
  assert.equal(result.status.pending.present, true)
})

test('an exit code of 0 is not trusted when the live winner is not the chosen interface', async () => {
  const { instance } = control() // status still says Wi-Fi wins
  const result = await instance.setPrimary(ETH)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'OTHER_INTERFACE_WINS')
})

test('successful Helper exit cannot establish a route change or restore when readback fails', async () => {
  for (const command of ['setPrimary', 'restore', 'restoreAuto']) {
    const { instance } = control({ run: async () => ({ code: 14, stdout: 'invalid status' }) })
    const result =
      command === 'setPrimary' ? await instance.setPrimary(ETH) : await instance[command]()
    assert.equal(result.ok, false, command)
    assert.equal(result.code, 'READBACK_FAILED', command)
    assert.equal(result.status.available, false, command)
  }
})

test('a missing winner or a pending restore cannot be reported as verified success', async () => {
  const noWinner = control({
    run: async () => ({ code: 0, stdout: statusJson({ winnerGuid: null }) })
  })
  assert.equal((await noWinner.instance.setPrimary(ETH)).code, 'READBACK_FAILED')
  for (const [method, pending] of [
    ['restore', { pending: { present: true, valid: true, target: ETH, differsFromCurrent: true } }],
    ['restoreAuto', { autoPending: { present: true, valid: true } }],
    ['restoreAuto', { autoPending: undefined }]
  ]) {
    const { instance } = control({ run: async () => ({ code: 0, stdout: statusJson(pending) }) })
    const result = await instance[method]()
    assert.equal(result.ok, false, method)
    assert.equal(result.code, 'READBACK_FAILED', method)
  }
})

test('a failed apply cannot claim rollback when status is unavailable or remains pending', async () => {
  for (const code of [8, 9]) {
    for (const run of [
      async () => ({ code: 14, stdout: '' }),
      async () => ({
        code: 0,
        stdout: statusJson({
          pending: { present: true, valid: true, target: ETH, differsFromCurrent: true }
        })
      })
    ]) {
      const { instance } = control({ run, runElevated: async () => ({ code, cancelled: false }) })
      const result = await instance.setPrimary(ETH)
      assert.equal(result.ok, false)
      assert.equal(result.code, 'READBACK_FAILED')
    }
  }
})

test('declining the UAC prompt is a clean cancellation with a fresh status', async () => {
  const { instance, calls } = control({
    runElevated: async () => ({ code: 1223, cancelled: true })
  })
  const result = await instance.setPrimary(ETH)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'UAC_CANCELLED')
  assert.equal(result.status.winnerId, WIFI)
  assert.deepEqual(calls.run, [['status']])
})

test('Helper exit codes map to typed results and never to success', async () => {
  const cases = {
    3: 'NOT_ELEVATED',
    4: 'UNTRUSTED_DIR',
    5: 'PENDING_STATE',
    6: 'NOT_ELIGIBLE',
    7: 'METRIC_TOO_LARGE',
    8: 'APPLY_FAILED',
    9: 'VERIFY_FAILED',
    10: 'RESTORE_PARTIAL',
    11: 'OTHER_INTERFACE_WINS',
    12: 'STATE_WRITE_FAILED',
    13: 'STATE_INVALID',
    1225: 'FAILED',
    null: 'FAILED'
  }
  for (const [exit, code] of Object.entries(cases)) {
    const { instance } = control({
      runElevated: async () => ({ code: exit === 'null' ? null : Number(exit), cancelled: false })
    })
    const result = await instance.setPrimary(ETH)
    assert.equal(result.ok, false, exit)
    assert.equal(result.code, code, exit)
  }
})

test('restore runs the restore command and accepts nothing-to-restore as success', async () => {
  const { instance, calls } = control({
    run: async () => ({
      code: 0,
      stdout: statusJson({
        lastResult: { command: 'restore', code: 'NOTHING_TO_RESTORE', ok: true, time: 2 }
      })
    })
  })
  const result = await instance.restore()
  assert.deepEqual(calls.elevated, [['restore']])
  assert.equal(result.ok, true)
  assert.equal(result.code, 'NOTHING_TO_RESTORE')
})

test('a stale result from a different command is not reported as this command', async () => {
  const { instance } = control({
    run: async () => ({
      code: 0,
      stdout: statusJson({
        lastResult: { command: 'set-primary', code: 'ALREADY_PRIMARY', ok: true, time: 3 }
      })
    })
  })
  assert.equal((await instance.restore()).code, 'RESTORED')
})

test('an unverified Helper is never elevated', async () => {
  const { instance, calls } = control({
    readFile: files({ 'helper.exe': Buffer.from('tampered') })
  })
  const result = await instance.setPrimary(ETH)
  assert.deepEqual(result, { ok: false, code: 'HELPER_UNVERIFIED', status: null })
  assert.deepEqual(calls.elevated, [])
})

test('privileged operations never overlap', async () => {
  let active = 0
  let peak = 0
  const { instance } = control({
    run: async () => ({
      code: 0,
      stdout: statusJson({ winnerGuid: ETH })
    }),
    runElevated: async () => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 20))
      active -= 1
      return { code: 0, cancelled: false }
    }
  })
  await Promise.all([instance.setPrimary(ETH), instance.restore(), instance.setPrimary(ETH)])
  assert.equal(peak, 1)
})

test('an unanswered UAC prompt is reported as a timeout, not as a generic failure', async () => {
  const { instance } = control({
    runElevated: async () => ({ code: null, cancelled: false, timedOut: true })
  })
  const result = await instance.setPrimary(ETH)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'UAC_TIMEOUT')
})

function powershell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  return spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 60_000
    }
  )
}

test('the real PowerShell classifier finds a declined UAC (1223) anywhere in the exception chain', () => {
  const exitFor = (throwing) =>
    powershell(`try { ${throwing} } catch { ${CLASSIFY_LAUNCH_FAILURE} }`).status
  const win32 = (code) => `New-Object System.ComponentModel.Win32Exception ${code}`
  // Exactly the shape Process.Start produces: an outer wrapper with the Win32Exception inside.
  const wrapped = (code) => `throw (New-Object System.Exception 'outer', (${win32(code)}))`
  assert.equal(exitFor(wrapped(1223)), 1223)
  assert.equal(exitFor(`throw (${win32(1223)})`), 1223)
  assert.equal(exitFor(wrapped(5)), 1225)
  assert.equal(exitFor(wrapped(2)), 1225)
  assert.equal(exitFor(`throw 'plain error with no Win32 cause'`), 1225)
})

test('launching a missing file through the real elevation script fails cleanly without a prompt', () => {
  // The file does not exist, so Windows rejects it before any UAC prompt can appear.
  const result = powershell(elevationScript('C:\\no\\such\\folder\\helper.exe', ['restore']))
  assert.equal(result.status, 1225)
})

test('the elevation script quotes hostile text and uses Process.Start with the runas verb', () => {
  const script = elevationScript("C:\\a'b\\h.exe", ['set-primary', ETH])
  assert.match(script, /\$i\.Verb = 'runas'/)
  assert.match(script, /\[System\.Diagnostics\.Process\]::Start/)
  assert.ok(script.includes("'C:\\a''b\\h.exe'"), 'single quotes are doubled')
  assert.ok(!script.includes('Start-Process'), 'Start-Process hides the Win32 error code')
})
