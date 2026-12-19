import { useEffect, useState, type JSX } from 'react'
import { Cable, Clock3, LoaderCircle, Route, Wifi } from 'lucide-react'
import type { BackendStatus, NetworkInterface } from '../../../shared/backend'
import { AdapterStatus } from './adapter-status'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Checkbox } from './ui/checkbox'
import { TrafficCard } from './traffic-card'
import {
  healthIsStale,
  GATEWAY_MAX_AGE_MS,
  DNS_MAX_AGE_MS,
  INTERNET_MAX_AGE_MS,
  PORTAL_MAX_AGE_MS
} from '../lib/health-freshness'
import { useTrafficMonitor } from './use-traffic-monitor'
import { useLocalHealth } from './use-local-health'
import { GatewayStatus } from './gateway-status'
import { InternetStatus } from './internet-status'
import { useInternetHealth } from './use-internet-health'
import { startInterfaceDiscovery } from '../lib/interface-discovery'
import { useNetworkEvents } from './use-network-events'
import { EventLog } from './event-log'
import { useCaptivePortal } from './use-captive-portal'
import { DiagnosticsStatus } from './diagnostics-status'
import { RoutePanel } from './route-panel'
import { RouteSummary } from './route-summary'
import { PortalDnsPanel } from './portal-dns-panel'
import { useRouteControl } from './use-route-control'
import { adapterRoute } from '../lib/route-control'
import type { UiPreferences } from '../lib/ui-preferences'
import { useAutoFailover } from './use-auto-failover'
import { AutoFailoverPanel } from './auto-failover-panel'

const types = { wifi: 'Wi-Fi', ethernet: 'Ethernet', other: 'Other' }
export type WorkspaceSection = 'overview' | 'routing' | 'adapters' | 'events' | 'settings'

