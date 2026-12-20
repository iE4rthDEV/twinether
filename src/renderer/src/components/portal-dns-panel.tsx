import { FieldSet } from './ui/field'
import { Alert } from './ui/alert'
import { Textarea } from './ui/textarea'
import { Input } from './ui/input'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible'
import { Label } from './ui/label'
import { Select, SelectOption } from './ui/select'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type JSX,
  type ReactNode
} from 'react'
import type { InternetHealth, NetworkInterface } from '../../../shared/backend'
import type {
  PortalDnsObservation,
  PortalDnsEvidence,
  PortalDnsProfile,
  PortalDnsStatus
} from '../../../shared/portal-dns'
import { Button } from './ui/button'
import { portalProblemText } from '../../../shared/portal-dns'
import { Card } from './ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { PortalHostsMigration } from './portal-hosts-migration'
import { healthIsStale, INTERNET_MAX_AGE_MS } from '../lib/health-freshness'

function currentWallTime(): number {
  return Date.now()
}

const PHASE_TEXT: Record<string, string> = {
  off: 'ปิด',
  active: 'พบกฎ DNS ของ TwinEther',
  'network-not-eligible': 'พักกฎ DNS เพราะยืนยันเครือข่ายที่อนุญาตไม่ได้',
  conflict: 'พักกฎ DNS เพราะพบกฎอื่นชนกัน',
  'hostname-conflict': 'พักกฎ DNS เพราะ Wi-Fi หลายการ์ดใช้ชื่อ Portal เดียวกัน',
  'policy-unavailable': 'ตรวจนโยบาย DNS ไม่สำเร็จ',
  'recovery-conflict': 'กู้กฎ DNS ไม่ได้ เพราะยืนยันเจ้าของกฎไม่ได้',
  'recovery-required': 'กฎ DNS อาจค้าง ต้องตรวจการกู้คืน',
  error: 'ตัวจัดการ Portal DNS ทำงานไม่สำเร็จ'
}

const ACTION_TEXT: Record<string, string> = {
  PROTECTED_INSTALL_REQUIRED: 'ต้องเปิด TwinEther จากตัวติดตั้งใน Program Files',
  UAC_CANCELLED: 'ยกเลิกการขอสิทธิ์แล้ว',
  UAC_TIMEOUT: 'หมดเวลารอการขอสิทธิ์',
  PORTAL_BUSY: 'กำลังเปลี่ยนการตั้งค่า Portal DNS',
  PORTAL_CHANGE_FAILED: 'เปลี่ยนการตั้งค่า Portal DNS ไม่สำเร็จ ตรวจสถานะด้านบน'
}

