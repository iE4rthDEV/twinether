import { portalProblemText, type PortalDnsStatus } from '../shared/portal-dns.ts'

interface Alert {
  key: string
  body: string
}

// The key identifies an incident, not a poll. Windows may hide a requested toast.
export function portalAlert(status: PortalDnsStatus | null, now: number): Alert | null {
  if (!status) return { key: 'unavailable', body: portalProblemText.unavailable }
  if (status.enabled && (!status.checkedAt || now - status.checkedAt > 150_000)) {
    return { key: `stale:${status.checkedAt ?? 0}`, body: portalProblemText.stale }
  }
  const current = status.problems ?? []
  if (!current.length) {
    // Older protected status files can lack the problems array during upgrades.
    return status.phase.startsWith('recovery')
      ? { key: status.phase, body: portalProblemText[status.phase] ?? portalProblemText.error }
      : null
  }
  const keys = current
    .map(({ code, ssid, interfaceId, at }) => JSON.stringify([code, ssid, interfaceId, at]))
    .sort()
  const first = current[0]
  const label = portalProblemText[first.code] ?? portalProblemText.error
  return {
    key: JSON.stringify(keys),
    body: `${first.ssid ? `${first.ssid}: ` : ''}${label}${current.length > 1 ? ` (+${current.length - 1})` : ''}`
  }
}

export function needsPortalBackground(status: PortalDnsStatus | null): boolean {
  return (
    !status || status.enabled || status.phase.startsWith('recovery') || !!status.problems?.length
  )
}
