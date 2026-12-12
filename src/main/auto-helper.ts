import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'

export interface AutoHelperTransport {
  start(preferred: string, backup: string): Promise<void>
  request(
    command: 'activate' | 'confirm' | 'rollback' | 'stop-and-restore',
    target?: 'preferred' | 'backup'
  ): Promise<Record<string, unknown>>
  close(): void
  onLost: (reason: string) => void
}
/** The protected Rust bridge authenticates the elevated pipe peer using its OS process handle. */
export class AutoHelper implements AutoHelperTransport {
  onLost: (reason: string) => void = () => {}
  private child?: ChildProcessWithoutNullStreams
  private session = ''
  private sequence = 0
  private pending = new Map<
    number,
    {
      resolve: (v: Record<string, unknown>) => void
      reject: (e: Error) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()
  private heartbeat?: ReturnType<typeof setInterval>
  private intentional = false
  private openingReject?: (e: Error) => void
  private opening = false
  private executable: string
  private spawnBridge: (file: string, args: string[]) => ChildProcessWithoutNullStreams
  constructor(
    executable: string,
    spawnBridge = (file: string, args: string[]) => spawn(file, args, { windowsHide: true })
  ) {
    this.executable = executable
    this.spawnBridge = spawnBridge
  }
  async start(preferred: string, backup: string): Promise<void> {
    if (this.child) throw Error('AUTO_SESSION_ACTIVE')
    this.intentional = false
    this.opening = true
    this.session = randomUUID()
    this.sequence = 0
    const child = this.spawnBridge(this.executable, [
      'auto-bridge',
      this.session,
      preferred,
      backup
    ])
    this.child = child
    await new Promise<void>((resolve, reject) => {
      this.openingReject = reject
      let connected = false
      const fail = (e: Error): void => {
        if (this.child !== child) return
        if (!connected) reject(e)
        this.lost(e.message)
      }
      const timeout = setTimeout(() => {
        fail(Error('UAC_TIMEOUT'))
        child.kill()
      }, 120_000)
      const lines = createInterface({ input: child.stdout })
      child.stderr.resume()
      child.stdin.on('error', (e) => fail(e))
      child.once('error', (e) => {
        clearTimeout(timeout)
        fail(e)
      })
      child.once('close', () => {
        clearTimeout(timeout)
        lines.close()
        fail(Error('HELPER_CLOSED'))
      })
      lines.on('line', (line) => {
        if (this.child !== child) return
        if (line.length > 16_384) {
          fail(Error('HELPER_PROTOCOL'))
          child.kill()
          return
        }
        try {
          const value = JSON.parse(line)
          if (value.event === 'error') {
            clearTimeout(timeout)
            fail(Error(String(value.error)))
            return
          }
          if (value.event === 'connected' && !connected) {
            connected = true
            clearTimeout(timeout)
            this.heartbeat = setInterval(() => {
              void this.send('heartbeat').catch((e) => this.lost(String(e)))
            }, 3000)
            resolve()
            return
          }
          const pending = this.pending.get(value.id)
          if (!pending || typeof value.ok !== 'boolean') return
          clearTimeout(pending.timer)
          this.pending.delete(value.id)
          if (value.ok) pending.resolve(value.data ?? {})
          else pending.reject(Error(String(value.error)))
        } catch {
          fail(Error('HELPER_PROTOCOL'))
          child.kill()
        }
      })
    })
    try {
      await this.send('commit')
    } finally {
      this.opening = false
      this.openingReject = undefined
    }
  }
  request(
    command: 'activate' | 'confirm' | 'rollback' | 'stop-and-restore',
    target?: 'preferred' | 'backup'
  ): Promise<Record<string, unknown>> {
    return this.send(command, target)
  }
  private send(command: string, target?: string): Promise<Record<string, unknown>> {
    const child = this.child
    if (!child || child.killed || this.pending.size >= 8 || child.stdin.writableNeedDrain)
      return Promise.reject(Error('HELPER_UNAVAILABLE'))
    const sequence = ++this.sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(sequence)
        reject(Error('HELPER_TIMEOUT'))
      }, 12_000)
      this.pending.set(sequence, { resolve, reject, timer })
      child.stdin.write(
        JSON.stringify({
          id: sequence,
          session: this.session,
          sequence,
          command,
          ...(target ? { target } : {})
        }) + '\n',
        (e) => {
          if (e) {
            clearTimeout(timer)
            this.pending.delete(sequence)
            reject(e)
          }
        }
      )
    })
  }
  private lost(reason: string): void {
    clearInterval(this.heartbeat)
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(Error(reason))
    }
    this.pending.clear()
    if (!this.intentional) this.onLost(reason)
  }
  close(): void {
    this.intentional = true
    this.openingReject?.(Error('CANCELLED'))
    this.openingReject = undefined
    clearInterval(this.heartbeat)
    // Closing bridge stdin triggers Helper ownership-loss cleanup. Never kill the Admin server.
    this.child?.stdin.end()
    if (this.opening) this.child?.kill()
    this.opening = false
    this.child = undefined
    this.lost('CLOSED')
  }
}
