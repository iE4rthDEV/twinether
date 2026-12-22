import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  PortalDnsEvidence,
  PortalDnsObservation,
  PortalDnsProfile,
  PortalDnsStatus
} from '../../../shared/portal-dns'
import { healthIsStale } from '../lib/health-freshness'
import {
  areAccessPointsValid,
  isPortalHostname,
  parseAccessPoints,
  portalActionText,
  portalStatusIsStale
} from '../lib/portal-dns'

const REFRESH_MS = 10_000
const EVIDENCE_MAX_AGE_MS = 60_000

export interface PortalDnsState {
  status: PortalDnsStatus | undefined
  /** The last status is too old to trust, so a DNS rule may be left over. */
  stale: boolean
  needsRecovery: boolean
  /** When the status or evidence was last checked, for aging other results on the page. */
  now: number
  busy: boolean
  checking: boolean
  message: string
  interfaceId: string
  editing: PortalDnsProfile | undefined
  observation: PortalDnsObservation | undefined
  evidence: PortalDnsEvidence | undefined
  ssid: string | undefined
  dnsOptions: string[]
  hostname: string
  setHostname: (value: string) => void
  dnsServer: string
  setDnsServer: (value: string) => void
  accessPoints: string
  setAccessPoints: (value: string) => void
  validHostname: boolean
  validAccessPoints: boolean
  canSave: boolean
  /** Reads the Wi-Fi again. Pass a saved profile to edit it, or an empty id to clear the form. */
  choose: (interfaceId: string, profile?: PortalDnsProfile) => Promise<void>
  check: () => Promise<void>
  /** Each command resolves to true only when it succeeded and its status could be read back. */
  save: () => Promise<boolean>
  remove: (profile: Pick<PortalDnsProfile, 'interfaceId' | 'ssid'>) => Promise<boolean>
  enable: () => Promise<boolean>
  disable: () => Promise<boolean>
  recover: () => Promise<boolean>
}

