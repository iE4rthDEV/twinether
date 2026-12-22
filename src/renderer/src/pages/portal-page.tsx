import { useId, useRef, useState, type JSX } from 'react'
import { portalProblemText, type PortalDnsProfile } from '../../../shared/portal-dns'
import { ConfirmDialog } from '../components/confirm-dialog'
import { PortalHostsPanel } from '../components/portal-hosts-panel'
import { PortalSteps } from '../components/portal-steps'
import { UacNote } from '../components/uac-note'
import { Button } from '../components/ui/button'
import { Disclosure } from '../components/ui/disclosure'
import { Panel, PanelTitle } from '../components/ui/panel'
import { usePortalDns } from '../hooks/use-portal-dns'
import { usePortalHosts } from '../hooks/use-portal-hosts'
import { useWorkspace } from '../hooks/workspace-context'
import { healthIsStale, INTERNET_MAX_AGE_MS } from '../lib/health-freshness'
import { internetResult } from '../lib/health-tone'
import { PORTAL_PHASE_TEXT } from '../lib/portal-dns'

export function PortalPage({
  backendReady,
  onLockNavigation
}: {
  backendReady: boolean
  /** Leaving during a hosts command would hide its result, so the app blocks it. */
  onLockNavigation: (locked: boolean) => void
}): JSX.Element {
  const statusId = useId()
  const savedId = useId()
  const savedRef = useRef<HTMLHeadingElement>(null)
  const removeRef = useRef<HTMLElement | null>(null)
  const { adapters, monitor, internetHealth } = useWorkspace()
  const portal = usePortalDns(backendReady)
  const { status, stale } = portal
  const portalBusy = portal.busy || portal.checking
  const canStartHosts = backendReady && status?.enabled === true && !stale
  const hosts = usePortalHosts({
    status,
    canStart: canStartHosts,
    disabled: portalBusy,
    onBusyChange: onLockNavigation
  })
  const [configuring, setConfiguring] = useState(false)
  const [removing, setRemoving] = useState<PortalDnsProfile>()
  const locked = portalBusy || hosts.busy

  const wifi = backendReady
    ? adapters.filter(
        (adapter) => adapter.isPhysical && adapter.type === 'wifi' && adapter.status === 'connected'
      )
    : []
  const sample = internetHealth[portal.interfaceId]
  const internet = internetResult({
    health: sample,
    active: portal.observation !== undefined && monitor.monitoredIds.includes(portal.interfaceId),
    stale: healthIsStale(sample, portal.now, INTERNET_MAX_AGE_MS)
  })
  const conflict = status?.phase === 'conflict' || status?.phase === 'hostname-conflict'
  const urgent = portal.needsRecovery || conflict

  return (
    <>
      <p className="text-ink-2">Portal DNS: ตรวจว่า Wi-Fi เข้าเน็ตได้ หรือยังต้องล็อกอินก่อน</p>
      {portal.message && (
        <p
          role="status"
          className="sticky top-4 z-10 rounded-panel border border-control-line bg-surface p-3 shadow-md"
        >
          {portal.message}
        </p>
      )}

      <Panel aria-labelledby={statusId} className={urgent ? 'border-danger' : undefined}>
        <PanelTitle id={statusId}>สถานะกฎ DNS</PanelTitle>
        <p role={urgent ? 'alert' : 'status'}>
          {stale
            ? 'ตัวจัดการยังไม่ส่งสถานะล่าสุด อาจมีกฎค้าง'
            : status
              ? (PORTAL_PHASE_TEXT[status.phase] ?? 'ไม่ทราบสถานะ')
              : 'อ่านสถานะไม่ได้'}
        </p>
        {portal.needsRecovery && (
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={locked} onClick={() => void portal.recover()}>
              ลองกู้ Portal DNS
            </Button>
            <UacNote />
          </div>
        )}
      </Panel>

      <PortalHostsPanel hosts={hosts} canStart={canStartHosts} disabled={portalBusy} />

      <PortalSteps
        portal={portal}
        adapters={wifi}
        networkAvailable={backendReady}
        locked={locked}
        internet={internet}
        configuring={configuring}
        onConfiguringChange={setConfiguring}
        onSaved={() => {
          setConfiguring(false)
          savedRef.current?.focus()
        }}
      />

      <Panel aria-labelledby={savedId}>
        <PanelTitle id={savedId} ref={savedRef}>
          เครือข่ายที่บันทึกไว้
        </PanelTitle>
        {status?.profiles?.length ? (
          <ul aria-labelledby={savedId} className="divide-y divide-line">
            {status.profiles.map((profile) => (
              <li
                key={JSON.stringify([profile.interfaceId, profile.ssid])}
                className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
                  <p>
                    <strong>{profile.ssid}</strong> · {profile.hostname} · {profile.dnsServer}
                  </p>
                  <p className="text-ink-2">
                    {stale
                      ? 'ยังยืนยันสถานะไม่ได้'
                      : (PORTAL_PHASE_TEXT[profile.phase] ?? 'ไม่ทราบสถานะ')}{' '}
                    · {profile.accessPoints.length} AP
                  </p>
                </div>
                <Button
                  aria-label={`แก้ไข ${profile.ssid}`}
                  disabled={locked || !backendReady}
                  onClick={() => {
                    setConfiguring(true)
                    void portal.choose(profile.interfaceId, profile)
                  }}
                >
                  แก้ไข
                </Button>
                <Button
                  aria-label={`ลบ ${profile.ssid}`}
                  disabled={locked}
                  onClick={(event) => {
                    removeRef.current = event.currentTarget
                    setRemoving(profile)
                  }}
                >
                  ลบ
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">
            {status ? 'ยังไม่มีเครือข่ายที่บันทึกไว้' : 'ยังอ่านรายการไม่ได้'}
          </p>
        )}
        {status?.phase === 'off' && !!status.profiles?.length && (
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={locked} onClick={() => void portal.enable()}>
              เปิด Portal DNS ด้วยค่าเดิม
            </Button>
            <UacNote />
          </div>
        )}
        {(status?.enabled || status?.phase.startsWith('recovery')) && (
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={locked} onClick={() => void portal.disable()}>
              ปิด Portal DNS และคืนค่า
            </Button>
            <UacNote />
          </div>
        )}
      </Panel>

      {!!status?.history?.length && (
        <Panel aria-label="ประวัติปัญหา Portal DNS">
          <Disclosure label={`ประวัติปัญหา Portal DNS (${status.history.length})`}>
            <ul className="grid gap-1">
              {[...status.history].reverse().map((entry, index) => (
                <li key={`${entry.at}:${index}`}>
                  <time dateTime={new Date(entry.at).toISOString()} className="text-ink-2">
                    {new Date(entry.at).toLocaleString('th-TH')}
                  </time>{' '}
                  {entry.ssid ? `${entry.ssid}: ` : ''}
                  {portalProblemText[entry.code] ?? 'พบปัญหา Portal DNS'}
                </li>
              ))}
            </ul>
          </Disclosure>
        </Panel>
      )}

      <ConfirmDialog
        open={removing !== undefined}
        title={`ลบ Portal DNS ของ ${removing?.ssid ?? ''}`}
        description="ลบการตั้งค่าและกฎ DNS ของเครือข่ายนี้"
        effects={[
          'หน้าล็อกอินของ Wi-Fi นี้อาจเปิดไม่ขึ้นจนกว่าจะตั้งค่าใหม่',
          'เครือข่ายอื่นที่บันทึกไว้ไม่เปลี่ยน',
          'Windows จะขอสิทธิ์ Administrator (UAC) หนึ่งครั้ง'
        ]}
        blocked={locked ? 'รอคำสั่งอื่นให้เสร็จก่อน' : null}
        confirmLabel="ลบและขอสิทธิ์"
        onConfirm={() => {
          if (removing) void portal.remove(removing)
        }}
        onClose={() => setRemoving(undefined)}
        openerRef={removeRef}
        doneRef={savedRef}
      />
    </>
  )
}
