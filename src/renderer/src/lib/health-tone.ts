import type { DnsHealth, GatewayHealth, InternetHealth } from '../../../shared/backend'

export type HealthTone = 'ok' | 'problem' | 'offline' | 'unknown'

export interface HealthResult {
  tone: HealthTone
  text: string
}

export interface HealthInput<T> {
  health?: T
  /** False when this adapter is not being monitored. */
  active: boolean
  stale: boolean
}

const NOT_ACTIVE: HealthResult = { tone: 'unknown', text: 'ไม่ได้ติดตาม' }
const STALE: HealthResult = { tone: 'unknown', text: 'ข้อมูลเก่า' }
const UNKNOWN: HealthResult = { tone: 'unknown', text: 'ยังไม่ทราบ' }
const OK: HealthResult = { tone: 'ok', text: 'ผ่าน' }
export const OFFLINE: HealthResult = { tone: 'offline', text: 'ไม่ได้เชื่อมต่อ' }

// Anything that is not listed stays unknown: a local limit is not a network problem.
const GATEWAY: Partial<Record<GatewayHealth['status'], HealthResult>> = {
  reachable: OK,
  no_reply: { tone: 'problem', text: 'ไม่ตอบ ping' },
  unreachable: { tone: 'problem', text: 'เข้าถึงไม่ได้' },
  disconnected: OFFLINE,
  no_ipv4: { tone: 'unknown', text: 'ไม่มี IPv4' },
  no_gateway: { tone: 'unknown', text: 'ไม่มี Gateway' },
  unsupported: { tone: 'unknown', text: 'ไม่รองรับการตรวจ' },
  error: { tone: 'unknown', text: 'ตรวจไม่ได้' }
}

const DNS: Partial<Record<DnsHealth['status'], HealthResult>> = {
  reachable: OK,
  no_reply: { tone: 'problem', text: 'ไม่ตอบ' },
  resolution_failed: { tone: 'problem', text: 'หาชื่อเว็บไม่สำเร็จ' },
  truncated: { tone: 'problem', text: 'คำตอบไม่ครบ' },
  disconnected: OFFLINE,
  no_ipv4: { tone: 'unknown', text: 'ไม่มี IPv4' },
  no_dns: { tone: 'unknown', text: 'ไม่มี DNS' },
  unsupported: { tone: 'unknown', text: 'ไม่รองรับการตรวจ' },
  error: { tone: 'unknown', text: 'ตรวจไม่ได้' }
}

function notCurrent(input: HealthInput<unknown>): HealthResult | null {
  if (!input.active) return NOT_ACTIVE
  if (!input.health) return UNKNOWN
  return input.stale ? STALE : null
}

export function gatewayResult(input: HealthInput<GatewayHealth>): HealthResult {
  return notCurrent(input) ?? GATEWAY[input.health!.status] ?? UNKNOWN
}

export function dnsResult(input: HealthInput<DnsHealth>): HealthResult {
  return notCurrent(input) ?? DNS[input.health!.status] ?? UNKNOWN
}

export function internetResult(input: HealthInput<InternetHealth>): HealthResult {
  const old = notCurrent(input)
  if (old) return old
  const { status, classification } = input.health!
  if (status === 'disconnected') return OFFLINE
  if (classification === 'local_error') return { tone: 'unknown', text: 'ตรวจจากเครื่องนี้ไม่ได้' }
  if (status === 'ok') return OK
  if (status === 'unsupported') return { tone: 'unknown', text: 'ไม่รองรับการตรวจ' }
  // Only the Agent's own classification can blame the network; a missing one proves nothing.
  if (classification !== 'network_failure') return UNKNOWN
  if (status === 'timeout') return { tone: 'problem', text: 'หมดเวลา' }
  if (status === 'probe_failed') return { tone: 'problem', text: 'ไม่ผ่าน' }
  return UNKNOWN
}

export function internetTone(input: HealthInput<InternetHealth>): HealthTone {
  return internetResult(input).tone
}
