import { useEffect, useState, type FormEvent, type JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import type {
  PortalDnsObservation,
  PortalDnsProfile,
  PortalDnsStatus
} from '../../../shared/portal-dns'
import { Button } from './ui/button'
import { portalProblemText } from '../../../shared/portal-dns'
import { Card } from './ui/card'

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

export function PortalDnsPanel({ adapters }: { adapters: NetworkInterface[] }): JSX.Element {
  const [status, setStatus] = useState<PortalDnsStatus>()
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
  const wifi = adapters.filter(
    (item) => item.isPhysical && item.type === 'wifi' && item.status === 'connected'
  )
  const ssid = editing?.ssid ?? observation?.ssid
  const dnsOptions = [
    ...new Set([...(editing ? [editing.dnsServer] : []), ...(observation?.dhcpDnsServers ?? [])])
  ]
  const approvedPoints = accessPoints.trim().split(/\s+/).filter(Boolean)
  const validPoints =
    approvedPoints.length > 0 &&
    approvedPoints.length <= 16 &&
    approvedPoints.every((ap) => /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(ap)) &&
    new Set(approvedPoints.map((ap) => ap.toLowerCase())).size === approvedPoints.length
  const canConfigure = Boolean(
    id && hostname.trim() && dnsOptions.includes(dns) && ssid && validPoints
  )

  useEffect(() => {
    if (!window.backend?.getPortalDnsStatus) return
    let mounted = true
    const refresh = (): void => {
      void window.backend
        .getPortalDnsStatus()
        .then((next) => {
          if (mounted) {
            setStatus(next)
            setCheckedAt(Date.now())
          }
        })
        .catch(() => {
          if (mounted) setStatus(undefined)
        })
    }
    refresh()
    const timer = setInterval(refresh, 10000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  async function choose(nextId: string, profile?: PortalDnsProfile): Promise<void> {
    setId(nextId)
    setEditing(profile)
    setObservation(undefined)
    setDns(profile?.dnsServer ?? '')
    setHostname(profile?.hostname ?? '')
    setAccessPoints(profile?.accessPoints.join('\n') ?? '')
    setMessage('')
    if (!nextId) return
    setBusy(true)
    try {
      const next = await window.backend.observePortalDns(nextId)
      if (profile && next.ssid !== profile.ssid) return
      setObservation(next)
      if (!profile) setAccessPoints(next.accessPoint)
      if (!next.dhcpDnsServers?.length) setMessage('ยืนยัน DNS จาก DHCP ของ Wi-Fi นี้ไม่ได้')
    } catch {
      setMessage('อ่าน Wi-Fi ไม่สำเร็จ ตรวจการเชื่อมต่อและสิทธิ์ Location ของ Windows')
    } finally {
      setBusy(false)
    }
  }

  async function change(action: () => Promise<string>, reset = false): Promise<void> {
    setBusy(true)
    setMessage('')
    try {
      const result = await action()
      setMessage(
        result === 'OK' ? 'บันทึกแล้ว' : (ACTION_TEXT[result] ?? 'เปลี่ยนการตั้งค่าไม่สำเร็จ')
      )
      setStatus(await window.backend.getPortalDnsStatus())
      if (result === 'OK') {
        setRemoving(undefined)
        if (reset) await choose('')
        setMessage('บันทึกแล้ว')
      }
    } catch {
      setMessage('ตรวจข้อมูลและลองใหม่อีกครั้ง')
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (!canConfigure || !ssid) return
    void change(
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
  }

  const stale =
    status?.enabled && typeof status.checkedAt === 'number' && checkedAt - status.checkedAt > 150000

  return (
    <Card className="route-confirm">
      <h3>Portal DNS</h3>
      <p role="status">
        {stale
          ? 'ตัวจัดการยังไม่ส่งสถานะล่าสุด อาจมีกฎค้าง'
          : status
            ? (PHASE_TEXT[status.phase] ?? 'ไม่ทราบสถานะ')
            : 'อ่านสถานะไม่ได้'}
      </p>
      {!!status?.profiles?.length && (
        <ul className="grid gap-2" aria-label="เครือข่าย Portal DNS ที่บันทึกไว้">
          {status.profiles.map((profile) => (
            <li key={JSON.stringify([profile.interfaceId, profile.ssid])}>
              <p>
                {profile.ssid} · {profile.hostname} · {profile.dnsServer}
              </p>
              <p>
                {PHASE_TEXT[profile.phase] ?? 'ไม่ทราบสถานะ'} · {profile.accessPoints.length} AP
              </p>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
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
            onClick={() => void change(() => window.backend.deletePortalDns(removing), true)}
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
      {(stale || status?.phase.startsWith('recovery') || status?.phase === 'error') && (
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => void change(() => window.backend.recoverPortalDns())}
        >
          ลองกู้ Portal DNS (UAC)
        </Button>
      )}
      {!!status?.history?.length && (
        <details>
          <summary>ประวัติปัญหา Portal DNS</summary>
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
        </details>
      )}
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="grid gap-2">
          {editing ? (
            <p>แก้ไข {editing.ssid}</p>
          ) : (
            <label>
              Wi-Fi{' '}
              <select value={id} onChange={(event) => void choose(event.target.value)}>
                <option value="">เลือกการ์ด Wi-Fi</option>
                {wifi.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {observation && (
            <p>
              SSID {observation.ssid} · AP {observation.accessPoint}
            </p>
          )}
          {ssid && (
            <label>
              AP ที่อนุญาต (หนึ่ง MAC address ต่อบรรทัด)
              <textarea
                rows={3}
                maxLength={288}
                value={accessPoints}
                onChange={(event) => setAccessPoints(event.target.value)}
              />
            </label>
          )}
          <label>
            ชื่อ Portal{' '}
            <input
              type="text"
              required
              value={hostname}
              maxLength={253}
              onChange={(event) => setHostname(event.target.value)}
            />
          </label>
          <label>
            DNS จาก DHCP{' '}
            <select required value={dns} onChange={(event) => setDns(event.target.value)}>
              <option value="">เลือก DNS</option>
              {dnsOptions.map((server) => (
                <option key={server} value={server}>
                  {server}
                </option>
              ))}
            </select>
          </label>
          <div className="route-confirm-actions">
            <Button type="submit" disabled={!canConfigure}>
              {editing ? 'บันทึกเครือข่าย (UAC)' : 'เพิ่มเครือข่าย (UAC)'}
            </Button>
            {editing && (
              <Button type="button" variant="secondary" onClick={() => void choose('')}>
                ยกเลิกแก้ไข
              </Button>
            )}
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
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
    </Card>
  )
}
