import { useEffect, useState, type FormEvent, type JSX } from 'react'
import type { NetworkInterface } from '../../../shared/backend'
import type { PortalDnsObservation, PortalDnsStatus } from '../../../shared/portal-dns'
import { Button } from './ui/button'
import { Card } from './ui/card'

const PHASE_TEXT: Record<string, string> = {
  off: 'ปิด',
  active: 'พบกฎ DNS ของ TwinEther',
  'network-not-eligible': 'พักกฎ DNS เพราะยืนยันเครือข่ายที่อนุญาตไม่ได้',
  conflict: 'พักกฎ DNS เพราะพบกฎอื่นชนกัน',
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
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const wifi = adapters.filter(
    (item) => item.isPhysical && item.type === 'wifi' && item.status === 'connected'
  )
  const canConfigure = Boolean(
    id && hostname.trim() && dns && observation?.ssid && observation.accessPoint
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

  async function choose(nextId: string): Promise<void> {
    setId(nextId)
    setObservation(undefined)
    setDns('')
    setMessage('')
    if (!nextId) return
    setBusy(true)
    try {
      const next = await window.backend.observePortalDns(nextId)
      setObservation(next)
      if (!next.dhcpDnsServers?.length) setMessage('ยืนยัน DNS จาก DHCP ของ Wi-Fi นี้ไม่ได้')
    } catch {
      setMessage('อ่าน Wi-Fi ไม่สำเร็จ ตรวจการเชื่อมต่อและสิทธิ์ Location ของ Windows')
    } finally {
      setBusy(false)
    }
  }

  async function change(event?: FormEvent<HTMLFormElement>, restore = false): Promise<void> {
    event?.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const result =
        restore && status?.profile
          ? await window.backend.configurePortalDns(status.profile)
          : event && observation
            ? await window.backend.configurePortalDns({
                interfaceId: id,
                hostname: hostname.trim(),
                dnsServer: dns,
                ssid: observation.ssid,
                accessPoint: observation.accessPoint
              })
            : await window.backend.disablePortalDns()
      setMessage(
        result === 'OK' ? 'บันทึกแล้ว' : (ACTION_TEXT[result] ?? 'เปลี่ยนการตั้งค่าไม่สำเร็จ')
      )
      setStatus(await window.backend.getPortalDnsStatus())
    } catch {
      setMessage('ตรวจข้อมูลและลองใหม่อีกครั้ง')
    } finally {
      setBusy(false)
    }
  }

  const stale =
    status?.profile?.enabled &&
    typeof status.checkedAt === 'number' &&
    checkedAt - status.checkedAt > 120000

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
      {status?.profile && (
        <p>
          {status.profile.hostname} · {status.profile.ssid} · {status.profile.dnsServer}
        </p>
      )}
      <form onSubmit={(event) => void change(event)}>
        <fieldset disabled={busy} className="grid gap-2">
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
          {observation && (
            <p>
              SSID {observation.ssid} · AP {observation.accessPoint}
            </p>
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
              {observation?.dhcpDnsServers?.map((server) => (
                <option key={server} value={server}>
                  {server}
                </option>
              ))}
            </select>
          </label>
          <div className="route-confirm-actions">
            <Button type="submit" disabled={!canConfigure}>
              เปิดใช้ Portal DNS (UAC)
            </Button>
            {status?.phase === 'off' && status.profile && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void change(undefined, true)}
              >
                เปิด Portal DNS ด้วยค่าเดิม (UAC)
              </Button>
            )}
            {(status?.profile?.enabled || status?.phase.startsWith('recovery')) && (
              <Button type="button" variant="secondary" onClick={() => void change()}>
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
