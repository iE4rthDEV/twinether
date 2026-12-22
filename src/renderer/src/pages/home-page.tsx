import type { JSX } from 'react'
import { ConnectionSummary } from '../components/connection-summary'
import { NetworkLanes, type LaneView } from '../components/network-lanes'
import { Button } from '../components/ui/button'
import type { BackendState } from '../hooks/use-backend'
import { useWorkspace } from '../hooks/workspace-context'
import { connectionSummary, summaryDetail, type SummaryAction } from '../lib/connection-summary'
import {
  DNS_MAX_AGE_MS,
  GATEWAY_MAX_AGE_MS,
  healthIsStale,
  INTERNET_MAX_AGE_MS,
  PORTAL_MAX_AGE_MS
} from '../lib/health-freshness'
import { dnsResult, gatewayResult, internetResult } from '../lib/health-tone'
import { routeRecovery } from '../lib/route-recovery'
import type { Section } from '../lib/sections'
import { chartWindow, sharedTrafficMax } from '../lib/traffic-scale'
import { suggestedPair, type UiPreferences } from '../lib/ui-preferences'

const LINK_ACTIONS: Partial<Record<SummaryAction, { section: Section; label: string }>> = {
  routing: { section: 'routing', label: 'ดูเส้นทาง' },
  diagnostics: { section: 'diagnostics', label: 'ตรวจปัญหา' },
  portal: { section: 'portal', label: 'ตรวจ Wi-Fi' }
}

