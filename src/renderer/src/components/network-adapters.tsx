import { useEffect, useState, type JSX } from 'react'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Cable,
  Check,
  CircleHelp,
  Eye,
  EyeOff,
  Layers3,
  LoaderCircle,
  Play,
  RefreshCw,
  Pause,
  Route,
  Wifi
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import type { NetworkInterface } from '../../../shared/backend'
import { AdapterStatus } from './adapter-status'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Checkbox } from './ui/checkbox'
import { TrafficCard } from './traffic-card'
import { formatRate } from '../lib/format-rate'
import {
  healthIsStale,
  GATEWAY_MAX_AGE_MS,
  DNS_MAX_AGE_MS,
  INTERNET_MAX_AGE_MS,
  PORTAL_MAX_AGE_MS
} from '../lib/health-freshness'
import { SystemInterfaces } from './system-interfaces'
import { useTrafficMonitor } from './use-traffic-monitor'
import { useLocalHealth } from './use-local-health'
import { GatewayStatus } from './gateway-status'
import { InternetStatus } from './internet-status'
import { useInternetHealth } from './use-internet-health'
import { startInterfaceDiscovery } from '../lib/interface-discovery'
import { summarizeAdapterConnections } from '../lib/adapter-connections'
import { summarizeTraffic } from '../lib/traffic-totals'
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
  backendReady
}: {
  section: WorkspaceSection
  onNavigate: (section: WorkspaceSection) => void
  preferences: UiPreferences
  backendReady: boolean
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
  const reducedMotion = useReducedMotion()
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
  const [diagnosticId, setDiagnosticId] = useState<string | null>(null)
  useEffect(() => {
    if (section !== 'adapters' || !diagnosticId) return
    const frame = requestAnimationFrame(() => {
      document.getElementById('adapter-detail-' + diagnosticId)?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [section, diagnosticId])
  const monitoring = monitor.monitoredIds.length > 0
  const [result, setResult] = useState<{ round: number; adapters: NetworkInterface[] | null }>()
  const [selection, setSelection] = useState<string[] | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [expandedAddresses, setExpandedAddresses] = useState(() => new Set<string>())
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
  const visibleIds = monitoring ? monitor.monitoredIds : monitoringCandidates
  const samples = monitor.monitoredIds.map((id) =>
    monitor.staleIds.includes(id) ? undefined : monitor.history[id]?.at(-1)
  )
  const trafficTotals = summarizeTraffic(samples)
  const download = monitoring ? trafficTotals.downloadMbps : null
  const upload = monitoring ? trafficTotals.uploadMbps : null
  const totalHint = !monitoring
    ? 'เริ่มติดตามเพื่อดูความเร็ว'
    : trafficTotals.liveCount === 0
      ? 'ยังไม่มีข้อมูลความเร็วจากการ์ดที่ติดตาม'
      : trafficTotals.liveCount < trafficTotals.totalCount
        ? `รวมการ์ดที่มีข้อมูล ${trafficTotals.liveCount}/${trafficTotals.totalCount} การ์ด`
        : 'รวมการ์ดที่กำลังติดตาม'
  const connections = summarizeAdapterConnections(
    adapters,
    monitoring ? monitor.monitoredIds : (selection ?? [])
  )
  const connectionsReady = !loading && !loadError && (monitoring || selection !== null)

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
              ? 'YOUR NETWORK, AT A GLANCE'
              : section === 'events'
                ? 'YOUR NETWORK HISTORY'
                : section === 'routing'
                  ? 'YOUR NETWORK ROUTING'
                  : 'YOUR NETWORK DIAGNOSTICS'}
          </p>
          <h1>
            {section === 'overview'
              ? 'ภาพรวมเครือข่าย'
              : section === 'events'
                ? 'เหตุการณ์เครือข่าย'
                : section === 'routing'
                  ? 'เส้นทางเครือข่าย'
                  : 'วินิจฉัยเครือข่าย'}
            <span className="heading-dot" aria-hidden="true">
              .
            </span>
          </h1>
          <p className="muted">
            {section === 'overview'
              ? 'รู้ทันทุกการเชื่อมต่อ ดูความเร็วได้ในที่เดียว'
              : section === 'events'
                ? 'ย้อนดูการเปลี่ยนแปลงของการ์ด Gateway และ Internet Probe'
                : section === 'routing'
                  ? 'ดูและจัดการเส้นทางที่ Windows ใช้งาน'
                  : 'ตรวจสุขภาพและดูรายละเอียดการเชื่อมต่อ'}
          </p>
        </div>
        <Badge className={monitoring ? 'monitor-indicator is-live' : 'monitor-indicator'}>
          <span className="status-dot" />
          {!backendReady ? 'Agent ไม่พร้อม' : monitoring ? 'กำลังติดตาม' : 'ยังไม่ได้ติดตาม'}
        </Badge>
      </div>
      {section === 'routing' && !backendReady && (
        <p role="status" className="info-banner">
          Agent ไม่พร้อม หยุดหรือกู้ Auto ได้ที่หน้านี้ก่อนเริ่ม Agent ใหม่
        </p>
      )}
      {section === 'adapters' && !backendReady && (
        <p role="status" className="info-banner">
          Agent ไม่พร้อม จึงยังตรวจการ์ดไม่ได้ แต่ยังตรวจสถานะและกู้ Portal DNS หรือ hosts ผ่าน
          Helper ได้
        </p>
      )}
      {section === 'events' && <EventLog events={events} active={monitoring} />}
      {section === 'overview' && (
        <>
          <motion.section
            className="summary-grid"
            aria-label="สรุปเครือข่าย"
            initial={{ opacity: 0, y: reducedMotion ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <Card className="summary-card summary-download">
              <div className="metric-label">
                <span className="metric-icon">
                  <ArrowDown aria-hidden />
                </span>
                ดาวน์โหลด<span className="metric-english">DOWNLOAD</span>
              </div>
              <p className="metric-value">
                {formatRate(download)}
                <span>Mbps</span>
              </p>
              <p className="metric-caption">{totalHint}</p>
            </Card>
            <Card className="summary-card">
              <div className="metric-label">
                <span className="metric-icon upload-icon">
                  <ArrowUp aria-hidden />
                </span>
                อัปโหลด<span className="metric-english">UPLOAD</span>
              </div>
              <p className="metric-value">
                {formatRate(upload)}
                <span>Mbps</span>
              </p>
              <p className="metric-caption">{totalHint}</p>
            </Card>
            <Card className="summary-card">
              <div className="metric-label">
                <span className="metric-icon neutral-icon">
                  <Cable aria-hidden />
                </span>
                การ์ดที่เชื่อมต่อ
              </div>
              <p className="metric-value">
                {connectionsReady ? connections.connected : '—'}
                <span>
                  {connectionsReady && connections.disconnectedSelected > 0
                    ? `/ ${connections.total} `
                    : ''}
                  การ์ด
                </span>
              </p>
              <p className="metric-caption">
                {connectionsReady && connections.disconnectedSelected > 0
                  ? `เลือกติดตามไว้แต่ยังไม่เชื่อมต่อ ${connections.disconnectedSelected} การ์ด`
                  : 'สถานะการเชื่อมต่อจาก Windows'}
              </p>
            </Card>
          </motion.section>
          <motion.section
            aria-labelledby="traffic-heading"
            className="traffic-section"
            initial={{ opacity: 0, y: reducedMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.06 }}
          >
            <div className="section-heading">
              <div>
                <div className="section-title">
                  <Activity aria-hidden />
                  <h2 id="traffic-heading">การรับส่งข้อมูล</h2>
                  <Badge>
                    {visibleIds.length} การ์ด{monitoring ? 'ที่ติดตาม' : 'ที่เลือกติดตาม'}
                  </Badge>
                </div>
                <p className="muted small">
                  {monitoring
                    ? 'ข้อมูลระหว่างติดตาม · ประวัติย้อนหลังสูงสุด 5 นาที'
                    : 'เลือกการ์ดที่ต้องการจากหน้าวินิจฉัย แล้วเริ่มติดตามความเร็ว'}
                </p>
              </div>
              <Button
                disabled={
                  monitor.busy ||
                  saving ||
                  (!monitoring && (loading || loadError || !monitoringCandidates.length))
                }
                onClick={() =>
                  void (monitoring ? monitor.stop() : monitor.start(monitoringCandidates))
                }
              >
                {monitor.busy ? (
                  <LoaderCircle className="spin" aria-hidden />
                ) : monitoring ? (
                  <Pause aria-hidden />
                ) : (
                  <Play aria-hidden />
                )}
                {monitor.busy ? 'กำลังดำเนินการ…' : monitoring ? 'หยุดติดตาม' : 'เริ่มติดตาม'}
              </Button>
            </div>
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
                ยังไม่มีการ์ดที่เลือกติดตาม{' '}
                <button type="button" className="text-link" onClick={() => onNavigate('adapters')}>
                  ไปเลือกการ์ดในหน้าวินิจฉัย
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
                    <Card key={type} className="empty-traffic">
                      <div>
                        <h3>
                          {!id
                            ? `ยังไม่ได้เลือก ${title}`
                            : loading
                              ? `กำลังอ่าน ${title}`
                              : loadError
                                ? `อ่านข้อมูล ${title} ไม่ได้`
                                : `ไม่พบ ${title} ที่เลือก`}
                        </h3>
                        <p className="muted small">เลือกหรือเปลี่ยนการ์ดได้ในตั้งค่า</p>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => onNavigate('settings')}
                        >
                          ไปตั้งค่า
                        </button>
                      </div>
                    </Card>
                  )
                const active = monitor.monitoredIds.includes(adapter.id)
                const stale = active && monitor.staleIds.includes(adapter.id)
                const sampleState =
                  active && !stale ? monitor.history[adapter.id]?.at(-1)?.state : undefined
                return (
                  <TrafficCard
                    key={type}
                    name={adapter.name}
                    linkStatus={
                      sampleState === 'offline'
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
                    captivePortal={captivePortal[adapter.id]}
                    detailed={preferences.detail === 'detailed'}
                    onDetails={() => {
                      setDiagnosticId(adapter.id)
                      onNavigate('adapters')
                    }}
                  />
                )
              })}
            </div>
          </motion.section>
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
                <p className="muted small">ประวัติเฉพาะรอบการติดตามนี้ · ปิดแอปแล้วประวัติหาย</p>
              </div>
              <button type="button" className="text-link" onClick={() => onNavigate('events')}>
                ดูเหตุการณ์ทั้งหมด
              </button>
            </div>
            {events.length ? (
              <Card>
                <ol className="recent-event-list">
                  {[...events]
                    .slice(-3)
                    .reverse()
                    .map((event) => (
                      <li key={event.id}>
                        <strong>{event.interfaceName}</strong> · {event.message}{' '}
                        <time dateTime={event.timestamp}>
                          {new Date(event.timestamp).toLocaleTimeString('th-TH')}
                        </time>
                      </li>
                    ))}
                </ol>
              </Card>
            ) : (
              <p className="muted">ยังไม่มีเหตุการณ์ในรอบนี้</p>
            )}
          </section>
        </>
      )}
      {(section === 'adapters' || section === 'routing') && (
        <section id="adapters" aria-labelledby="adapter-heading" className="adapters-section">
          <div className="section-heading">
            <div>
              <div className="section-title">
                <Layers3 aria-hidden />
                <h2 id="adapter-heading">
                  {section === 'routing' ? 'จัดการเส้นทาง' : 'การ์ดเครือข่าย'}
                </h2>
              </div>
              <p className="muted small">
                {section === 'routing'
                  ? 'เลือกเส้นทางและจัดการ Auto Failover'
                  : 'เลือกการ์ดที่จะติดตาม · จำรายการที่เลือกไว้ให้ครั้งถัดไป'}
              </p>
            </div>
            <Button
              variant="secondary"
              disabled={loading || saving}
              onClick={() => setRefresh((value) => value + 1)}
            >
              <RefreshCw className={loading ? 'spin' : ''} aria-hidden />
              {loading ? 'กำลังอ่าน…' : 'รีเฟรช'}
            </Button>
          </div>
          {section === 'adapters' && monitoring && (
            <p className="info-banner">
              <CircleHelp aria-hidden />
              หยุดติดตามก่อนเปลี่ยนการ์ด · สถานะจาก Windows อัปเดตอัตโนมัติทุก 15 วินาที
            </p>
          )}
          {section === 'adapters' && selectionError && (
            <p role="alert" className="error-banner">
              {selectionError}
            </p>
          )}
          {section === 'routing' && (
            <>
              <RouteSummary
                route={route.status}
                auto={auto.status}
                autoAvailable={auto.available}
                adapters={adapters}
              />
              <AutoFailoverPanel
                auto={auto}
                adapters={effectiveAdapters}
                route={route.status}
                monitoredIds={backendReady ? monitor.monitoredIds : []}
              />
              <RoutePanel
                route={route}
                adapters={adapters}
                confirmingId={backendReady ? confirmingId : null}
                onCancel={() => setConfirmingId(null)}
              />
            </>
          )}
          {section === 'adapters' && (
            <PortalDnsPanel
              adapters={backendReady ? adapters : []}
              internet={internetHealth}
              networkAvailable={backendReady}
            />
          )}
          {backendReady && loading && (
            <div className="loading-panel" role="status">
              <LoaderCircle className="spin" aria-hidden />
              กำลังอ่านการ์ดเครือข่ายจาก Windows…
            </div>
          )}
          {backendReady && loadError && (
            <p role="alert" className="error-banner">
              อ่านการ์ดเครือข่ายไม่สำเร็จ กดรีเฟรชเพื่อลองอีกครั้ง
            </p>
          )}
          {backendReady && !loading && !loadError && primaryAdapters.length === 0 && (
            <p className="info-banner">
              {adapters.length
                ? 'ไม่พบการ์ด Ethernet หรือ Wi-Fi จริง ดูรายการระบบด้านล่างได้'
                : 'Windows ไม่พบการ์ดเครือข่าย'}
            </p>
          )}
          {backendReady && !loading && !loadError && (
            <div className="adapter-grid">
              {primaryAdapters.map((adapter) => {
                const showAddresses = expandedAddresses.has(adapter.id)
                const selected = selection?.includes(adapter.id) ?? false
                const Icon = adapter.type === 'wifi' ? Wifi : Cable
                const liveAdapter =
                  effectiveAdapters.find((item) => item.id === adapter.id) ?? adapter
                const primary = adapterRoute(liveAdapter, route.status, route.busy || !backendReady)
                const gatewayStale = healthIsStale(
                  localHealth[adapter.id]?.gateway,
                  monitor.now,
                  GATEWAY_MAX_AGE_MS
                )
                const dnsStale = healthIsStale(
                  localHealth[adapter.id]?.dns,
                  monitor.now,
                  DNS_MAX_AGE_MS
                )
                const internetStale = healthIsStale(
                  internetHealth[adapter.id],
                  monitor.now,
                  INTERNET_MAX_AGE_MS
                )
                const portalStale = healthIsStale(
                  captivePortal[adapter.id],
                  monitor.now,
                  PORTAL_MAX_AGE_MS
                )
                return (
                  <Card
                    key={adapter.id}
                    id={'adapter-detail-' + adapter.id}
                    tabIndex={-1}
                    className={'adapter-card' + (selected ? ' is-selected' : '')}
                  >
                    <div className="adapter-card-top">
                      <span className="adapter-type-icon">
                        <Icon aria-hidden />
                      </span>
                      <span className="adapter-type-label">{types[adapter.type]}</span>
                      <AdapterStatus status={liveAdapter.status} />
                    </div>
                    <h3>{adapter.name}</h3>
                    <p className="adapter-description muted">{adapter.description}</p>
                    {section === 'adapters' && (
                      <>
                        <GatewayStatus
                          active={monitor.monitoredIds.includes(adapter.id)}
                          idleLabel={monitoring ? 'ไม่ได้ติดตามการ์ดนี้' : undefined}
                          health={localHealth[adapter.id]?.gateway}
                          dnsHealth={localHealth[adapter.id]?.dns}
                          gatewayStale={gatewayStale}
                          dnsStale={dnsStale}
                        />
                        <InternetStatus
                          active={monitor.monitoredIds.includes(adapter.id)}
                          idleLabel={monitoring ? 'ไม่ได้ติดตามการ์ดนี้' : undefined}
                          health={internetHealth[adapter.id]}
                          stale={internetStale}
                        />
                        <DiagnosticsStatus
                          active={monitor.monitoredIds.includes(adapter.id)}
                          idleLabel={monitoring ? 'ไม่ได้ติดตามการ์ดนี้' : undefined}
                          packetLoss={packetLoss[adapter.id]}
                          captivePortal={captivePortal[adapter.id]}
                          packetLossStale={gatewayStale}
                          portalStale={portalStale}
                        />
                      </>
                    )}
                    {section === 'routing' && route.status?.available && (
                      <div className="route-row">
                        {primary.isPrimary ? (
                          <Badge className="route-badge">
                            <Route aria-hidden /> เส้นหลักตอนนี้
                          </Badge>
                        ) : primary.canSwitch ? (
                          <Button
                            variant="secondary"
                            className="route-button"
                            aria-label={'ตั้ง ' + adapter.name + ' เป็นเส้นหลัก'}
                            onClick={() => setConfirmingId(adapter.id)}
                          >
                            <Route aria-hidden /> ตั้งเป็นเส้นหลัก
                          </Button>
                        ) : (
                          <span className="muted small">{primary.hint}</span>
                        )}
                      </div>
                    )}
                    {section === 'adapters' && (
                      <>
                        <div className="adapter-card-actions">
                          <label htmlFor={adapter.id} className="selection-label">
                            <Checkbox
                              id={adapter.id}
                              checked={selected}
                              disabled={selectionLocked}
                              onCheckedChange={(checked) =>
                                void select(adapter.id, checked === true)
                              }
                              aria-label={'ติดตาม ' + adapter.name}
                            />
                            <span>{selected ? 'เลือกติดตามแล้ว' : 'เลือกติดตาม'}</span>
                            {selected && <Check aria-hidden className="selection-check" />}
                          </label>
                          <Button
                            variant="ghost"
                            className="details-button"
                            aria-expanded={showAddresses}
                            aria-controls={'ip-' + adapter.id}
                            aria-label={
                              (showAddresses ? 'ซ่อน' : 'แสดง') + ' IP ของ ' + adapter.name
                            }
                            title={showAddresses ? 'ซ่อนรายละเอียด IP' : 'แสดงรายละเอียด IP'}
                            onClick={() =>
                              setExpandedAddresses((current) => {
                                const next = new Set(current)
                                if (next.has(adapter.id)) next.delete(adapter.id)
                                else next.add(adapter.id)
                                return next
                              })
                            }
                          >
                            {showAddresses ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                            <span>IP</span>
                          </Button>
                        </div>
                        {showAddresses && (
                          <dl id={'ip-' + adapter.id} className="address-details">
                            <div>
                              <dt>IPv4</dt>
                              <dd>{adapter.ipv4 ?? '—'}</dd>
                            </div>
                            <div>
                              <dt>Gateway</dt>
                              <dd>{adapter.gateway ?? '—'}</dd>
                            </div>
                            <div>
                              <dt>DNS</dt>
                              <dd>{adapter.dns.join(', ') || '—'}</dd>
                            </div>
                          </dl>
                        )}
                      </>
                    )}
                  </Card>
                )
              })}
            </div>
          )}
          {section === 'adapters' &&
            backendReady &&
            !loading &&
            !loadError &&
            systemAdapters.length > 0 && (
              <SystemInterfaces
                adapters={systemAdapters}
                selectedIds={selection ?? []}
                disabled={selectionLocked}
                onSelect={(id, checked) => void select(id, checked)}
              />
            )}
          <p className="section-footnote">
            <CircleHelp aria-hidden />
            ค่าที่แสดงคือข้อมูลที่วิ่งผ่านการ์ด ไม่ใช่ผลทดสอบความเร็วอินเทอร์เน็ต
          </p>
        </section>
      )}
    </>
  )
}
