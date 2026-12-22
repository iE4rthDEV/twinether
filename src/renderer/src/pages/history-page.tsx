import { useId, useState, type JSX } from 'react'
import { CircleCheck, Plug, TriangleAlert, Unplug, type LucideIcon } from 'lucide-react'
import { Disclosure } from '../components/ui/disclosure'
import { Panel } from '../components/ui/panel'
import { Select, SelectOption } from '../components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs'
import { useWorkspace } from '../hooks/workspace-context'
import type { NetworkEventType } from '../lib/network-events'

const KINDS: Record<
  NetworkEventType,
  { Icon: LucideIcon; color: string; group: 'connection' | 'probe' }
> = {
  connected: { Icon: Plug, color: 'text-success', group: 'connection' },
  disconnected: { Icon: Unplug, color: 'text-ink-2', group: 'connection' },
  gateway_lost: { Icon: TriangleAlert, color: 'text-warning', group: 'probe' },
  gateway_restored: { Icon: CircleCheck, color: 'text-success', group: 'probe' },
  internet_lost: { Icon: TriangleAlert, color: 'text-warning', group: 'probe' },
  internet_restored: { Icon: CircleCheck, color: 'text-success', group: 'probe' }
}

function EventTime({ value }: { value: string | number }): JSX.Element {
  const date = new Date(value)
  return (
    <time
      dateTime={date.toISOString()}
      title={date.toLocaleString('th-TH')}
      className="shrink-0 text-ink-2 tabular-nums"
    >
      {date.toLocaleTimeString('th-TH')}
    </time>
  )
}

export function HistoryPage(): JSX.Element {
  return (
    <Tabs defaultValue="network">
      <TabsList aria-label="ประเภทประวัติ">
        <TabsTrigger value="network">เครือข่าย</TabsTrigger>
        <TabsTrigger value="auto">สลับอัตโนมัติ</TabsTrigger>
      </TabsList>
      <TabsContent value="network">
        <NetworkHistory />
      </TabsContent>
      <TabsContent value="auto">
        <AutoHistory />
      </TabsContent>
    </Tabs>
  )
}

function NetworkHistory(): JSX.Element {
  const filterId = useId()
  const { events } = useWorkspace()
  const [filter, setFilter] = useState('all')
  const visible = events
    .filter((event) => filter === 'all' || KINDS[event.type].group === filter)
    .toReversed()
  return (
    <Panel aria-label="ประวัติเครือข่าย">
      <div className="grid max-w-48 gap-1">
        <span id={filterId}>ประเภท</span>
        <Select
          aria-labelledby={filterId}
          placeholder="ทั้งหมด"
          value={filter}
          onValueChange={setFilter}
        >
          <SelectOption value="all">ทั้งหมด</SelectOption>
          <SelectOption value="connection">การเชื่อมต่อ</SelectOption>
          <SelectOption value="probe">การตรวจ</SelectOption>
        </Select>
      </div>
      {visible.length ? (
        <ol aria-label="เหตุการณ์" className="divide-y divide-line">
          {visible.map((event) => {
            const { Icon, color, group } = KINDS[event.type]
            return (
              <li key={event.id} data-event={group} className="flex items-start gap-3 py-3">
                <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${color}`} />
                <div className="min-w-0 flex-1">
                  <p>
                    <strong>{event.interfaceName}</strong> · {event.message}
                  </p>
                  {event.detail && (
                    <p className="text-xs text-ink-2 [overflow-wrap:anywhere]">{event.detail}</p>
                  )}
                </div>
                <EventTime value={event.timestamp} />
              </li>
            )
          })}
        </ol>
      ) : (
        <p>{events.length ? 'ยังไม่มีเหตุการณ์ประเภทนี้' : 'ยังไม่มีเหตุการณ์ในรอบนี้'}</p>
      )}
      <p className="text-ink-2">เก็บเฉพาะรอบนี้ ปิดแอปแล้วหาย</p>
      <Disclosure label="ประวัติถูกล้างเมื่อไร">
        <ul className="list-disc pl-5 text-ink-2">
          <li>หยุดติดตามแล้วประวัติยังอยู่ จนกว่าจะเริ่มติดตามรอบใหม่สำเร็จ</li>
          <li>เริ่มตัวตรวจเครือข่ายใหม่แล้วประวัติจะถูกล้าง</li>
          <li>ผลตรวจ Internet เป็นของปลายทางที่ตรวจ ไม่ใช่ Internet ทั้งหมด</li>
        </ul>
      </Disclosure>
    </Panel>
  )
}

function AutoHistory(): JSX.Element {
  const { auto } = useWorkspace()
  const { events } = auto.status
  return (
    <Panel aria-label="ประวัติสลับอัตโนมัติ">
      {!auto.available ? (
        <p role="status">อ่านสถานะสลับอัตโนมัติไม่ได้ ประวัติอาจไม่ใช่ล่าสุด</p>
      ) : (
        !events.length && <p>ยังไม่มีประวัติสลับอัตโนมัติ</p>
      )}
      {events.length > 0 && (
        <ol aria-label="ประวัติสลับอัตโนมัติ" className="divide-y divide-line">
          {events.toReversed().map((event) => (
            <li key={event.id} className="flex items-start gap-3 py-3">
              <p className="min-w-0 flex-1">{event.message}</p>
              <EventTime value={event.time} />
            </li>
          ))}
        </ol>
      )}
      <p className="text-ink-2">เก็บจนกว่าจะปิดแอป การหยุดติดตามไม่ล้างประวัตินี้</p>
    </Panel>
  )
}
