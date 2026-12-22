import type {
  CaptivePortalHealth,
  DnsHealth,
  GatewayHealth,
  InternetHealth
} from '../../../shared/backend'
import {
  DNS_MAX_AGE_MS,
  GATEWAY_MAX_AGE_MS,
  healthIsStale,
  INTERNET_MAX_AGE_MS,
  PORTAL_MAX_AGE_MS
} from './health-freshness.ts'
import {
  dnsResult,
  gatewayResult,
  internetResult,
  OFFLINE,
  type HealthResult
} from './health-tone.ts'
import type { PacketLoss } from './packet-loss.ts'

export interface AdapterHealthInput {
  active: boolean
  /** The link is known to be down, which is noticed seconds before the next checks run. */
  linkDown: boolean
  now: number
  gateway?: GatewayHealth
  dns?: DnsHealth
  internet?: InternetHealth
  portal?: CaptivePortalHealth
  packetLoss?: PacketLoss
}

export interface AdapterHealth {
  gateway: HealthResult
  dns: HealthResult
  internet: HealthResult
  packetLoss: HealthResult
  /** Whether the network answers with a login page. */
  portal: HealthResult
  /** Null unless the latest Internet check is current and passed. */
  httpsLatencyMs: number | null
  loginRequired: boolean
}

const PORTAL: Partial<Record<CaptivePortalHealth['status'], HealthResult>> = {
  not_detected: { tone: 'ok', text: 'ไม่พบ' },
  login_required: { tone: 'problem', text: 'ต้องล็อกอิน' },
  disconnected: OFFLINE,
  unsupported: { tone: 'unknown', text: 'ไม่รองรับการตรวจ' }
}

function portalResult(
  portal: CaptivePortalHealth | undefined,
  active: boolean,
  stale: boolean
): HealthResult {
  if (!active) return { tone: 'unknown', text: 'ไม่ได้ติดตาม' }
  if (portal && stale) return { tone: 'unknown', text: 'ข้อมูลเก่า' }
  return (portal && PORTAL[portal.status]) ?? { tone: 'unknown', text: 'ยังไม่ทราบ' }
}

function packetLossResult(
  loss: PacketLoss | undefined,
  active: boolean,
  stale: boolean
): HealthResult {
  if (!active) return { tone: 'unknown', text: 'ไม่ได้ติดตาม' }
  if (stale) return { tone: 'unknown', text: 'ข้อมูลเก่า' }
  if (loss?.percent == null) return { tone: 'unknown', text: 'ยังไม่ทราบ' }
  const percent = loss.percent.toLocaleString('en-US', { maximumFractionDigits: 1 })
  return { tone: loss.percent === 0 ? 'ok' : 'problem', text: `${percent}%` }
}

/** Applies the same freshness rules on every page that shows one adapter's checks. */
export function adapterHealth(input: AdapterHealthInput): AdapterHealth {
  const { active, now } = input
  // A check from before the cable or Wi-Fi dropped must not look like a current success.
  if (active && input.linkDown)
    return {
      gateway: OFFLINE,
      dns: OFFLINE,
      internet: OFFLINE,
      portal: OFFLINE,
      packetLoss: { tone: 'unknown', text: 'ยังไม่ทราบ' },
      httpsLatencyMs: null,
      loginRequired: false
    }
  const gatewayStale = healthIsStale(input.gateway, now, GATEWAY_MAX_AGE_MS)
  const internet = internetResult({
    health: input.internet,
    active,
    stale: healthIsStale(input.internet, now, INTERNET_MAX_AGE_MS)
  })
  const portal = portalResult(
    input.portal,
    active,
    healthIsStale(input.portal, now, PORTAL_MAX_AGE_MS)
  )
  return {
    gateway: gatewayResult({ health: input.gateway, active, stale: gatewayStale }),
    dns: dnsResult({
      health: input.dns,
      active,
      stale: healthIsStale(input.dns, now, DNS_MAX_AGE_MS)
    }),
    internet,
    // Packet loss is counted from gateway checks, so it ages with them.
    packetLoss: packetLossResult(input.packetLoss, active, gatewayStale),
    httpsLatencyMs: internet.tone === 'ok' ? (input.internet?.httpsLatencyMs ?? null) : null,
    portal,
    loginRequired: portal.tone === 'problem'
  }
}
