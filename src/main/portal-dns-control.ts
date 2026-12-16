import { execFile } from 'node:child_process'
import { isIPv4 } from 'node:net'
import { defaultRunElevated } from './route-control.ts'
import type { PortalDnsObservation, PortalDnsStatus } from '../shared/portal-dns'

const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function interfaceGuid(value: unknown): string {
  if (typeof value !== 'string' || !GUID.test(value)) throw Error('INVALID_INTERFACE')
  return value
}

export function configureArguments(input: unknown): string[] {
  if (!input || typeof input !== 'object') throw Error('INVALID_PROFILE')
  const { hostname, dnsServer, accessPoints } = input as Record<string, unknown>
  const [id, ssid] = profileIdentity(input)
  if (
    typeof hostname !== 'string' ||
    hostname.length > 253 ||
    !hostname.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) ||
    typeof dnsServer !== 'string' ||
    !isIPv4(dnsServer) ||
    !Array.isArray(accessPoints) ||
    accessPoints.length < 1 ||
    accessPoints.length > 16 ||
    !accessPoints.every(
      (ap) => typeof ap === 'string' && /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(ap)
    ) ||
    new Set(accessPoints.map((ap: string) => ap.toLowerCase())).size !== accessPoints.length
  )
    throw Error('INVALID_PROFILE')
  return ['portal-configure', id, hostname, dnsServer, accessPoints.join(','), ssid]
}

function profileIdentity(input: unknown): [string, string] {
  if (!input || typeof input !== 'object') throw Error('INVALID_PROFILE')
  const { interfaceId, ssid } = input as Record<string, unknown>
  if (typeof ssid !== 'string' || !ssid || Buffer.byteLength(ssid, 'utf8') > 32) {
    throw Error('INVALID_PROFILE')
  }
  return [interfaceGuid(interfaceId), Buffer.from(ssid).toString('hex')]
}

export class PortalDnsControl {
  private busy = false
  private readonly helper: string
  private readonly verifyHelper: () => Promise<void>
  private readonly packaged: boolean

  constructor(helper: string, verifyHelper: () => Promise<void>, packaged: boolean) {
    this.helper = helper
    this.verifyHelper = verifyHelper
    this.packaged = packaged
  }

  private async read<T>(args: string[]): Promise<T> {
    await this.verifyHelper()
    return new Promise((resolve, reject) => {
      execFile(
        this.helper,
        args,
        { windowsHide: true, timeout: 10000, maxBuffer: 131072 },
        (error, stdout) => {
          if (error) return reject(Error('PORTAL_HELPER_UNAVAILABLE'))
          try {
            resolve(JSON.parse(stdout) as T)
          } catch {
            reject(Error('PORTAL_STATUS_INVALID'))
          }
        }
      )
    })
  }

  status(): Promise<PortalDnsStatus> {
    return this.read(['portal-status'])
  }

  hostsStatus(): Promise<{ state: string; candidate?: string }> {
    return this.read(['portal-hosts-inspect'])
  }

  startHostsMigration(input: unknown): Promise<string> {
    return this.change(['portal-hosts-start', ...profileIdentity(input)])
  }

  confirmHostsMigration(): Promise<string> {
    return this.change(['portal-hosts-confirm'])
  }

  rollbackHostsMigration(): Promise<string> {
    return this.change(['portal-hosts-rollback'])
  }

  observe(id: unknown, dns = '1.1.1.1'): Promise<PortalDnsObservation> {
    // This address is used for a read-only routing-table lookup, not a probe.
    if (!isIPv4(dns)) throw Error('INVALID_DNS')
    return this.read(['portal-network', interfaceGuid(id), dns])
  }

  configure(profile: unknown): Promise<string> {
    return this.change(configureArguments(profile))
  }

  disable(): Promise<string> {
    return this.change(['portal-disable'])
  }

  enable(): Promise<string> {
    return this.change(['portal-enable'])
  }

  recover(): Promise<string> {
    return this.change(['portal-watch'])
  }

  delete(input: unknown): Promise<string> {
    return this.change(['portal-delete', ...profileIdentity(input)])
  }

  private async change(args: string[]): Promise<string> {
    if (!this.packaged) return 'PROTECTED_INSTALL_REQUIRED'
    if (this.busy) return 'PORTAL_BUSY'
    this.busy = true
    try {
      // Check before UAC, not only after the elevated process has already started.
      if (!(await this.read<boolean>(['portal-check-install']).catch(() => false))) {
        return 'PROTECTED_INSTALL_REQUIRED'
      }
      const result = await defaultRunElevated(this.helper, args, 120000)
      if (result.cancelled) return 'UAC_CANCELLED'
      if (result.timedOut) return 'UAC_TIMEOUT'
      return result.code === 0 ? 'OK' : 'PORTAL_CHANGE_FAILED'
    } finally {
      this.busy = false
    }
  }
}
