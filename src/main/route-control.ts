import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type {
  RouteInterface,
  RoutePending,
  RouteResult,
  RouteResultCode,
  RouteStatus
} from '../shared/backend'

// Same rule as selection.ts. Kept local so this module has no runtime imports and can be
// exercised by plain `node --test` without a bundler.
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
function normalizeInterfaceId(id: unknown): string {
  if (typeof id !== 'string' || !GUID.test(id)) throw new Error('Invalid interface ID')
  return id.toLowerCase()
}

const STATUS_TIMEOUT_MS = 10_000
// The user may sit on the UAC prompt for a while.
const ELEVATED_TIMEOUT_MS = 120_000
const ERROR_CANCELLED = 1223

export interface RunResult {
  code: number | null
  stdout: string
}
export interface RouteControlOptions {
  helperPath: string
  /** File holding the expected lowercase hex SHA-256 of the Helper. */
  hashPath?: string
  /** Packaged builds must verify the Helper before every elevation. */
  requireHash?: boolean
  run?: (file: string, args: string[], timeoutMs: number) => Promise<RunResult>
  /** Runs `file args` elevated through UAC. `cancelled` = the user declined the prompt. */
  runElevated?: (
    file: string,
    args: string[],
    timeoutMs: number
  ) => Promise<{ code: number | null; cancelled: boolean; timedOut?: boolean }>
  readFile?: (path: string) => Promise<Buffer>
}

// Exit codes of metric-helper (see rust/metric-helper/src/main.rs).
const EXIT_CODES: Record<number, RouteResultCode> = {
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
  13: 'STATE_INVALID'
}
const SUCCESS_CODES = new Set<RouteResultCode>([
  'SWITCHED',
  'ALREADY_PRIMARY',
  'RESTORED',
  'NOTHING_TO_RESTORE'
])

function defaultRun(file: string, args: string[], timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        const code = error ? (typeof error.code === 'number' ? error.code : null) : 0
        resolve({ code, stdout: String(stdout) })
      }
    )
  })
}

/** Single-quoted PowerShell literal. Inputs are already validated; this is defence in depth. */
function quote(value: string): string {
  return "'" + value.replaceAll("'", "''") + "'"
}

/**
 * Decides what a failed launch means. Start-Process hides the Win32Exception (its outer
 * NativeErrorCode is empty and InnerException is null), so the launch uses Process.Start and
 * this walks the whole exception chain for the real Win32 error code.
 */
export const CLASSIFY_LAUNCH_FAILURE =
  `$e = $_.Exception; $code = 0; ` +
  `while ($e) { if ($e -is [System.ComponentModel.Win32Exception]) { $code = $e.NativeErrorCode; break }; $e = $e.InnerException }; ` +
  `if ($code -eq ${ERROR_CANCELLED}) { exit ${ERROR_CANCELLED} } else { exit 1225 }`

export function elevationScript(file: string, args: string[]): string {
  return (
    `$i = New-Object System.Diagnostics.ProcessStartInfo; ` +
    `$i.FileName = ${quote(file)}; $i.Arguments = ${quote(args.join(' '))}; ` +
    `$i.Verb = 'runas'; $i.UseShellExecute = $true; $i.WindowStyle = 'Hidden'; ` +
    `try { $p = [System.Diagnostics.Process]::Start($i); $p.WaitForExit(); exit $p.ExitCode } ` +
    `catch { ${CLASSIFY_LAUNCH_FAILURE} }`
  )
}

export function defaultRunElevated(
  file: string,
  args: string[],
  timeoutMs: number
): Promise<{ code: number | null; cancelled: boolean; timedOut: boolean }> {
  const encoded = Buffer.from(elevationScript(file, args), 'utf16le').toString('base64')
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: timeoutMs },
      (error) => {
        const code = error ? (typeof error.code === 'number' ? error.code : null) : 0
        // `killed` = our timeout fired while the UAC prompt was still unanswered.
        resolve({
          code,
          cancelled: code === ERROR_CANCELLED,
          timedOut: error?.killed === true
        })
      }
    )
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** Turns Helper JSON into a strict RouteStatus; anything malformed is dropped, not guessed. */
export function parseStatus(text: string): RouteStatus | null {
  let doc: unknown
  try {
    doc = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(doc) || doc.command !== 'status' || doc.ok !== true) return null
  const interfaces: RouteInterface[] = []
  if (Array.isArray(doc.interfaces)) {
    for (const row of doc.interfaces) {
      if (!isRecord(row) || typeof row.guid !== 'string') return null
      let id: string
      try {
        id = normalizeInterfaceId(row.guid)
      } catch {
        return null
      }
      const [index, metric, routeMetric, effective] = [
        num(row.index),
        num(row.metric),
        num(row.routeMetric),
        num(row.effective)
      ]
      if (
        index === null ||
        metric === null ||
        routeMetric === null ||
        effective === null ||
        typeof row.automatic !== 'boolean'
      )
        return null
      interfaces.push({ id, index, metric, automatic: row.automatic, routeMetric, effective })
    }
  }
  if (!isRecord(doc.pending) || typeof doc.pending.present !== 'boolean') return null
  if (
    doc.autoPending !== undefined &&
    (!isRecord(doc.autoPending) || typeof doc.autoPending.present !== 'boolean')
  )
    return null
  const rawPending = doc.pending
  const pending: RoutePending = { present: rawPending.present === true }
  if (pending.present) {
    pending.valid = rawPending.valid === true
    if (pending.valid) {
      pending.differsFromCurrent = rawPending.differsFromCurrent === true
      if (typeof rawPending.target === 'string') {
        try {
          pending.target = normalizeInterfaceId(rawPending.target)
        } catch {
          return null
        }
      }
    }
  }
  let winnerId: string | null = null
  if (typeof doc.winnerGuid === 'string') {
    try {
      winnerId = normalizeInterfaceId(doc.winnerGuid)
    } catch {
      winnerId = null
    }
  }
  const last = doc.lastResult
  const lastResult =
    isRecord(last) &&
    typeof last.command === 'string' &&
    typeof last.code === 'string' &&
    typeof last.ok === 'boolean' &&
    num(last.time) !== null
      ? { command: last.command, code: last.code, ok: last.ok, time: last.time as number }
      : null
  const autoPending = isRecord(doc.autoPending)
    ? { present: doc.autoPending.present === true, valid: doc.autoPending.valid === true }
    : undefined
  return {
    available: true,
    winnerId,
    interfaces,
    pending,
    lastResult,
    ...(autoPending ? { autoPending } : {})
  }
}

