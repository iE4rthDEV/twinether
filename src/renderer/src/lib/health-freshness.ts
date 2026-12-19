/** A result outside its allowed observation window cannot be shown as current. */
export function healthIsStale(
  health: { checkedAt?: number } | undefined,
  now: number,
  maxAge: number
): boolean {
  if (!health) return false
  const checkedAt = health.checkedAt
  return (
    typeof checkedAt !== 'number' ||
    !Number.isFinite(checkedAt) ||
    checkedAt > now + 2000 ||
    now - checkedAt > maxAge
  )
}
export const GATEWAY_MAX_AGE_MS = 15_000
export const DNS_MAX_AGE_MS = 25_000
export const INTERNET_MAX_AGE_MS = 25_000
export const PORTAL_MAX_AGE_MS = 65_000