export function PortalDnsPanel({
  adapters,
  internet,
  networkAvailable,
  expanded,
  onToggle,
  diagnostic
}: {
  adapters: NetworkInterface[]
  internet: Record<string, InternetHealth>
  networkAvailable: boolean
  expanded: boolean
  onToggle: () => void
  diagnostic?: ReactNode
}): JSX.Element {
  const [status, setStatus] = useState<PortalDnsStatus>()
  const statusRevision = useRef(0)
  const networkAvailableRef = useRef(networkAvailable)
  const networkRevision = useRef(0)
  const changingStatus = useRef(false)
  const [checkedAt, setCheckedAt] = useState(0)
  const [id, setId] = useState('')
  const [observation, setObservation] = useState<PortalDnsObservation>()
  const [hostname, setHostname] = useState('')
  const [dns, setDns] = useState('')
  const [accessPoints, setAccessPoints] = useState('')
  const [editing, setEditing] = useState<PortalDnsProfile>()
  const [removing, setRemoving] = useState<PortalDnsProfile>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [evidence, setEvidence] = useState<PortalDnsEvidence>()
  const [checking, setChecking] = useState(false)
  const [choiceMade, setChoiceMade] = useState(false)
  const [configurationOpen, setConfigurationOpen] = useState(false)
  const [profilesOpen, setProfilesOpen] = useState(false)
  const [hostsInfo, setHostsInfo] = useState<{ state: string; candidate?: string }>()
  const [hostsBusy, setHostsBusy] = useState(false)
  const dialogTitle = useRef<HTMLHeadingElement>(null)
  const wifi = adapters.filter(
    (item) => item.isPhysical && item.type === 'wifi' && item.status === 'connected'
  )
  const liveObservation = networkAvailable ? observation : undefined
  const ssid = editing?.ssid ?? liveObservation?.ssid
  const dnsOptions = [...new Set(liveObservation?.dhcpDnsServers ?? [])]
  const approvedPoints = accessPoints.trim().split(/\s+/).filter(Boolean)
  const validPoints =
    approvedPoints.length > 0 &&
    approvedPoints.length <= 16 &&
    approvedPoints.every((ap) => /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(ap)) &&
    new Set(approvedPoints.map((ap) => ap.toLowerCase())).size === approvedPoints.length
  const cleanHostname = hostname.trim()
  const validHostname =
    cleanHostname.length > 0 &&
    cleanHostname.length <= 253 &&
    cleanHostname.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  const canConfigure = Boolean(
    networkAvailable &&
    id &&
    validHostname &&
    dnsOptions.includes(dns) &&
    ssid &&
    liveObservation?.ssid === ssid &&
    validPoints
  )

  useEffect(() => {
    if (expanded || !window.backend.getPortalHostsStatus) return
    let mounted = true
    let revision = 0
    const read = (): void => {
      const request = ++revision
      void window.backend
        .getPortalHostsStatus()
        .then((value) => {
          if (mounted && request === revision) setHostsInfo(value)
        })
        .catch(() => {
          if (mounted && request === revision) setHostsInfo({ state: 'unavailable' })
        })
    }
    read()
    const timer = setInterval(read, 15000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [expanded])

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
          setChoiceMade(false)
          setId('')
          setMessage('Agent เปลี่ยนสถานะ กรุณาเลือก Wi-Fi และตรวจใหม่')
        }
        networkAvailableRef.current = next === 'ready'
      }),
    []
  )

  function networkError(since: number): string | null {
    if (!networkAvailableRef.current) return 'Agent ไม่พร้อม กรุณาตรวจ Wi-Fi อีกครั้งก่อนบันทึก'
    if (networkRevision.current !== since)
      return 'Agent เปลี่ยนสถานะ กรุณาตรวจ Wi-Fi อีกครั้งก่อนบันทึก'
    return null
  }

  useEffect(() => {
    if (!window.backend?.getPortalDnsStatus) return
    let mounted = true
    const refresh = (): void => {
      if (changingStatus.current) return
      const requestedAt = ++statusRevision.current
      void window.backend
        .getPortalDnsStatus()
        .then((next) => {
          if (mounted && statusRevision.current === requestedAt) {
            setStatus(next)
            setCheckedAt(Date.now())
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
      setCheckedAt(Date.now())
      refresh()
    }, 10000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  async function choose(nextId: string, profile?: PortalDnsProfile): Promise<void> {
    setId(nextId)
    setEditing(profile)
    setConfigurationOpen(Boolean(profile))
    setObservation(undefined)
    setEvidence(undefined)
    setChoiceMade(false)
    setDns(profile?.dnsServer ?? '')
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
        const offeredDns = [...new Set(next.dhcpDnsServers ?? [])]
        if (offeredDns.length === 1) setDns(offeredDns[0])
      }
      if (!next.dhcpDnsServers?.length) setMessage('ยืนยัน DNS จาก DHCP ของ Wi-Fi นี้ไม่ได้')
    } catch {
      setMessage('อ่าน Wi-Fi ไม่สำเร็จ ตรวจการเชื่อมต่อและสิทธิ์ Location ของ Windows')
    } finally {
      setBusy(false)
    }
  }

  async function change(action: () => Promise<string>, reset = false): Promise<void> {
    statusRevision.current++
    changingStatus.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await action()
      setMessage(
        result === 'OK' ? 'บันทึกแล้ว' : (ACTION_TEXT[result] ?? 'เปลี่ยนการตั้งค่าไม่สำเร็จ')
      )
      setStatus(await window.backend.getPortalDnsStatus())
      setCheckedAt(currentWallTime())
      if (result === 'OK') {
        setRemoving(undefined)
        if (reset) {
          await choose('')
          setProfilesOpen(true)
        }
        setMessage('บันทึกแล้ว')
      }
    } catch {
      setStatus(undefined)
      setMessage('ยังตรวจสถานะ Portal DNS หลังส่งคำสั่งไม่ได้ กรุณาตรวจอีกครั้ง')
    } finally {
      // A poll started before or during a command cannot replace its readback.
      statusRevision.current++
      changingStatus.current = false
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!canConfigure || !ssid || !observation) return
    const observed = observation
    const requestedAt = networkRevision.current
    setBusy(true)
    setMessage('')
    void (async () => {
      try {
        const latest = await window.backend.observePortalDns(id)
        const error = networkError(requestedAt)
        if (error) {
          setObservation(undefined)
          setEvidence(undefined)
          setMessage(error)
          return
        }
        if (
          latest.ssid !== observed.ssid ||
          latest.accessPoint.toLowerCase() !== observed.accessPoint.toLowerCase() ||
          !latest.dhcpDnsServers?.includes(dns)
        ) {
          setObservation(undefined)
          setEvidence(undefined)
          setMessage('Wi-Fi หรือ DNS จาก DHCP เปลี่ยนก่อนบันทึก กรุณาเลือกเครือข่ายอีกครั้ง')
          return
        }
        await change(
          () =>
            window.backend.configurePortalDns({
              interfaceId: id,
              ssid,
              dnsServer: dns,
              hostname: hostname.trim(),
              accessPoints: approvedPoints
            }),
          true
        )
      } catch {
        setObservation(undefined)
        setEvidence(undefined)
        setMessage('อ่าน Wi-Fi ก่อนบันทึกไม่ได้ กรุณาเลือกเครือข่ายอีกครั้ง')
      } finally {
        setBusy(false)
      }
    })()
  }

  async function checkPortal(): Promise<void> {
    if (!observation || !id) return
    const requestedAt = networkRevision.current
    setChecking(true)
    setEvidence(undefined)
    setChoiceMade(false)
    try {
      const next = await window.backend.inspectPortalDns(id)
      const error = networkError(requestedAt)
      if (error) {
        setMessage(error)
        return
      }
      if (next.ssid === observation.ssid && next.accessPoint === observation.accessPoint) {
        setEvidence(next)
        setCheckedAt(currentWallTime())
      } else {
        setMessage('Wi-Fi เปลี่ยนระหว่างตรวจ กรุณาเลือกเครือข่ายอีกครั้ง')
      }
    } catch {
      setMessage('ยังยืนยันผลตรวจ Portal DNS ไม่ได้')
    } finally {
      setChecking(false)
    }
  }

  const stale = Boolean(
    status?.enabled &&
    (typeof status.checkedAt !== 'number' ||
      !Number.isFinite(status.checkedAt) ||
      status.checkedAt > checkedAt + 2000 ||
      checkedAt - status.checkedAt > 150000)
  )
  const current =
    networkAvailable && evidence && !healthIsStale(evidence, checkedAt, 60000)
      ? evidence
      : undefined
  const suggestion = choiceMade ? null : current?.suggestedHostname
  const selectedProfile = status?.profiles?.find(
    (profile) => profile.interfaceId === id && profile.ssid === ssid
  )
  const internetSample = liveObservation ? internet[id] : undefined
  const recentInternet =
    internetSample && !healthIsStale(internetSample, checkedAt, INTERNET_MAX_AGE_MS)
      ? internetSample
      : undefined
  const evidenceRows = [
    {
      label: 'กฎ DNS',
      result:
        !status || stale
          ? 'ยังยืนยันไม่ได้'
          : selectedProfile
            ? (PHASE_TEXT[selectedProfile.phase] ?? 'ยังยืนยันไม่ได้')
            : 'ยังไม่ได้ตั้งค่ากฎสำหรับ Wi-Fi นี้'
    },
    {
      label: 'ค้นหาชื่อเว็บล็อกอิน',
      result:
        current?.dns === 'resolved'
          ? `พบที่อยู่ของ ${current.checkedHostname}`
          : current?.dns === 'no_ipv4_answer'
            ? `ไม่พบที่อยู่ IPv4 ของ ${current.checkedHostname}`
            : selectedProfile
              ? 'ยังยืนยันไม่ได้'
              : 'บันทึกชื่อเว็บล็อกอินก่อนตรวจ'
    },
    {
      label: 'หน้าล็อกอิน',
      result:
        current?.portal === 'login_required'
          ? 'ตรวจพบสัญญาณว่าต้องล็อกอิน'
          : current?.portal === 'not_detected'
            ? 'ไม่พบหน้าล็อกอินจากการตรวจครั้งนี้'
            : 'ยังยืนยันไม่ได้'
    },
    {
      label: 'อินเทอร์เน็ตผ่าน Wi-Fi',
      result:
        recentInternet?.status === 'ok'
          ? 'ปลายทางตรวจตอบสำเร็จ'
          : recentInternet?.classification === 'network_failure'
            ? 'ติดต่อปลายทางตรวจไม่สำเร็จ'
            : 'เริ่มติดตาม Wi-Fi เพื่อดูผลตรวจ'
    }
  ]
  const needsRecovery = stale || status?.phase.startsWith('recovery') || status?.phase === 'error'
  const hasRuleConflict = status?.phase === 'conflict' || status?.phase === 'hostname-conflict'
  const connectionText = !networkAvailable
    ? 'ยังตรวจ Wi-Fi ไม่ได้'
    : !liveObservation
      ? 'เลือก Wi-Fi ก่อน'
      : checking
        ? 'กำลังตรวจ…'
        : current?.portal === 'login_required'
          ? 'Wi-Fi นี้ต้องล็อกอิน'
          : current?.portal === 'not_detected'
            ? 'ไม่พบหน้าล็อกอินจากการตรวจ'
            : current
              ? 'ยังสรุปผลไม่ได้'
              : 'พร้อมตรวจ'

  return (
    <Card className="prototype-card px-[22px] py-[21px]">
      <h2 className="text-base font-bold">Portal DNS</h2>
      <p className="my-3 text-sm text-[var(--ink-3)]">เช็ก Wi-Fi ที่ต้องเปิดหน้าเข้าสู่ระบบ</p>
      <p role="status">
        กฎ DNS:{' '}
        {stale
          ? 'ตัวจัดการยังไม่ส่งสถานะล่าสุด อาจมีกฎค้าง'
          : status
            ? (PHASE_TEXT[status.phase] ?? 'ไม่ทราบสถานะ')
            : 'อ่านสถานะไม่ได้'}
      </p>
      {hostsInfo && hostsInfo.state !== 'missing' && (
        <p role="status" className="my-3 rounded-lg bg-[var(--tint)] p-3 text-sm">
          Hosts migration:{' '}
          {(
            {
              candidate: 'พบรายการที่เกี่ยวข้อง',
              preparing: 'กำลังเตรียมการ',
              'awaiting-login': 'รอผลล็อกอินภายใน 15 นาที',
              'rolled-back': 'คืนรายการเดิมแล้ว',
              'rollback-failed': 'คืนรายการไม่สำเร็จ ต้องตรวจไฟล์ hosts',
              conflict: 'รายการขัดแย้ง',
              completed: 'ย้ายรายการเสร็จแล้ว',
              unavailable: 'อ่านสถานะไม่ได้'
            } as Record<string, string>
          )[hostsInfo.state] ?? 'ยังตรวจไม่ได้'}
        </p>
      )}
      <Button
        id="portal-preview"
        variant="secondary"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls="portal-dns-details"
      >
        {expanded ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียด →'}
      </Button>
      <Dialog
        open={expanded}
        onOpenChange={(open) => {
          if (open !== expanded && !hostsBusy) onToggle()
        }}
      >
        <DialogContent
          id="portal-dns-details"
          showClose={!hostsBusy}
          className="space-y-3"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            dialogTitle.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            document.getElementById('portal-preview')?.focus()
          }}
        >
          <DialogTitle
            ref={dialogTitle}
            tabIndex={-1}
            className="pr-10 text-xl font-bold focus-visible:outline-none"
          >
            Portal DNS
          </DialogTitle>
          <DialogDescription className="muted text-sm">
            เช็กว่า Wi-Fi เข้าเน็ตได้หรือยังต้องล็อกอิน
          </DialogDescription>
          {(needsRecovery || hasRuleConflict) && (
            <Alert className="space-y-2 rounded-lg bg-[var(--raised)] p-3 text-sm">
              <p>
                {stale
                  ? 'ยังไม่ได้รับสถานะล่าสุด อาจมีกฎค้าง'
                  : PHASE_TEXT[status?.phase ?? 'error']}
              </p>
              {needsRecovery && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy || checking || hostsBusy}
                  onClick={() => void change(() => window.backend.recoverPortalDns())}
                >
                  ลองกู้ Portal DNS (UAC)
                </Button>
              )}
            </Alert>
          )}

          <PortalHostsMigration
            status={status}
            disabled={busy || checking}
            canStart={networkAvailable && status?.enabled === true && !stale}
            onStatusChange={setHostsInfo}
            onBusyChange={setHostsBusy}
          />

          {message && (
            <p role="status" className="rounded-lg bg-[var(--raised)] p-3 text-sm">
              {message}
            </p>
          )}
          <ol className="m-0 grid list-none gap-3 p-0" aria-label="ขั้นตอนตรวจ Wi-Fi">
            <li>
              <Card className="space-y-2 p-4">
                <h3 className="font-bold">1. เลือก Wi-Fi</h3>
                {editing ? (
                  <p className="text-sm font-semibold">{editing.ssid}</p>
                ) : (
                  <Label className="grid max-w-sm gap-1 text-sm">
                    Wi-Fi{' '}
                    <Select
                      value={id}
                      disabled={busy || checking || hostsBusy || !networkAvailable}
                      onValueChange={(next) => void choose(next)}
                    >
                      <SelectOption value="">เลือกการ์ด Wi-Fi</SelectOption>
                      {wifi.map((item) => (
                        <SelectOption key={item.id} value={item.id}>
                          {item.name}
                        </SelectOption>
                      ))}
                    </Select>
                  </Label>
                )}

                {liveObservation && (
                  <p className="text-sm">
                    เครือข่าย: <strong>{liveObservation.ssid}</strong>
                  </p>
                )}
                {!liveObservation && id && networkAvailable && !busy && !checking && !hostsBusy && (
                  <Button variant="secondary" onClick={() => void choose(id, editing)}>
                    อ่าน Wi-Fi อีกครั้ง
                  </Button>
                )}
              </Card>
            </li>
            <li>
              <Card className="space-y-2 p-4">
                <h3 className="font-bold">2. ตรวจการเชื่อมต่อ</h3>
                <p role="status" className="text-sm font-semibold">
                  {connectionText}
                </p>
                {current?.portal === 'login_required' && (
                  <p className="muted text-sm">ล็อกอินผ่านเบราว์เซอร์ แล้วกลับมากดตรวจอีกครั้ง</p>
                )}
                <Button
                  disabled={!liveObservation || busy || checking || hostsBusy}
                  onClick={() => void checkPortal()}
                >
                  {checking ? 'กำลังตรวจ Wi-Fi…' : 'ตรวจการเชื่อมต่อ'}
                </Button>
                {suggestion && (
                  <div
                    role="group"
                    aria-label="ชื่อเว็บล็อกอินที่พบ"
                    className="space-y-3 rounded-lg bg-[var(--raised)] p-4 text-sm"
                  >
                    <p className="[overflow-wrap:anywhere]">
                      พบชื่อเว็บล็อกอิน: <strong>{suggestion}</strong>
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setConfigurationOpen(true)
                          setHostname(suggestion)
                          setChoiceMade(true)
                        }}
                      >
                        ใช้ชื่อที่เสนอ
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setChoiceMade(true)}>
                        ไม่ใช้ชื่อที่เสนอ
                      </Button>
                    </div>
                  </div>
                )}

                <Collapsible aria-label="ผลตรวจ Portal DNS">
                  <CollapsibleTrigger className="text-sm">ดูผลตรวจแบบละเอียด</CollapsibleTrigger>
                  <CollapsibleContent className="mt-3 space-y-3">
                    {diagnostic}
                    {liveObservation && (
                      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-3)]">
                        <span className="[overflow-wrap:anywhere]">
                          Wi-Fi: {liveObservation.ssid}
                        </span>
                        <span>
                          จุดเชื่อมต่อ:{' '}
                          <span className="font-mono">{liveObservation.accessPoint}</span>
                        </span>
                      </p>
                    )}
                    <dl className="divide-y divide-[var(--line)] rounded-lg border border-[var(--line)] text-sm">
                      {evidenceRows.map(({ label, result }) => (
                        <div
                          key={label}
                          className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)]"
                        >
                          <dt className="font-semibold">{label}</dt>
                          <dd className="m-0 text-[var(--ink-2)] [overflow-wrap:anywhere]">
                            {result}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <p className="muted text-xs">
                      ถ้าผลในเบราว์เซอร์ต่างจากแอป ให้ตรวจการตั้งค่า Secure DNS ในเบราว์เซอร์
                    </p>
                  </CollapsibleContent>
                </Collapsible>
              </Card>
            </li>
            <li>
              <Card className="space-y-2 p-4">
                <h3 className="font-bold">3. ตั้งค่าเมื่อจำเป็น</h3>
                <Collapsible open={configurationOpen} onOpenChange={setConfigurationOpen}>
                  <CollapsibleTrigger
                    disabled={!liveObservation || busy || checking || hostsBusy}
                    className="text-sm"
                  >
                    {editing ? 'แก้ค่าของ Wi-Fi นี้' : 'ตั้งค่า Wi-Fi นี้'}
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-3">
                    <form onSubmit={submit}>
                      <FieldSet disabled={busy || checking || hostsBusy} className="grid gap-3">
                        <Label className="grid gap-1 text-sm">
                          ชื่อเว็บล็อกอิน{' '}
                          <Input
                            type="text"
                            required
                            value={hostname}
                            placeholder="login.example.net"
                            maxLength={253}
                            onChange={(event) => setHostname(event.target.value)}
                          />
                        </Label>
                        {hostname.trim() && !validHostname && (
                          <Alert>กรอกเฉพาะชื่อเว็บ เช่น login.example.net</Alert>
                        )}
                        <Label className="grid gap-1 text-sm">
                          DNS ที่ Wi-Fi ให้มา{' '}
                          <Select
                            required
                            placeholder="เลือก DNS"
                            disabled={busy || checking}
                            value={dns}
                            onValueChange={setDns}
                          >
                            {dns && !dnsOptions.includes(dns) && (
                              <SelectOption value={dns} disabled>
                                Wi-Fi นี้ไม่ได้ให้ DNS ที่เคยเลือก
                              </SelectOption>
                            )}
                            {dnsOptions.map((server) => (
                              <SelectOption key={server} value={server}>
                                {server}
                              </SelectOption>
                            ))}
                          </Select>
                        </Label>

                        <Collapsible>
                          <CollapsibleTrigger className="text-sm">
                            จุดเชื่อมต่อที่อนุญาต
                          </CollapsibleTrigger>
                          <CollapsibleContent className="mt-2">
                            {' '}
                            {ssid && (
                              <Label className="grid gap-1 text-sm">
                                AP ที่อนุญาต (หนึ่ง MAC address ต่อบรรทัด)
                                <Textarea
                                  rows={3}
                                  maxLength={288}
                                  value={accessPoints}
                                  onChange={(event) => setAccessPoints(event.target.value)}
                                />
                              </Label>
                            )}
                            {ssid && accessPoints.trim() && !validPoints && (
                              <Alert>
                                AP ต้องเป็น MAC address ที่ถูกต้อง ไม่ซ้ำ และมีไม่เกิน 16 รายการ
                              </Alert>
                            )}
                          </CollapsibleContent>
                        </Collapsible>
                        <div className="flex flex-wrap gap-2.5">
                          <Button type="submit" disabled={!canConfigure}>
                            {editing ? 'บันทึกเครือข่าย (UAC)' : 'เพิ่มเครือข่าย (UAC)'}
                          </Button>
                          {editing && (
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => void choose('')}
                            >
                              ยกเลิกแก้ไข
                            </Button>
                          )}
                        </div>
                      </FieldSet>
                    </form>
                  </CollapsibleContent>
                </Collapsible>
              </Card>
            </li>
          </ol>
          {(!!status?.profiles?.length || status?.enabled || needsRecovery) && (
            <Collapsible open={profilesOpen} onOpenChange={setProfilesOpen}>
              <CollapsibleTrigger className="text-sm font-semibold">
                จัดการเครือข่ายที่บันทึกไว้
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-3 space-y-3">
                {!!status?.profiles?.length && (
                  <ul className="grid gap-2" aria-label="เครือข่าย Portal DNS ที่บันทึกไว้">
                    {status.profiles.map((profile) => (
                      <li key={JSON.stringify([profile.interfaceId, profile.ssid])}>
                        <p>
                          {profile.ssid} · {profile.hostname} · {profile.dnsServer}
                        </p>
                        <p>
                          {PHASE_TEXT[profile.phase] ?? 'ไม่ทราบสถานะ'} ·{' '}
                          {profile.accessPoints.length} AP
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy || !networkAvailable}
                          onClick={() => void choose(profile.interfaceId, profile)}
                        >
                          แก้ไข {profile.ssid}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setRemoving(profile)}
                        >
                          ลบ {profile.ssid}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {removing && (
                  <div role="group" aria-label="ยืนยันลบเครือข่าย">
                    <p>ลบ Portal DNS ของ {removing.ssid}?</p>
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void change(() => window.backend.deletePortalDns(removing), true)
                      }
                    >
                      ลบเครือข่าย (UAC)
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setRemoving(undefined)}
                    >
                      ยกเลิก
                    </Button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {' '}
                  {status?.phase === 'off' && !!status.profiles?.length && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void change(() => window.backend.enablePortalDns())}
                    >
                      เปิด Portal DNS ด้วยค่าเดิม (UAC)
                    </Button>
                  )}
                  {(status?.enabled || status?.phase.startsWith('recovery')) && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void change(() => window.backend.disablePortalDns())}
                    >
                      ปิดและขอสิทธิ์คืนค่า
                    </Button>
                  )}
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}
          {!!status?.history?.length && (
            <Collapsible>
              <CollapsibleTrigger>ประวัติปัญหา Portal DNS</CollapsibleTrigger>
              <CollapsibleContent>
                <ul>
                  {[...status.history].reverse().map((entry, index) => (
                    <li key={`${entry.at}:${index}`}>
                      <time dateTime={new Date(entry.at).toISOString()}>
                        {new Date(entry.at).toLocaleString('th-TH')}
                      </time>
                      {' · '}
                      {entry.ssid ? `${entry.ssid}: ` : ''}
                      {portalProblemText[entry.code] ?? 'พบปัญหา Portal DNS'}
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
