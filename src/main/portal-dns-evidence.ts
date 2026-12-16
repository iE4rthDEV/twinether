import { isIP } from 'node:net'
import type { CaptivePortalSample, CaptivePortalUpdate } from '../shared/backend'
import type {
  PortalDnsEvidence,
  PortalDnsObservation,
  PortalDnsProfile
} from '../shared/portal-dns'

interface Sources {
  observe(id: string, dns?: string): Promise<PortalDnsObservation>
  saved(): Promise<PortalDnsProfile[]>
  request(
    command: 'inspect_captive_portal' | 'get_portal_dns_health',
    params: { interfaceId: string; hostname?: string; server?: string }
  ): Promise<unknown>
}

function exactHostname(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 253 &&
    isIP(value) === 0 &&
    value.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  )
}

export async function inspectPortal(id: string, sources: Sources): Promise<PortalDnsEvidence> {
  const network = await sources.observe(id)
  const sameNetwork = (next: PortalDnsObservation): boolean =>
    next.ssid === network.ssid && next.accessPoint === network.accessPoint
  const profile = (await sources.saved().catch(() => [])).find(
    (entry) => entry.interfaceId === id && entry.ssid === network.ssid
  )
  const captive = sources.request('inspect_captive_portal', { interfaceId: id }).catch(() => null)
  let dns: PortalDnsEvidence['dns'] = 'unknown'
  if (
    profile &&
    exactHostname(profile.hostname) &&
    profile.accessPoints.includes(network.accessPoint)
  ) {
    const verified = await sources.observe(id, profile.dnsServer).catch(() => null)
    if (
      verified &&
      sameNetwork(verified) &&
      verified.dnsRouteVerified &&
      verified.dhcpDnsServers?.includes(profile.dnsServer)
    ) {
      const result = await sources
        .request('get_portal_dns_health', {
          interfaceId: id,
          hostname: profile.hostname,
          server: profile.dnsServer
        })
        .catch(() => null)
      const after = await sources.observe(id, profile.dnsServer).catch(() => null)
      if (
        after &&
        sameNetwork(after) &&
        after.dnsRouteVerified &&
        after.dhcpDnsServers?.includes(profile.dnsServer) &&
        (result === 'resolved' || result === 'no_ipv4_answer')
      )
        dns = result
    }
  }
  const update = (await captive) as CaptivePortalUpdate | null
  const sample = update?.samples?.find((entry) => entry.interfaceId === id) as
    (CaptivePortalSample & { portalHostname?: unknown }) | undefined
  if (!sameNetwork(await sources.observe(id))) throw Error('WIFI_CHANGED_DURING_CHECK')
  const portal =
    sample?.status === 'login_required' || sample?.status === 'not_detected'
      ? sample.status
      : 'unknown'
  return {
    ssid: network.ssid,
    accessPoint: network.accessPoint,
    suggestedHostname:
      portal === 'login_required' &&
      exactHostname(sample?.portalHostname) &&
      sample.portalHostname.includes('.')
        ? sample.portalHostname
        : null,
    portal,
    dns,
    checkedHostname: profile?.hostname ?? null,
    checkedAt: Date.now()
  }
}