export class RouteControl {
  private chain: Promise<unknown> = Promise.resolve()
  private readonly options: RouteControlOptions

  constructor(options: RouteControlOptions) {
    this.options = options
  }

  private get run(): NonNullable<RouteControlOptions['run']> {
    return this.options.run ?? defaultRun
  }

  private get runElevated(): NonNullable<RouteControlOptions['runElevated']> {
    return this.options.runElevated ?? defaultRunElevated
  }

  /** One privileged operation at a time; later ones wait for earlier ones. */
  private serial<T>(task: () => Promise<T>): Promise<T> {
    const next = this.chain.then(task, task)
    this.chain = next.catch(() => undefined)
    return next
  }

  /** Returns a reason when the Helper must not be launched, otherwise null. */
  private async verify(): Promise<'HELPER_MISSING' | 'HELPER_UNVERIFIED' | null> {
    const read = this.options.readFile ?? readFile
    let binary: Buffer
    try {
      binary = await read(this.options.helperPath)
    } catch {
      return 'HELPER_MISSING'
    }
    if (!this.options.hashPath) return this.options.requireHash ? 'HELPER_UNVERIFIED' : null
    try {
      const expected = (await read(this.options.hashPath)).toString('utf8').trim().toLowerCase()
      const actual = createHash('sha256').update(binary).digest('hex')
      return /^[0-9a-f]{64}$/.test(expected) && expected === actual ? null : 'HELPER_UNVERIFIED'
    } catch {
      return this.options.requireHash ? 'HELPER_UNVERIFIED' : null
    }
  }

  async status(): Promise<RouteStatus> {
    const empty = (reason: NonNullable<RouteStatus['reason']>): RouteStatus => ({
      available: false,
      reason,
      winnerId: null,
      interfaces: [],
      pending: { present: false },
      lastResult: null
    })
    const problem = await this.verify()
    if (problem) return empty(problem)
    const result = await this.run(this.options.helperPath, ['status'], STATUS_TIMEOUT_MS)
    return (result.code === 0 ? parseStatus(result.stdout) : null) ?? empty('STATUS_FAILED')
  }

  setPrimary(rawId: unknown): Promise<RouteResult> {
    // Throws for anything that is not a GUID before any process is started.
    const id = normalizeInterfaceId(rawId)
    return this.serial(() => this.elevated('set-primary', ['set-primary', id], 'SWITCHED', id))
  }

  restore(): Promise<RouteResult> {
    return this.serial(() => this.elevated('restore', ['restore'], 'RESTORED', null))
  }

  restoreAuto(): Promise<RouteResult> {
    return this.serial(() => this.elevated('auto-restore', ['auto-restore'], 'RESTORED', null))
  }

  async verifyHelper(): Promise<void> {
    const problem = await this.verify()
    if (problem) throw Error(problem)
  }

  private async elevated(
    command: string,
    args: string[],
    successDefault: RouteResultCode,
    expectedWinner: string | null
  ): Promise<RouteResult> {
    const problem = await this.verify()
    if (problem) return { ok: false, code: problem, status: null }
    const launched = await this.runElevated(this.options.helperPath, args, ELEVATED_TIMEOUT_MS)
    // Always re-read the live state: the exit code alone is not proof the route changed.
    const status = await this.status()
    if (launched.cancelled) return { ok: false, code: 'UAC_CANCELLED', status }
    // The prompt may still be open; if it is approved later the change will show up in status.
    if (launched.timedOut) return { ok: false, code: 'UAC_TIMEOUT', status }
    if (launched.code === 0) {
      // A successful process exit is not proof that Windows reflects the requested state.
      // Recovery must also leave no applicable journal pending before the UI claims success.
      if (
        !status.available ||
        (expectedWinner !== null && !status.winnerId) ||
        (command === 'restore' && status.pending.present) ||
        (command === 'auto-restore' && (!status.autoPending || status.autoPending.present))
      )
        return { ok: false, code: 'READBACK_FAILED', status }
      const last = status.lastResult
      const code =
        last && last.command === command && SUCCESS_CODES.has(last.code as RouteResultCode)
          ? (last.code as RouteResultCode)
          : successDefault
      if (expectedWinner && status.available && status.winnerId !== expectedWinner) {
        return { ok: false, code: 'OTHER_INTERFACE_WINS', status }
      }
      return { ok: true, code, status }
    }
    const code = (launched.code !== null && EXIT_CODES[launched.code]) || 'FAILED'
    if (
      (code === 'APPLY_FAILED' || code === 'VERIFY_FAILED') &&
      (!status.available || status.pending.present)
    ) {
      return { ok: false, code: 'READBACK_FAILED', status }
    }
    return { ok: false, code, status }
  }
}