export function NetworkAdapters({
  section,
  onNavigate,
  preferences,
  backendReady,
  onboardingOpen,
  agentStatus,
  restarting,
  restartError,
  onRestart
}: {
  section: WorkspaceSection
  onNavigate: (section: WorkspaceSection) => void
  preferences: UiPreferences
  backendReady: boolean
  onboardingOpen: boolean
  agentStatus: BackendStatus
  restarting: boolean
  restartError: boolean
  onRestart: () => void
}): JSX.Element {
  const monitor = useTrafficMonitor()
  const internetHealth = useInternetHealth(
    backendReady ? monitor.monitoredIds : [],
    backendReady ? monitor.sessionId : null
  )
  const captivePortal = useCaptivePortal(
    backendReady ? monitor.monitoredIds : [],
    backendReady ? monitor.sessionId : null
  )
  const auto = useAutoFailover()
  const routeState = useRouteControl()
  const route = {
    ...routeState,
    busy:
      routeState.busy ||
      auto.locked ||
      auto.busy ||
      routeState.status?.autoPending?.present !== false
  }
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [routeChoice, setRouteChoice] = useState<string>('')
  const [diagnosticId, setDiagnosticId] = useState<string | null>(null)
  const [diagnosticFocusId, setDiagnosticFocusId] = useState<string | null>(null)
  const [diagnosticTab, setDiagnosticTab] = useState<'wifi' | 'ethernet' | 'other'>('wifi')
  const [showPortal, setShowPortal] = useState(
    () => new URLSearchParams(window.location.search).get('view') === 'portal'
  )
  useEffect(() => window.backend.onPortalDnsFocus?.(() => setShowPortal(true)), [])
  useEffect(() => {
    if (section !== 'adapters' || !diagnosticFocusId) return
    const frame = requestAnimationFrame(() => {
      document.getElementById('adapter-detail-' + diagnosticFocusId)?.focus()
      setDiagnosticFocusId(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [section, diagnosticFocusId])
  const monitoring = monitor.monitoredIds.length > 0
  const [result, setResult] = useState<{ round: number; adapters: NetworkInterface[] | null }>()
  const [selection, setSelection] = useState<string[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [saving, setSaving] = useState(false)
  const [selectionError, setSelectionError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void window.backend
      .getSavedSelection()
      .then((ids) => {
        if (active) setSelection(ids)
      })
      .catch(() => {
        if (active) setSelectionError('โหลดรายการที่เลือกไว้ไม่สำเร็จ ลองเริ่ม Agent ใหม่')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!backendReady) return
    return startInterfaceDiscovery(
      () => window.backend.getNetworkInterfaces(),
      (adapters) => setResult({ round: refresh, adapters })
    )
  }, [refresh, backendReady])

  const loading = result?.round !== refresh
  const loadError = !loading && result?.adapters === null
  const adapters = result?.adapters ?? []
  const primaryAdapters = adapters.filter(
    (adapter) => adapter.isPhysical && adapter.type !== 'other'
  )
  const systemAdapters = adapters.filter(
    (adapter) => !adapter.isPhysical || adapter.type === 'other'
  )
  const routeChoices = [...primaryAdapters].sort((a, b) =>
    a.type === b.type ? 0 : a.type === 'wifi' ? -1 : 1
  )
  const selectedRoute = routeChoice || routeChoices[0]?.id || ''
  const healthTargets =
    !backendReady || !monitoring || loadError || loading
      ? []
      : adapters
          .filter((adapter) => monitor.monitoredIds.includes(adapter.id))
          .map((adapter) => {
            // The 1s traffic observation sees short unplug/replug cycles before
            // the 15s discovery refresh. Local diagnostic windows must reset too.
            const state = monitor.staleIds.includes(adapter.id)
              ? undefined
              : monitor.history[adapter.id]?.at(-1)?.state
            return state === 'offline'
              ? { ...adapter, status: 'disconnected' as const }
              : state === 'live'
                ? { ...adapter, status: 'connected' as const }
                : adapter
          })
  const effectiveAdapters = adapters.map(
    (adapter) => healthTargets.find((item) => item.id === adapter.id) ?? adapter
  )
  const routeEligibility = (adapter: NetworkInterface): ReturnType<typeof adapterRoute> =>
    adapterRoute(
      effectiveAdapters.find((item) => item.id === adapter.id) ?? adapter,
      route.status,
      route.busy || !backendReady
    )
  const localHealth = useLocalHealth(
    healthTargets,
    refresh,
    backendReady && monitoring ? monitor.sessionId : null
  )
  const gateways = Object.fromEntries(
    Object.entries(localHealth).map(([id, value]) => [id, value.gateway])
  )
  const packetLoss = Object.fromEntries(
    Object.entries(localHealth).map(([id, value]) => [id, value.packetLoss])
  )
  const events = useNetworkEvents(
    monitor.sessionId,
    monitor.monitoredIds,
    {
      adapters,
      samples: monitor.monitoredIds.flatMap((id) => monitor.history[id]?.at(-1) ?? []),
      gateways,
      internet: internetHealth
    },
    monitor.sessionStartedAt
  )
  const selectionLocked = selection === null || saving || monitor.busy || monitoring || auto.locked
  const monitoringCandidates = [...primaryAdapters, ...systemAdapters]
    .filter((adapter) => selection?.includes(adapter.id))
    .map((adapter) => adapter.id)
  async function select(id: string, checked: boolean): Promise<void> {
    if (!selection || selectionLocked) return
    const next = checked ? [...selection, id] : selection.filter((item) => item !== id)
    setSaving(true)
    setSelectionError(null)
    try {
      await window.backend.saveSelection(next)
      setSelection(next)
    } catch {
      setSelectionError('บันทึกรายการไม่สำเร็จ ลองเลือกอีกครั้ง')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {section === 'overview'
              ? 'NETWORK WORKSPACE'
              : section === 'events'
                ? 'SESSION ACTIVITY'
                : section === 'routing'
                  ? 'ROUTING & CONTROL'
                  : 'NETWORK DIAGNOSTICS'}
          </p>
          <h1>
            {section === 'overview'
              ? 'ภาพรวมเครือข่าย'
              : section === 'events'
                ? 'เหตุการณ์เครือข่าย'
                : section === 'routing'
                  ? 'เส้นทางเครือข่าย'
                  : 'วินิจฉัยเครือข่าย'}
          </h1>
          <p className="muted">
            {section === 'overview'
              ? 'ดูสองการเชื่อมต่อ และสิ่งที่กำลังเกิดขึ้นในเครื่อง'
              : section === 'events'
                ? 'ดูการเปลี่ยนแปลงที่เกิดขึ้นระหว่าง session นี้'
                : section === 'routing'
                  ? 'ดูเส้นทางที่ Windows รายงาน และจัดการการสลับเครือข่าย'
                  : 'ตรวจแต่ละชั้นของการเชื่อมต่อและดูรายละเอียด adapter'}
          </p>
        </div>
        {(section === 'overview' || !backendReady) && (
          <div className="prototype-session">
            <span
              className={agentStatus === 'ready' ? 'status-dot is-ready' : 'status-dot'}
              aria-hidden="true"
            />
            <span>
              Agent:{' '}
              {agentStatus === 'ready'
                ? 'พร้อม'
                : agentStatus === 'starting'
                  ? 'กำลังเริ่ม'
                  : 'ไม่พร้อม'}
            </span>
            {section === 'overview' && (
              <>
                <span aria-hidden="true">·</span>
                <span>{monitoring && backendReady ? 'กำลังติดตาม' : 'หยุดติดตาม'}</span>
                <Button
                  variant="secondary"
                  disabled={
                    !backendReady ||
                    monitor.busy ||
                    saving ||
                    (!monitoring && (loading || loadError || !monitoringCandidates.length))
                  }
                  onClick={() =>
                    void (monitoring ? monitor.stop() : monitor.start(monitoringCandidates))
                  }
                >
                  {monitor.busy ? 'กำลังดำเนินการ…' : monitoring ? 'หยุดติดตาม' : 'เริ่มติดตาม'}
                </Button>
              </>
            )}
            {agentStatus === 'unavailable' && (
              <Button
                variant="secondary"
                aria-label="เริ่ม Network agent ใหม่"
                disabled={restarting}
                onClick={onRestart}
              >
                {restarting ? 'กำลังเริ่ม…' : 'ลองเริ่มใหม่'}
              </Button>
            )}
          </div>
        )}
      </div>
      {restartError && (
        <p role="alert" className="error-banner">
          เริ่ม Agent ใหม่ไม่สำเร็จ ลองอีกครั้ง
        </p>
      )}
      {section === 'overview' && !backendReady && (
        <p role="status" className="info-banner">
          {agentStatus === 'starting'
            ? 'กำลังเชื่อมต่อ Agent…'
            : 'ยังเริ่มติดตามไม่ได้ ตรวจ Agent และเลือก adapter ที่พร้อมก่อน'}
        </p>
      )}
      {section === 'routing' && !backendReady && (
        <p role="status" className="info-banner">
          {agentStatus === 'starting'
            ? 'กำลังเชื่อมต่อ Agent…'
            : 'Agent ไม่พร้อม หยุดหรือกู้ Auto ได้ที่หน้านี้ก่อนเริ่ม Agent ใหม่'}
        </p>
      )}
      {section === 'adapters' && !backendReady && (
        <p role="status" className="info-banner">
          {agentStatus === 'starting'
            ? 'กำลังเชื่อมต่อ Agent…'
            : 'Agent ไม่พร้อม จึงยังตรวจการ์ดไม่ได้ แต่ยังตรวจสถานะและกู้ Portal DNS หรือ hosts ผ่าน Helper ได้'}
        </p>
      )}
      {section === 'events' && <EventLog events={events} active={monitoring} />}
      {section === 'overview' && (
        <>
          <section className="traffic-section" aria-label="การรับส่งข้อมูล">
            {monitor.error && (
              <p role="alert" className="error-banner">
                {monitor.error}
              </p>
            )}
            {selectionError && (
              <p role="alert" className="error-banner">
                {selectionError}
              </p>
            )}
            {!monitoring && selection !== null && !monitoringCandidates.length && (
              <p className="info-banner">
                ไม่พบ adapter ตัวอย่าง · ตรวจสอบการเชื่อมต่อหรือเลือกคู่ในตั้งค่า{' '}
                <button type="button" className="text-link" onClick={() => onNavigate('settings')}>
                  ไปตั้งค่า →
                </button>
              </p>
            )}
            <div className="traffic-grid">
              {(
                [
                  { type: 'wifi', title: 'Wi-Fi', id: preferences.wifiId },
                  { type: 'ethernet', title: 'Ethernet', id: preferences.ethernetId }
                ] as const
              ).map(({ type, title, id }) => {
                const adapter = adapters.find(
                  (item) => item.id === id && item.type === type && item.isPhysical
                )
                if (!adapter)
                  return (
                    <TrafficCard
                      key={type}
                      type={type}
                      name={title}
                      unavailableLabel={
                        !id
                          ? `ยังไม่ได้เลือก ${title}`
                          : agentStatus === 'unavailable'
                            ? `อ่านข้อมูล ${title} ไม่ได้`
                            : !backendReady || loading
                              ? `กำลังอ่าน ${title}`
                              : loadError
                                ? `อ่านข้อมูล ${title} ไม่ได้`
                                : `ไม่พบ ${title} ที่เลือก · ตรวจการเชื่อมต่อหรือเลือกคู่ในตั้งค่า`
                      }
                      linkStatus="unknown"
                      points={[]}
                      active={false}
                      monitoring={false}
                      stale={false}
                      now={monitor.now}
                      detailed={preferences.detail === 'detailed'}
                      onDetails={() => onNavigate('settings')}
                    />
                  )
                const active = backendReady && monitor.monitoredIds.includes(adapter.id)
                const stale = active && monitor.staleIds.includes(adapter.id)
                const sampleState =
                  active && !stale ? monitor.history[adapter.id]?.at(-1)?.state : undefined
                return (
                  <TrafficCard
                    key={type}
                    type={type}
                    name={adapter.name}
                    linkStatus={
                      !backendReady
                        ? 'unknown'
                        : sampleState === 'offline'
                          ? 'disconnected'
                          : sampleState === 'live'
                            ? 'connected'
                            : adapter.status
                    }
                    points={active ? (monitor.history[adapter.id] ?? []) : []}
                    active={active}
                    monitoring={monitoring}
                    stale={stale}
                    now={monitor.now}
                    gatewayHealth={localHealth[adapter.id]?.gateway}
                    dnsHealth={localHealth[adapter.id]?.dns}
                    internetHealth={internetHealth[adapter.id]}
                    packetLoss={packetLoss[adapter.id]}
                    detailed={preferences.detail === 'detailed'}
                    onDetails={() => {
                      setDiagnosticId(adapter.id)
                      setDiagnosticFocusId(adapter.id)
                      setDiagnosticTab(type)
                      onNavigate('adapters')
                    }}
                  />
                )
              })}
            </div>
          </section>
          <RouteSummary
            route={route.status}
            auto={auto.status}
            autoAvailable={auto.available}
            adapters={adapters}
            onDetails={() => onNavigate('routing')}
          />
          <section aria-labelledby="recent-events-heading" className="recent-events">
            <div className="section-heading">
              <div>
                <h2 id="recent-events-heading">เหตุการณ์ล่าสุด</h2>
              </div>
              <button type="button" className="text-link" onClick={() => onNavigate('events')}>
                ดูเหตุการณ์ทั้งหมด
              </button>
            </div>
            {events.length ? (
              <Card className="prototype-card px-5">
                <ol className="list-none p-0">
                  {[...events]
                    .slice(-3)
                    .reverse()
                    .map((event) => (
                      <li
                        key={event.id}
                        className="flex items-center gap-3 border-b border-[var(--line)] py-3 last:border-0"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--tint)] text-[var(--brand)]">
                          <Clock3 aria-hidden />
                        </span>
                        <strong className="min-w-0 flex-1 text-sm">
                          {event.interfaceName} · {event.message}
                        </strong>
                        <time
                          className="shrink-0 text-xs text-[var(--ink-3)]"
                          dateTime={event.timestamp}
                        >
                          {new Date(event.timestamp).toLocaleTimeString('th-TH')}
                        </time>
                      </li>
                    ))}
                </ol>
              </Card>
            ) : (
              <Card className="prototype-card px-5 py-4">
                <p className="text-sm text-[var(--ink-3)]">
                  ยังไม่มีเหตุการณ์ในรอบนี้ · เริ่มติดตามเพื่อดูเหตุการณ์
                </p>
              </Card>
            )}
            <p className="mt-3 text-xs text-[var(--ink-3)]">
              ประวัติเฉพาะรอบการติดตามนี้ · ปิดแอปแล้วประวัติหาย
            </p>
          </section>
        </>
      )}
      {section === 'routing' && (
        <div className="grid grid-cols-1 items-start gap-4 min-[851px]:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]">
          <div className="grid gap-4">
            <Card className="prototype-card px-[22px] py-[21px]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">สลับเส้นทางด้วยตัวเอง</h2>
                  <p className="mt-[5px] text-xs text-[var(--ink-3)]">
                    เลือกเส้นทางที่ต้องการ แล้วตรวจรายละเอียดก่อนยืนยัน
                  </p>
                </div>
                <Route aria-hidden />
              </div>
              <div className="mt-4 grid gap-[9px]">
                {routeChoices.map((adapter) => {
                  const current =
                    effectiveAdapters.find((item) => item.id === adapter.id) ?? adapter
                  const state = routeEligibility(adapter)
                  const Icon = adapter.type === 'wifi' ? Wifi : Cable
                  return (
                    <label
                      key={adapter.id}
                      data-route-choice={adapter.id}
                      className="flex items-center gap-3 rounded-[10px] border border-[var(--line)] bg-[var(--raised)] p-[14px]"
                    >
                      <input
                        type="radio"
                        name="route-choice"
                        value={adapter.id}
                        checked={selectedRoute === adapter.id}
                        onChange={() => setRouteChoice(adapter.id)}
                        disabled={!state.canSwitch}
                        aria-label={`เลือก ${adapter.name} เป็นเส้นหลัก`}
                      />
                      <span className="grid h-[42px] w-[42px] place-items-center rounded-lg bg-[var(--tint)] text-[var(--brand)]">
                        <Icon aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block text-sm">{types[adapter.type]}</strong>
                        <small className="mt-[3px] block text-[var(--ink-3)]">{adapter.name}</small>
                        {state.hint && (
                          <small className="block text-[var(--ink-3)]">{state.hint}</small>
                        )}
                      </span>
                      <AdapterStatus status={backendReady ? current.status : 'unknown'} />
                      {state.isPrimary && (
                        <span data-route-current className="text-xs text-[var(--ink-3)]">
                          เส้นหลักตอนนี้
                        </span>
                      )}
                    </label>
                  )
                })}
              </div>
              <p className="my-4 text-xs leading-[1.7] text-[var(--ink-3)]">
                ตรวจผลกระทบและความพร้อมของ adapter ก่อนสั่งงาน การเลือกเส้นทางอาจต้องใช้สิทธิ์
                Administrator และขึ้นอยู่กับ route ที่ Windows ใช้จริง
              </p>
              <Button
                id="route-preview"
                disabled={
                  !selectedRoute ||
                  !primaryAdapters.some(
                    (adapter) => adapter.id === selectedRoute && routeEligibility(adapter).canSwitch
                  )
                }
                onClick={() => setConfirmingId(selectedRoute)}
              >
                ตรวจสอบก่อนสลับ →
              </Button>
              <RoutePanel
                route={route}
                adapters={adapters}
                confirmingId={backendReady ? confirmingId : null}
                canConfirm={primaryAdapters.some(
                  (adapter) => adapter.id === confirmingId && routeEligibility(adapter).canSwitch
                )}
                onCancel={() => setConfirmingId(null)}
              />
            </Card>
            <AutoFailoverPanel
              auto={auto}
              adapters={effectiveAdapters}
              route={route.status}
              monitoredIds={backendReady ? monitor.monitoredIds : []}
            />
          </div>
          <div className="grid gap-4">
            <RouteSummary
              route={route.status}
              auto={auto.status}
              autoAvailable={auto.available}
              adapters={adapters}
            />
            <Card className="prototype-card px-[22px] py-[21px]">
              <h2 className="text-base font-bold">สิ่งที่ควรรู้</h2>
              <p className="mt-3 text-xs leading-[1.7] text-[var(--ink-3)]">
                การสลับเส้นทางไม่ใช่การรวมความเร็วของสองเส้น และอาจส่งผลต่อการเชื่อมต่อที่ใช้อยู่
              </p>
            </Card>
          </div>
        </div>
      )}
      {section === 'adapters' && (
        <section aria-label="วินิจฉัยการ์ดเครือข่าย">
          <div role="tablist" aria-label="เลือก adapter" className="mb-[18px] flex flex-wrap gap-2">
            {(
              [
                ['wifi', 'Wi-Fi'],
                ['ethernet', 'Ethernet'],
                ['other', 'Adapter อื่น']
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                role="tab"
                id={`tab-${tab}`}
                aria-controls="diagnostic-panel"
                aria-selected={diagnosticTab === tab}
                tabIndex={diagnosticTab === tab ? 0 : -1}
                className={
                  'rounded-lg border px-[15px] py-2 text-sm ' +
                  (diagnosticTab === tab
                    ? 'border-[var(--brand)] bg-[var(--tint)] text-[var(--brand)]'
                    : 'border-[var(--line)] bg-[var(--solid)] text-[var(--ink)]')
                }
                onClick={() => {
                  setDiagnosticTab(tab)
                  setDiagnosticId(null)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                  event.preventDefault()
                  const tabs = ['wifi', 'ethernet', 'other'] as const
                  const next =
                    tabs[(tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : 2)) % tabs.length]
                  setDiagnosticTab(next)
                  setDiagnosticId(null)
                  document.getElementById(`tab-${next}`)?.focus()
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {selectionError && (
            <p role="alert" className="error-banner">
              {selectionError}
            </p>
          )}
          {backendReady && loading && (
            <p role="status" className="loading-panel">
              <LoaderCircle className="spin" aria-hidden />
              กำลังอ่านการ์ดเครือข่ายจาก Windows…
            </p>
          )}
          {backendReady && loadError && (
            <p role="alert" className="error-banner">
              อ่านการ์ดเครือข่ายไม่สำเร็จ{' '}
              <Button variant="secondary" onClick={() => setRefresh((value) => value + 1)}>
                รีเฟรช
              </Button>
            </p>
          )}
          {(() => {
            const preferredId =
              diagnosticTab === 'wifi'
                ? preferences.wifiId
                : diagnosticTab === 'ethernet'
                  ? preferences.ethernetId
                  : null
            const choices =
              diagnosticTab === 'other'
                ? systemAdapters
                : primaryAdapters.filter((item) => item.type === diagnosticTab)
            const adapter =
              choices.find((item) => item.id === diagnosticId) ??
              choices.find((item) => item.id === preferredId) ??
              choices[0]
            const liveAdapter = effectiveAdapters.find((item) => item.id === adapter?.id) ?? adapter
            const active = backendReady && !!adapter && monitor.monitoredIds.includes(adapter.id)
            const idleLabel = monitoring ? 'ไม่ได้ติดตามการ์ดนี้' : undefined
            const gatewayStale = healthIsStale(
              adapter && localHealth[adapter.id]?.gateway,
              monitor.now,
              GATEWAY_MAX_AGE_MS
            )
            const dnsStale = healthIsStale(
              adapter && localHealth[adapter.id]?.dns,
              monitor.now,
              DNS_MAX_AGE_MS
            )
            const internetStale = healthIsStale(
              adapter && internetHealth[adapter.id],
              monitor.now,
              INTERNET_MAX_AGE_MS
            )
            const portalStale = healthIsStale(
              adapter && captivePortal[adapter.id],
              monitor.now,
              PORTAL_MAX_AGE_MS
            )
            return (
              <div
                role="tabpanel"
                id="diagnostic-panel"
                aria-labelledby={`tab-${diagnosticTab}`}
                className="grid grid-cols-1 items-start gap-4 min-[851px]:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]"
              >
                <Card
                  className="prototype-card px-[22px] py-[21px] min-[851px]:min-h-[387px]"
                  id={adapter ? `adapter-detail-${adapter.id}` : undefined}
                  tabIndex={-1}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold">
                        {diagnosticTab === 'wifi'
                          ? 'Wi-Fi'
                          : diagnosticTab === 'ethernet'
                            ? 'Ethernet'
                            : 'Adapter อื่น'}
                      </h2>
                      <p className="text-xs text-[var(--ink-3)]">
                        {adapter?.name ?? 'ไม่พบ adapter'}
                      </p>
                    </div>
                    {liveAdapter && (
                      <AdapterStatus status={backendReady ? liveAdapter.status : 'unknown'} />
                    )}
                  </div>
                  {choices.length > 1 && (
                    <label className="my-4 block text-sm">
                      เลือก adapter
                      <select
                        aria-label="เลือก adapter"
                        className="ml-2 max-w-full rounded-lg border border-[var(--line)] bg-[var(--solid)] px-3 py-2"
                        value={adapter?.id ?? ''}
                        onChange={(event) => setDiagnosticId(event.target.value)}
                      >
                        {choices.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="mt-4">
                    <GatewayStatus
                      active={active}
                      idleLabel={adapter ? idleLabel : 'ไม่ทราบ'}
                      health={adapter && localHealth[adapter.id]?.gateway}
                      dnsHealth={adapter && localHealth[adapter.id]?.dns}
                      gatewayStale={gatewayStale}
                      dnsStale={dnsStale}
                    />
                    <InternetStatus
                      active={active}
                      idleLabel={adapter ? idleLabel : 'ไม่ทราบ'}
                      health={adapter && internetHealth[adapter.id]}
                      stale={internetStale}
                    />
                    <DiagnosticsStatus
                      active={active}
                      idleLabel={adapter ? idleLabel : 'ไม่ทราบ'}
                      packetLoss={adapter && packetLoss[adapter.id]}
                      packetLossStale={gatewayStale}
                      showPortal={false}
                    />
                  </div>
                </Card>
                <div className="grid gap-4">
                  <Card className="prototype-card px-[22px] py-[21px]">
                    <h2 className="text-base font-bold">รายละเอียด adapter</h2>
                    <dl className="mt-4 text-sm">
                      {[
                        ['ชื่อ', adapter?.name],
                        ['IPv4', backendReady ? adapter?.ipv4 : undefined],
                        [
                          'HTTPS latency',
                          active &&
                          !internetStale &&
                          internetHealth[adapter!.id]?.status === 'ok' &&
                          internetHealth[adapter!.id]?.httpsLatencyMs != null
                            ? `${internetHealth[adapter!.id].httpsLatencyMs} ms`
                            : undefined
                        ]
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          className="flex justify-between gap-3 border-t border-[var(--line)] py-3"
                        >
                          <dt className="text-[var(--ink-3)]">{label}</dt>
                          <dd className="break-all text-right font-semibold">{value || '—'}</dd>
                        </div>
                      ))}
                    </dl>
                    {adapter && (
                      <>
                        <label className="mt-4 flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={selection?.includes(adapter.id) ?? false}
                            disabled={selectionLocked || !backendReady}
                            onCheckedChange={(checked) => void select(adapter.id, checked === true)}
                            aria-label={'ติดตาม ' + adapter.name}
                          />
                          เลือกติดตาม adapter นี้
                        </label>
                        {monitoring && (
                          <p className="mt-2 text-xs text-[var(--ink-3)]">
                            หยุดติดตามก่อนเปลี่ยนการ์ด
                          </p>
                        )}
                      </>
                    )}
                  </Card>
                  <PortalDnsPanel
                    adapters={backendReady ? adapters : []}
                    internet={internetHealth}
                    networkAvailable={backendReady}
                    expanded={showPortal && !onboardingOpen}
                    onToggle={() => setShowPortal((visible) => !visible)}
                    diagnostic={
                      adapter && (
                        <DiagnosticsStatus
                          active={active}
                          idleLabel={idleLabel}
                          captivePortal={captivePortal[adapter.id]}
                          portalStale={portalStale}
                          showLoss={false}
                        />
                      )
                    }
                  />
                </div>
              </div>
            )
          })()}
        </section>
      )}
    </>
  )
}
