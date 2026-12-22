import { useEffect, useId, useRef, useState, type JSX } from 'react'
import { TriangleAlert } from 'lucide-react'
import type { NetworkInterface } from '../../../shared/backend'
import { HealthStatus } from '../components/health-status'
import { Button } from '../components/ui/button'
import { Disclosure } from '../components/ui/disclosure'
import { Panel, PanelTitle } from '../components/ui/panel'
import { Select, SelectOption } from '../components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs'
import { useWorkspace } from '../hooks/workspace-context'
import { adapterHealth } from '../lib/adapter-health'
import type { HealthResult } from '../lib/health-tone'
import type { Section } from '../lib/sections'
import type { UiPreferences } from '../lib/ui-preferences'

export type DiagnosticTab = 'wifi' | 'ethernet' | 'other'

const TABS: { id: DiagnosticTab; title: string }[] = [
  { id: 'wifi', title: 'Wi-Fi' },
  { id: 'ethernet', title: 'Ethernet' },
  { id: 'other', title: 'การ์ดอื่น' }
]

const LINK_TEXT: Record<NetworkInterface['status'], string> = {
  connected: 'เชื่อมต่อแล้ว',
  disconnected: 'ไม่ได้เชื่อมต่อ',
  disabled: 'ปิดใช้งาน',
  unknown: 'ไม่ทราบสถานะ'
}

function milliseconds(value: number | null | undefined): string | null {
  return value == null ? null : value < 1 ? 'น้อยกว่า 1 ms' : `${value} ms`
}