/** Portal DNS state for one mounted page. Every mount reads a fresh status. */
export function usePortalDns(networkAvailable: boolean): PortalDnsState {
  const [status, setStatus] = useState<PortalDnsStatus>()
  const [now, setNow] = useState(0)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState('')
  const [interfaceId, setInterfaceId] = useState('')
  const [editing, setEditing] = useState<PortalDnsProfile>()
  const [observation, setObservation] = useState<PortalDnsObservation>()
  const [evidence, setEvidence] = useState<PortalDnsEvidence>()
  const [hostname, setHostname] = useState('')
  const [dnsServer, setDnsServer] = useState('')
  const [accessPoints, setAccessPoints] = useState('')

  const statusRevision = useRef(0)
  const changingStatus = useRef(false)
  // Each Agent loss starts a new generation; Wi-Fi reads from an older one are not trusted.
  const networkRevision = useRef(0)
  const networkAvailableRef = useRef(networkAvailable)

  useLayoutEffect(() => {
    if (!networkAvailable && networkAvailableRef.current) networkRevision.current++
    networkAvailableRef.current = networkAvailable
  }, [networkAvailable])

  useEffect(
    () =>
      window.backend.onBackendStatusChanged((next) => {
        if (next !== 'ready' && networkAvailableRef.current) {
          networkRevision.current++
          setObservation(undefined)
          setEvidence(undefined)
          setInterfaceId('')
          setMessage('ตัวตรวจเครือข่ายเปลี่ยนสถานะ กรุณาเลือก Wi-Fi และตรวจใหม่')
        }
        networkAvailableRef.current = next === 'ready'
      }),
    []
  )

  useEffect(() => {
    let mounted = true
    const refresh = (): void => {
      if (changingStatus.current) return
      const requestedAt = ++statusRevision.current
      void window.backend
        .getPortalDnsStatus()
        .then((next) => {
          if (mounted && statusRevision.current === requestedAt) {
            setStatus(next)
            setNow(Date.now())
          }
        })
        .catch(() => {
          if (mounted && statusRevision.current === requestedAt) setStatus(undefined)
        })
    }
    refresh()
    // Evidence ages even when the Helper stops answering. Otherwise the last
    // successful read would make an old Portal result look fresh indefinitely.
    const timer = setInterval(() => {
      setNow(Date.now())
      refresh()
    }, REFRESH_MS)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  const liveObservation = networkAvailable ? observation : undefined
  const ssid = editing?.ssid ?? liveObservation?.ssid
  const dnsOptions = [...new Set(liveObservation?.dhcpDnsServers ?? [])]
  const approvedPoints = parseAccessPoints(accessPoints)
  const validHostname = isPortalHostname(hostname.trim())
  const validAccessPoints = areAccessPointsValid(approvedPoints)
  const canSave = Boolean(
    interfaceId &&
    validHostname &&
    dnsOptions.includes(dnsServer) &&
    ssid &&
    liveObservation?.ssid === ssid &&
    validAccessPoints
  )
  const stale = portalStatusIsStale(status, now)

  function networkError(since: number): string | null {
    if (!networkAvailableRef.current)
      return 'ตัวตรวจเครือข่ายไม่พร้อม กรุณาตรวจ Wi-Fi อีกครั้งก่อนบันทึก'
    if (networkRevision.current !== since)
      return 'ตัวตรวจเครือข่ายเปลี่ยนสถานะ กรุณาตรวจ Wi-Fi อีกครั้งก่อนบันทึก'
    return null
  }

  function discardObservation(reason: string): void {
    setObservation(undefined)
    setEvidence(undefined)
    setMessage(reason)
  }

  async function choose(nextId: string, profile?: PortalDnsProfile): Promise<void> {
    setInterfaceId(nextId)
    setEditing(profile)
    setObservation(undefined)
    setEvidence(undefined)
    setDnsServer(profile?.dnsServer ?? '')
    setHostname(profile?.hostname ?? '')
    setAccessPoints(profile?.accessPoints.join('\n') ?? '')
    setMessage('')
    if (!nextId) return
    setBusy(true)
    const requestedAt = networkRevision.current
    try {
      const next = await window.backend.observePortalDns(nextId)
      const error = networkError(requestedAt)
      if (error) {
        setMessage(error)
        return
      }
      if (profile && next.ssid !== profile.ssid) {
        setMessage('Wi-Fi ปัจจุบันไม่ตรงกับเครือข่ายที่กำลังแก้ไข')
        return
      }
      setObservation(next)
      if (!profile) {
        setAccessPoints(next.accessPoint)
        const offered = [...new Set(next.dhcpDnsServers ?? [])]
        if (offered.length === 1) setDnsServer(offered[0])
      }
      if (!next.dhcpDnsServers?.length) setMessage('ยืนยัน DNS จาก DHCP ของ Wi-Fi นี้ไม่ได้')
    } catch {
      setMessage('อ่าน Wi-Fi ไม่สำเร็จ ตรวจการเชื่อมต่อและสิทธิ์ Location ของ Windows')
    } finally {
      setBusy(false)
    }
  }

  async function check(): Promise<void> {
    if (!liveObservation || !interfaceId) return
    const requestedAt = networkRevision.current
    setChecking(true)
    setEvidence(undefined)
    try {
      const next = await window.backend.inspectPortalDns(interfaceId)
      const error = networkError(requestedAt)
      if (error) setMessage(error)
      else if (
        next.ssid === liveObservation.ssid &&
        next.accessPoint === liveObservation.accessPoint
      ) {
        setEvidence(next)
        setNow(Date.now())
      } else setMessage('Wi-Fi เปลี่ยนระหว่างตรวจ กรุณาเลือกเครือข่ายอีกครั้ง')
    } catch {
      setMessage('ยังยืนยันผลตรวจ Portal DNS ไม่ได้')
    } finally {
      setChecking(false)
    }
  }

  async function change(action: () => Promise<string>, resetForm = false): Promise<boolean> {
    if (changingStatus.current) return false
    statusRevision.current++
    changingStatus.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await action()
      setStatus(await window.backend.getPortalDnsStatus())
      setNow(Date.now())
      if (result === 'OK' && resetForm) await choose('')
      setMessage(portalActionText(result))
      return result === 'OK'
    } catch {
      setStatus(undefined)
      setMessage('ยังตรวจสถานะ Portal DNS หลังส่งคำสั่งไม่ได้ กรุณาตรวจอีกครั้ง')
      return false
    } finally {
      // A poll started before or during a command cannot replace its readback.
      statusRevision.current++
      changingStatus.current = false
      setBusy(false)
    }
  }

  async function save(): Promise<boolean> {
    if (!canSave || !ssid || !liveObservation) return false
    const observed = liveObservation
    const requestedAt = networkRevision.current
    setBusy(true)
    setMessage('')
    try {
      // Read the Wi-Fi again so a rule is never saved for a network that has changed.
      const latest = await window.backend.observePortalDns(interfaceId)
      const error = networkError(requestedAt)
      if (error) {
        discardObservation(error)
        return false
      }
      if (
        latest.ssid !== observed.ssid ||
        latest.accessPoint.toLowerCase() !== observed.accessPoint.toLowerCase() ||
        !latest.dhcpDnsServers?.includes(dnsServer)
      ) {
        discardObservation('Wi-Fi หรือ DNS จาก DHCP เปลี่ยนก่อนบันทึก กรุณาเลือกเครือข่ายอีกครั้ง')
        return false
      }
    } catch {
      discardObservation('อ่าน Wi-Fi ก่อนบันทึกไม่ได้ กรุณาเลือกเครือข่ายอีกครั้ง')
      return false
    } finally {
      setBusy(false)
    }
    return change(
      () =>
        window.backend.configurePortalDns({
          interfaceId,
          ssid,
          dnsServer,
          hostname: hostname.trim(),
          accessPoints: approvedPoints
        }),
      true
    )
  }

  return {
    status,
    stale,
    needsRecovery:
      stale || Boolean(status?.phase.startsWith('recovery')) || status?.phase === 'error',
    now,
    busy,
    checking,
    message,
    interfaceId,
    editing,
    observation: liveObservation,
    evidence:
      networkAvailable && evidence && !healthIsStale(evidence, now, EVIDENCE_MAX_AGE_MS)
        ? evidence
        : undefined,
    ssid,
    dnsOptions,
    hostname,
    setHostname,
    dnsServer,
    setDnsServer,
    accessPoints,
    setAccessPoints,
    validHostname,
    validAccessPoints,
    canSave,
    choose,
    check,
    save,
    remove: (profile) => change(() => window.backend.deletePortalDns(profile), true),
    enable: () => change(() => window.backend.enablePortalDns()),
    disable: () => change(() => window.backend.disablePortalDns()),
    recover: () => change(() => window.backend.recoverPortalDns())
  }
}