export function HomePage({
  backend,
  onRestart,
  onNavigate,
  preferences
}: {
  backend: BackendState
  onRestart: () => void
  onNavigate: (section: Section) => void
  preferences: UiPreferences
}): JSX.Element {
  const workspace = useWorkspace()
  const { monitor, monitoring, adapters, auto, events } = workspace
  const route = workspace.route.status
  const backendReady = backend.status === 'ready'
  const winnerId = route?.available ? route.winnerId : null
  // Before the first setup there is no saved pair, so show a suggestion without saving it.
  const pair = preferences.completed ? preferences : suggestedPair(adapters)
  const recovery = routeRecovery(route, auto)

  // An empty list means "no adapter" only after the Agent has answered.
  const listKnown = backendReady && !workspace.loading && !workspace.loadError

  const selected = (['wifi', 'ethernet'] as const).map((type) => {
    const id = type === 'wifi' ? pair.wifiId : pair.ethernetId
    const adapter = workspace.effectiveAdapters.find(
      (item) => item.id === id && item.type === type && item.isPhysical
    )
    const active =
      backendReady && adapter !== undefined && monitor.monitoredIds.includes(adapter.id)
    const stale = active && monitor.staleIds.includes(adapter.id)
    return {
      type,
      id,
      adapter,
      active,
      stale,
      history: active && !stale ? (monitor.history[adapter.id] ?? []) : []
    }
  })
  const endMs = Math.max(0, ...selected.map((lane) => lane.history.at(-1)?.elapsedMs ?? 0))
  const windows = selected.map((lane) => chartWindow(lane.history, endMs))
  const maxMbps = sharedTrafficMax(windows)

  const lanes = selected.map(({ type, id, adapter, active, stale }, index): LaneView => {
    const title = type === 'wifi' ? 'Wi-Fi' : 'Ethernet'
    const health = adapter ? workspace.localHealth[adapter.id] : undefined
    const internet = adapter ? workspace.internetHealth[adapter.id] : undefined
    const gatewayOld = healthIsStale(health?.gateway, monitor.now, GATEWAY_MAX_AGE_MS)
    const internetView = internetResult({
      health: internet,
      active,
      stale: healthIsStale(internet, monitor.now, INTERNET_MAX_AGE_MS)
    })
    const lossPercent = active ? health?.packetLoss?.percent : undefined
    return {
      type,
      adapterName: adapter?.name,
      unavailable: adapter
        ? undefined
        : backend.status === 'unavailable' || workspace.loadError
          ? 'อ่านข้อมูลการ์ดไม่ได้'
          : !listKnown
            ? 'กำลังอ่านข้อมูลการ์ด'
            : id
              ? 'ไม่พบการ์ดที่เลือก'
              : 'ยังไม่ได้เลือกการ์ด',
      canChoose: !adapter && listKnown,
      linkStatus: adapter && backendReady ? adapter.status : 'unknown',
      usage: winnerId === null ? 'unknown' : adapter && adapter.id === winnerId ? 'used' : 'other',
      isBackup:
        adapter !== undefined &&
        auto.available &&
        auto.status.phase !== 'off' &&
        auto.status.backupId === adapter.id,
      points: windows[index],
      chartNote: stale
        ? 'ข้อมูลเก่า รอข้อมูลใหม่'
        : active
          ? 'กำลังรอข้อมูลแรก'
          : monitoring && adapter
            ? `ไม่ได้ติดตาม ${title}`
            : 'ยังไม่มีข้อมูล',
      gateway: gatewayResult({ health: health?.gateway, active, stale: gatewayOld }),
      dns: dnsResult({
        health: health?.dns,
        active,
        stale: healthIsStale(health?.dns, monitor.now, DNS_MAX_AGE_MS)
      }),
      internet: internetView,
      httpsLatency:
        internetView.tone === 'ok' && internet?.httpsLatencyMs != null
          ? `${internet.httpsLatencyMs} ms`
          : '—',
      packetLoss:
        active && gatewayOld
          ? 'ข้อมูลเก่า'
          : lossPercent != null
            ? `${lossPercent.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
            : 'ยังไม่ทราบ'
    }
  })

  const winner = winnerId
    ? {
        id: winnerId,
        name: adapters.find((item) => item.id === winnerId)?.name ?? 'การ์ดอื่น'
      }
    : null
  const summary = connectionSummary({
    recovery,
    backendStatus: backend.status,
    monitoring,
    winner,
    lanes: selected.flatMap(({ type, adapter, active }, index) => {
      if (!adapter) return []
      const portal = workspace.captivePortal[adapter.id]
      return {
        id: adapter.id,
        name: adapter.name,
        type,
        internet: lanes[index].internet.tone,
        loginRequired:
          active &&
          portal?.status === 'login_required' &&
          !healthIsStale(portal, monitor.now, PORTAL_MAX_AGE_MS)
      }
    })
  })
  // Without the adapter list, an unmatched winner is unnamed rather than a different adapter.
  const winnerNamed = listKnown || adapters.some((item) => item.id === winnerId)
  const link = summary.action ? LINK_ACTIONS[summary.action] : undefined
  const latestEvent = events.at(-1)
  const nothingSelected =
    listKnown &&
    !monitoring &&
    workspace.selection !== null &&
    workspace.monitoringCandidates.length === 0

  return (
    <>
      {/* The app-wide recovery notice already says this and has the same button. */}
      {recovery === 'none' && (
        <ConnectionSummary
          summary={summary}
          detail={summaryDetail({
            winnerName: winnerNamed ? (winner?.name ?? null) : null,
            autoPhase: auto.available ? auto.status.phase : null,
            canRestoreManual: route?.available === true && route.pending.present
          })}
        >
          {link && <Button onClick={() => onNavigate(link.section)}>{link.label}</Button>}
          {summary.action === 'restart' && (
            <Button disabled={backend.restarting} onClick={onRestart}>
              {backend.restarting ? 'กำลังเริ่มใหม่' : 'ลองเริ่มใหม่'}
            </Button>
          )}
        </ConnectionSummary>
      )}
      {monitor.error && <p role="alert">{monitor.error}</p>}
      {workspace.selectionError && <p role="alert">{workspace.selectionError}</p>}
      {backendReady && workspace.loadError && (
        <p role="status">อ่านรายการการ์ดเครือข่ายไม่สำเร็จ TwinEther จะลองใหม่เอง</p>
      )}
      {nothingSelected && (
        <p role="status" className="flex flex-wrap items-center gap-3">
          ยังไม่มีการ์ดที่เลือกติดตาม
          <Button onClick={() => onNavigate('settings')}>ไปเลือกในตั้งค่า</Button>
        </p>
      )}
      <NetworkLanes
        lanes={lanes}
        endMs={endMs}
        maxMbps={maxMbps}
        detailed={preferences.detail === 'detailed'}
        onDetails={() => onNavigate('diagnostics')}
        onChoose={() => onNavigate('settings')}
      />
      <section
        aria-label="เหตุการณ์ล่าสุด"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        {latestEvent ? (
          <p>
            ล่าสุด:{' '}
            <time dateTime={latestEvent.timestamp}>
              {new Date(latestEvent.timestamp).toLocaleTimeString('th-TH', {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </time>{' '}
            {latestEvent.interfaceName} · {latestEvent.message}
          </p>
        ) : (
          <p className="text-ink-2">ยังไม่มีเหตุการณ์ในรอบนี้</p>
        )}
        <Button onClick={() => onNavigate('history')}>ดูประวัติ</Button>
      </section>
    </>
  )
}
