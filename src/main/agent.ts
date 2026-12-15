import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import type { BackendStatus, TrafficUpdate, InternetRouteChanged } from '../shared/backend'

const START_TIMEOUT_MS = 5000
const REQUEST_TIMEOUT_MS = 2000
const SHUTDOWN_TIMEOUT_MS = 1000
const MAX_PENDING = 32

type AgentCommand =
  | 'ping'
  | 'shutdown'
  | 'get_network_interfaces'
  | 'get_interface_details'
  | 'get_gateway_health'
  | 'get_dns_health'
  | 'get_internet_health'
  | 'get_captive_portal'
  | 'inspect_captive_portal'
  | 'get_portal_dns_health'
  | 'start_monitoring'
  | 'stop_monitoring'

interface PendingRequest {
  resolve: (data: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export class Agent {
  status: BackendStatus = 'unavailable'
  private child?: ChildProcessWithoutNullStreams
  private startTimer?: ReturnType<typeof setTimeout>
  private pending = new Map<string, PendingRequest>()
  private stopping?: Promise<void>
  private executable: string

  private args: string[]

  constructor(executable: string, args: string[] = []) {
    this.executable = executable
    this.args = args
  }

  onStatus: (status: BackendStatus) => void = () => {}

  onInternetRouteChanged: (update: InternetRouteChanged) => void = () => {}

  onTraffic: (update: TrafficUpdate) => void = () => {}

  start(): void {
    if (this.child || this.stopping) return

    const child = spawn(this.executable, this.args, { windowsHide: true })
    this.child = child
    this.setStatus('starting')
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
    lines.on('line', (line) => this.receive(child, line))
    child.stderr.on('data', (data: Buffer) => process.stderr.write(data))
    child.stdin.on('error', (error) => {
      this.fail(child, error)
      child.kill()
    })
    child.on('error', (error) => this.fail(child, error))
    child.once('close', (code) => {
      lines.close()
      this.fail(child, new Error(`Agent closed (code ${code})`))
      if (this.child === child) this.child = undefined
    })
    this.startTimer = setTimeout(() => {
      this.fail(child, new Error('Agent readiness timed out'))
      child.kill()
    }, START_TIMEOUT_MS)
  }

  request(
    command: AgentCommand,
    timeout = REQUEST_TIMEOUT_MS,
    payload?: { interfaceId: string } | { sessionId: string; interfaceIds: string[] }
  ): Promise<unknown> {
    const child = this.child
    if (!child || this.status !== 'ready') return Promise.reject(new Error('Agent unavailable'))
    if (
      (this.pending.size >= MAX_PENDING || child.stdin.writableNeedDrain) &&
      command !== 'shutdown'
    ) {
      return Promise.reject(new Error('Agent request queue full'))
    }
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.finish(id)?.reject(new Error(`Agent request timed out: ${command}`))
      }, timeout)
      this.pending.set(id, { resolve, reject, timer })
      // Writable queues writes in order even when write() returns false.
      // New requests pause until drain; never resend an already queued line.
      child.stdin.write(
        JSON.stringify({ type: 'command', id, command, payload }) + '\n',
        (error) => {
          if (error) this.finish(id)?.reject(error)
        }
      )
    })
  }

  stop(): Promise<void> {
    if (this.stopping) return this.stopping
    const child = this.child
    if (!child) return Promise.resolve()

    this.stopping = this.stopChild(child).finally(() => {
      this.stopping = undefined
    })
    return this.stopping
  }

  private async stopChild(child: ChildProcessWithoutNullStreams): Promise<void> {
    const closed = new Promise<void>((resolve) => child.once('close', () => resolve()))
    const forceKill = setTimeout(() => child.kill(), SHUTDOWN_TIMEOUT_MS)
    if (this.status === 'ready') {
      void this.request('shutdown', SHUTDOWN_TIMEOUT_MS).catch(() => child.kill())
    } else {
      child.kill()
    }
    try {
      await closed
    } finally {
      clearTimeout(forceKill)
    }
  }

  private receive(child: ChildProcessWithoutNullStreams, line: string): void {
    if (child !== this.child) return
    try {
      const message = JSON.parse(line)
      if (message.type === 'event' && message.event === 'ready' && this.status === 'starting') {
        clearTimeout(this.startTimer)
        this.setStatus('ready')
      }
      if (
        message.type === 'event' &&
        message.event === 'monitoring_update' &&
        this.status === 'ready'
      ) {
        this.onTraffic(message.data)
      }
      if (
        message.type === 'event' &&
        message.event === 'internet_route_changed' &&
        this.status === 'ready'
      ) {
        this.onInternetRouteChanged(message.data)
      }
      if (
        message.type === 'response' &&
        typeof message.id === 'string' &&
        typeof message.success === 'boolean'
      ) {
        const pending = this.finish(message.id)
        if (message.success) pending?.resolve(message.data)
        else pending?.reject(new Error(message.error?.message ?? 'Agent rejected the request'))
      }
    } catch (error) {
      console.error('Invalid Agent JSONL message:', error)
    }
  }

  private finish(id: string): PendingRequest | undefined {
    const pending = this.pending.get(id)
    if (pending) {
      clearTimeout(pending.timer)
      this.pending.delete(id)
    }
    return pending
  }

  private fail(child: ChildProcessWithoutNullStreams, error: Error): void {
    if (child !== this.child) return
    clearTimeout(this.startTimer)
    for (const id of this.pending.keys()) this.finish(id)?.reject(error)
    this.setStatus('unavailable')
  }

  private setStatus(status: BackendStatus): void {
    if (status === this.status) return
    this.status = status
    this.onStatus(status)
  }
}