function CheckRow({
  label,
  result,
  latency,
  checkedAt,
  description
}: {
  label: string
  result: HealthResult
  latency?: string | null
  checkedAt?: number
  description: string
}): JSX.Element {
  // A result that is not shown as current has no time worth showing either.
  const time = result.tone !== 'unknown' && Number.isFinite(checkedAt) ? checkedAt : undefined
  return (
    <li className="grid gap-1 py-3 first:pt-0 last:pb-0">
      <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-x-3 font-semibold">
        <HealthStatus label={label} result={result} />
      </dl>
      <p className="text-ink-2">
        {[
          latency && `ใช้เวลา ${latency}`,
          time && `ตรวจเมื่อ ${new Date(time).toLocaleTimeString('th-TH')}`,
          description
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </li>
  )
}

export function DiagnosticsPage({
  backendReady,
  preferences,
  initialTab,
  onNavigate
}: {
  backendReady: boolean
  preferences: UiPreferences
  /** Set when the user came from a lane on the home page; its panel then receives focus. */
  initialTab: DiagnosticTab | null
  onNavigate: (section: Section) => void
}): JSX.Element {
  const [tab, setTab] = useState<DiagnosticTab>(initialTab ?? 'wifi')
  const panelTitle = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (initialTab) panelTitle.current?.focus()
  }, [initialTab])

  return (
    <Tabs value={tab} onValueChange={(next) => setTab(next as DiagnosticTab)}>
      <TabsList aria-label="เลือกประเภทการ์ด">
        {TABS.map(({ id, title }) => (
          <TabsTrigger key={id} value={id}>
            {title}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={tab}>
        <AdapterDiagnostics
          key={tab}
          tab={tab}
          titleRef={panelTitle}
          backendReady={backendReady}
          preferredId={
            tab === 'wifi' ? preferences.wifiId : tab === 'ethernet' ? preferences.ethernetId : null
          }
          onNavigate={onNavigate}
        />
      </TabsContent>
    </Tabs>
  )
}

function AdapterDiagnostics({
  tab,
  titleRef,
  backendReady,
  preferredId,
  onNavigate
}: {
  tab: DiagnosticTab
  titleRef: React.RefObject<HTMLHeadingElement | null>
  backendReady: boolean
  preferredId: string | null
  onNavigate: (section: Section) => void
}): JSX.Element {
  const headingId = useId()
  const pickerId = useId()
  const workspace = useWorkspace()
  const { monitor, monitoring, selection } = workspace
  const [chosenId, setChosenId] = useState('')
  const choices =
    tab === 'other'
      ? workspace.systemAdapters
      : workspace.primaryAdapters.filter((adapter) => adapter.type === tab)
  const chosen =
    choices.find(({ id }) => id === chosenId) ??
    choices.find(({ id }) => id === preferredId) ??
    choices[0]

  if (!chosen) {
    const listKnown = backendReady && !workspace.loading && !workspace.loadError
    return (
      <Panel aria-labelledby={headingId}>
        <PanelTitle id={headingId} ref={titleRef}>
          {TABS.find(({ id }) => id === tab)?.title}
        </PanelTitle>
        <p role="status">
          {listKnown
            ? 'ไม่พบการ์ดประเภทนี้'
            : !backendReady || workspace.loadError
              ? 'ยังอ่านรายการการ์ดไม่ได้'
              : 'กำลังอ่านรายการการ์ด'}
        </p>
      </Panel>
    )
  }

  const adapter = workspace.effectiveAdapters.find(({ id }) => id === chosen.id) ?? chosen
  const active = backendReady && monitor.monitoredIds.includes(adapter.id)
  const local = workspace.localHealth[adapter.id]
  const internet = workspace.internetHealth[adapter.id]
  const loss = local?.packetLoss
  const portal = workspace.captivePortal[adapter.id]
  const health = adapterHealth({
    active,
    linkDown: adapter.status === 'disconnected' || adapter.status === 'disabled',
    now: monitor.now,
    gateway: local?.gateway,
    dns: local?.dns,
    internet,
    portal,
    packetLoss: loss
  })
  const details = [
    ['อุปกรณ์', adapter.description],
    ['IPv4', backendReady ? adapter.ipv4 : null],
    ['Gateway', backendReady ? adapter.gateway : null],
    ['DNS', backendReady ? adapter.dns.join(', ') : null]
  ]

  return (
    <Panel aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <PanelTitle id={headingId} ref={titleRef}>
          {adapter.name}
        </PanelTitle>
        <p className="text-ink-2">{LINK_TEXT[backendReady ? adapter.status : 'unknown']}</p>
      </div>
      {choices.length > 1 && (
        <div className="grid max-w-sm gap-1">
          <span id={pickerId}>เลือกการ์ด</span>
          <Select
            aria-labelledby={pickerId}
            placeholder="เลือกการ์ด"
            value={adapter.id}
            onValueChange={setChosenId}
          >
            {choices.map((item) => (
              <SelectOption key={item.id} value={item.id}>
                {item.name}
              </SelectOption>
            ))}
          </Select>
        </div>
      )}
      {health.loginRequired && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-control border border-warning p-3"
        >
          <TriangleAlert aria-hidden className="size-5 shrink-0 text-warning" />
          <p className="min-w-0 flex-1 basis-60">Wi-Fi นี้ต้องล็อกอินก่อนใช้ Internet</p>
          <Button onClick={() => onNavigate('portal')}>ตรวจ Wi-Fi ที่ต้องล็อกอิน</Button>
        </div>
      )}
      {backendReady && !active && (
        <div role="status" className="flex flex-wrap items-center gap-3">
          {selection?.includes(adapter.id) ? (
            <>
              <p>ยังไม่ได้เริ่มติดตาม จึงยังไม่มีผลตรวจ</p>
              <Button onClick={() => onNavigate('home')}>ไปหน้าหลัก</Button>
            </>
          ) : (
            <>
              <p>
                การ์ดนี้ไม่อยู่ในรายการที่ติดตาม
                {monitoring && ' หยุดติดตามก่อนจึงเปลี่ยนรายการได้'}
              </p>
              <Button onClick={() => onNavigate('settings')}>เลือกการ์ดที่ติดตาม</Button>
            </>
          )}
        </div>
      )}
      <ul aria-label={`ผลตรวจของ ${adapter.name}`} className="divide-y divide-line">
        <CheckRow
          label="Gateway"
          result={health.gateway}
          latency={health.gateway.tone === 'ok' ? milliseconds(local?.gateway?.latencyMs) : null}
          checkedAt={local?.gateway?.checkedAt}
          description={
            health.gateway.tone === 'problem' && local?.gateway?.status === 'no_reply'
              ? 'Gateway อาจปิดการตอบ ping จึงยังสรุปไม่ได้ว่าเน็ตเสีย'
              : 'ping ภายในเครือข่าย ไม่ใช่ Internet'
          }
        />
        <CheckRow
          label="DNS"
          result={health.dns}
          latency={health.dns.tone === 'ok' ? milliseconds(local?.dns?.latencyMs) : null}
          checkedAt={local?.dns?.checkedAt}
          description={`ถามที่อยู่ของ ${local?.dns?.probeName ?? 'example.com'} จาก DNS ตัวแรกของการ์ดนี้`}
        />
        <CheckRow
          label="Internet"
          result={health.internet}
          latency={milliseconds(health.httpsLatencyMs)}
          checkedAt={internet?.checkedAt}
          description={`เชื่อมต่อ HTTPS${internet?.endpoint ? ` ไปที่ ${internet.endpoint}` : ''} ผ่านการ์ดนี้ ผลเป็นของปลายทางนี้เท่านั้น`}
        />
        <CheckRow
          label="หน้าล็อกอิน"
          result={health.portal}
          checkedAt={portal?.checkedAt}
          description={
            health.portal.tone !== 'unknown' && portal?.httpStatus != null
              ? `ปลายทางตรวจตอบ HTTP ${portal.httpStatus}`
              : 'ตรวจว่าเครือข่ายส่งหน้าล็อกอินมาแทนเว็บหรือไม่ TwinEther ไม่ล็อกอินให้'
          }
        />
        <CheckRow
          label="Packet loss ถึง Gateway"
          result={health.packetLoss}
          description={
            active && loss
              ? `ไม่ตอบ ${loss.failed} จาก ${loss.sent} ครั้ง ต้องมีอย่างน้อย ${loss.minimum} ครั้งจึงสรุปได้`
              : 'นับจาก ping ถึง Gateway ใน 2 นาทีล่าสุด ไม่ใช่ของ Internet'
          }
        />
      </ul>
      <Disclosure label="ข้อมูลการ์ด">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-2">{label}</dt>
              <dd className="[overflow-wrap:anywhere]">{value || '—'}</dd>
            </div>
          ))}
        </dl>
      </Disclosure>
    </Panel>
  )
}
